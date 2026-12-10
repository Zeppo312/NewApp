import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@/lib/navigation/useFocusEffect';
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { postgresChangesStatus, type RealtimeSystemPayload } from '@/lib/realtimePublication';

type SleepChangeRecord = {
  id?: string;
  baby_id?: string | null;
  user_id?: string;
  partner_id?: string | null;
  shared_with_user_id?: string | null;
};

type SleepChange = RealtimePostgresChangesPayload<SleepChangeRecord>;

export interface SleepEntriesSyncOptions {
  userId?: string | null;
  babyId?: string | null;
  enabled: boolean;
  entryIds: readonly string[];
  activeEntryId?: string | null;
  onRefresh: () => Promise<void>;
  onInvalidate: () => void;
}

const REFRESH_DEBOUNCE_MS = 200;
const ACTIVE_CHECK_INTERVAL_MS = 15000;
const ACTIVE_CHECK_TIMEOUT_MS = 8000;
let nextSubscriptionId = 0;

/** Refresh the visible sleep screen after partner changes and missed events. */
export function useSleepEntriesSync({
  userId,
  babyId,
  enabled,
  entryIds,
  activeEntryId,
  onRefresh,
  onInvalidate,
}: SleepEntriesSyncOptions) {
  const callbacksRef = useRef({ onRefresh, onInvalidate });
  const entryIdsRef = useRef(new Set(entryIds));
  const activeEntryIdRef = useRef(activeEntryId);

  // Callbacks and known entries change with the screen state, without creating
  // another subscription or dropping the connection on every timer render.
  useEffect(() => {
    callbacksRef.current = { onRefresh, onInvalidate };
    entryIdsRef.current = new Set(entryIds);
    activeEntryIdRef.current = activeEntryId;
  }, [activeEntryId, entryIds, onInvalidate, onRefresh]);

  useFocusEffect(useCallback(() => {
    if (!enabled || !userId) return;

    let focused = true;
    let appState = AppState.currentState;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let refreshing = false;
    let refreshPending = false;
    let activeCheck: AbortController | null = null;
    // Only the server's postgres_changes confirmation proves that events will
    // arrive: SUBSCRIBED is also reported when the server rejected the bindings.
    let realtimeConfirmed = false;

    const cancelTimer = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };

    const scheduleRefresh = () => {
      if (!focused || appState !== 'active' || refreshing) return;
      cancelTimer();
      timer = setTimeout(() => { void flushRefresh(); }, REFRESH_DEBOUNCE_MS);
    };

    const flushRefresh = async () => {
      cancelTimer();
      if (!focused || appState !== 'active' || refreshing || !refreshPending) return;
      refreshPending = false;
      refreshing = true;
      try {
        await callbacksRef.current.onRefresh();
      } catch (error) {
        console.warn('[SleepEntriesSync] Failed to refresh sleep entries:', error);
      } finally {
        refreshing = false;
        // A change received during a request must be read after that request.
        if (focused && refreshPending) scheduleRefresh();
      }
    };

    const requestRefresh = (immediate = false) => {
      if (!focused) return;
      // Prevent a pre-event snapshot from reviving a stopped timer while the
      // debounced request is still waiting to start.
      callbacksRef.current.onInvalidate();
      refreshPending = true;
      if (appState !== 'active' || refreshing) return;
      if (immediate) {
        void flushRefresh();
      } else {
        scheduleRefresh();
      }
    };

    // A healthy-looking subscription can still miss a partner's delayed stop.
    // Probe only the displayed timer, then load the canonical snapshot if it
    // ended/disappeared. Failed probes preserve the last confirmed screen.
    const checkActiveSleep = async () => {
      const entryId = activeEntryIdRef.current;
      if (!focused || appState !== 'active' || !entryId || activeCheck || refreshing || refreshPending) return;
      const abort = new AbortController();
      activeCheck = abort;
      const timeout = setTimeout(() => abort.abort(), ACTIVE_CHECK_TIMEOUT_MS);
      try {
        const { data, error } = await supabase.from('sleep_entries')
          .select('id,end_time').eq('id', entryId).abortSignal(abort.signal).maybeSingle();
        if (error || abort.signal.aborted || !focused || appState !== 'active' || activeEntryIdRef.current !== entryId) return;
        if (data === null || data?.id === entryId && data.end_time != null) requestRefresh();
      } catch { /* A transport failure cannot confirm that the timer ended. */ }
      finally {
        clearTimeout(timeout);
        if (activeCheck === abort) activeCheck = null;
      }
    };
    // Without confirmed realtime a partner's new timer has nothing to probe, so
    // read the snapshot instead until the server confirms the bindings.
    const activeCheckInterval = setInterval(() => {
      if (realtimeConfirmed) void checkActiveSleep();
      else if (appState === 'active') requestRefresh();
    }, ACTIVE_CHECK_INTERVAL_MS);

    const onDelete = (payload: SleepChange) => {
      const id = (payload.old as Partial<SleepChangeRecord>).id;
      // DELETE may contain only the primary key. The extra unfiltered binding
      // must never reload this screen for other users' unknown deleted rows.
      if (id && entryIdsRef.current.has(id)) requestRefresh();
    };

    const onChange = (payload: SleepChange) => {
      if (payload.eventType === 'DELETE') {
        onDelete(payload);
        return;
      }

      const next = payload.new;
      const previous = payload.old as Partial<SleepChangeRecord>;
      const id = next.id ?? previous.id;
      if (babyId && !(id && entryIdsRef.current.has(id))) {
        // Include legacy NULL rows and moves out of the current baby. Missing
        // old-row metadata on UPDATE cannot prove that the row was irrelevant:
        // the initial snapshot may still be loading its ID into the screen.
        const nextIsOtherBaby = next.baby_id != null && next.baby_id !== babyId;
        const previousIsOtherBaby = previous.baby_id != null && previous.baby_id !== babyId;
        if (nextIsOtherBaby && (payload.eventType === 'INSERT' || previousIsOtherBaby)) return;
      }
      requestRefresh();
    };

    // Topics are unique because removeChannel finishes asynchronously; rapid
    // blur/focus must not reuse a channel that is still being removed.
    const channel = supabase.channel(`sleep-screen-sync-${userId}-${++nextSubscriptionId}`);
    for (const column of ['user_id', 'partner_id', 'shared_with_user_id']) {
      channel.on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'sleep_entries',
        filter: `${column}=eq.${userId}`,
      }, onChange);
    }
    channel.on('postgres_changes', {
      event: 'DELETE',
      schema: 'public',
      table: 'sleep_entries',
    }, onDelete);
    if (babyId) channel.on('postgres_changes', { event:'*', schema:'public', table:'sleep_entries', filter:`baby_id=eq.${babyId}` }, () => requestRefresh());
    // Only tables in the supabase_realtime publication (see realtimePublication):
    // one unpublished table makes the server drop every binding of this channel.
    // baby_members/sleep_entry_shares are not published; their changes are read
    // on focus, foreground and join.
    for (const column of ['creator_id', 'invited_id']) channel.on('postgres_changes', {event:'*',schema:'public',table:'account_links',filter:`${column}=eq.${userId}`}, () => requestRefresh());
    channel.on('system', {}, (payload: RealtimeSystemPayload) => {
      const status = postgresChangesStatus(payload);
      if (status === 'ok') realtimeConfirmed = true;
      if (status === 'error') {
        realtimeConfirmed = false;
        console.warn('[SleepEntriesSync] Realtime rejected sleep subscription, polling instead:', payload.message);
        requestRefresh();
      }
    });
    channel.subscribe((status) => {
      // The SDK rejoins automatically. Read the snapshot after every join,
      // since events missed while disconnected are not replayed. Each join
      // needs a new server confirmation before polling stops.
      if (status === 'SUBSCRIBED') requestRefresh();
      if (status !== 'SUBSCRIBED') realtimeConfirmed = false;
    });

    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      const returning = appState !== 'active' && nextState === 'active';
      appState = nextState;
      if (nextState !== 'active') { cancelTimer(); activeCheck?.abort(); }
      if (returning) requestRefresh(true);
    });

    requestRefresh(true);

    return () => {
      focused = false;
      refreshPending = false;
      cancelTimer();
      clearInterval(activeCheckInterval);
      activeCheck?.abort();
      callbacksRef.current.onInvalidate();
      appStateSubscription.remove();
      void supabase.removeChannel(channel).catch((error) => {
        console.warn('[SleepEntriesSync] Failed to remove sleep subscription:', error);
      });
    };
  }, [babyId, enabled, userId]));
}
