/**
 * Tables in the production publication `supabase_realtime` (checked read-only
 * on 2026-12-10 via pg_publication_tables).
 *
 * Supabase Realtime creates all postgres_changes bindings of one channel in a
 * single transaction. If only one binding names a table outside this list, the
 * server rejects every binding of that channel with a `system` error, while the
 * client still reports `SUBSCRIBED`. Channels must therefore only bind these
 * tables; a table added here must be added to the publication first.
 */
export const REALTIME_PUBLISHED_TABLES: ReadonlySet<string> = new Set([
  'account_links',
  'baby_care_entries',
  'baby_daily_habit_checks',
  'community_group_chat_reads',
  'community_group_event_rsvps',
  'community_group_events',
  'community_group_messages',
  'community_notifications',
  'direct_messages',
  'feeding_events',
  'inventory_items',
  'paywall_content_config',
  'shopping_list_items',
  'sleep_entries',
]);

/** Server confirmation of a channel's postgres_changes bindings. */
export type RealtimeSystemPayload = {
  extension?: string;
  status?: string;
  message?: string;
};

export function postgresChangesStatus(payload: RealtimeSystemPayload): 'ok' | 'error' | null {
  if (payload?.extension !== 'postgres_changes') return null;
  if (payload.status === 'ok') return 'ok';
  if (payload.status === 'error') return 'error';
  return null;
}
