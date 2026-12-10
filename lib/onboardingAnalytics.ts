import { useEffect, useMemo, useRef } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';
import * as Sentry from '@sentry/react-native';
import { supabase } from '@/lib/supabase';
import { ONBOARDING_FLOW_VERSION } from '@/lib/onboarding-flow';

/**
 * First-party funnel tracking for onboarding and paywall (table `public.analytics_events`,
 * RLS: insert only with `user_id = auth.uid()`).
 *
 * Guarantees:
 * - fire-and-forget: `trackEvent` is synchronous, never throws and never awaits in the UI path;
 * - technical properties only: an allow-list drops everything else, so answers or health data
 *   (mood, energy, dates, baby status, names, ...) can never reach the table;
 * - offline: up to MAX_QUEUE events are held in memory and retried with the next event; nothing
 *   is persisted, older events are dropped.
 */
export type AnalyticsEventName =
  | 'onboarding_started' | 'onboarding_step_viewed' | 'onboarding_step_completed' | 'onboarding_step_back'
  | 'onboarding_save_failed' | 'onboarding_completed'
  | 'paywall_viewed' | 'paywall_purchase_started' | 'paywall_purchase_cancelled' | 'paywall_purchase_completed';

export type OnboardingStepAction = 'next' | 'skip' | 'consent' | 'redeem' | 'continue_solo' | 'invitation_link';

export type AnalyticsProperties = Partial<Record<typeof ALLOWED_KEYS[number], string | number | boolean | null | undefined>>;

const ALLOWED_KEYS = [
  'session_id', 'step_key', 'step_index', 'total_steps', 'flow_version', 'duration_ms',
  'platform', 'app_version', 'action', 'origin', 'plan',
] as const;
const SAFE_STRING = /^[A-Za-z0-9_.:-]{1,64}$/;
const MAX_QUEUE = 20;

type Row = { user_id: string; event_name: AnalyticsEventName; occurred_at: string; properties: Record<string, string | number | boolean> };

let queue: Row[] = [];
let pending: Promise<void>[] = [];
let flushing: Promise<void> | null = null;
// The live CHECK constraint on event_name may not know the new events yet. After the first
// rejection, stop sending for this app session instead of failing on every step.
let disabled = false;
let currentSessionId: string | null = null;

export function sanitizeProperties(input: Record<string, unknown> | undefined): Record<string, string | number | boolean> {
  const output: Record<string, string | number | boolean> = {};
  if (!input) return output;
  for (const key of ALLOWED_KEYS) {
    const value = input[key];
    if (typeof value === 'number' && Number.isFinite(value)) output[key] = Math.round(value);
    else if (typeof value === 'boolean') output[key] = value;
    else if (typeof value === 'string' && SAFE_STRING.test(value)) output[key] = value;
  }
  return output;
}

function appVersion() {
  try { return Constants.expoConfig?.version ?? null; } catch { return null; }
}

function breadcrumb(code: string) {
  try { Sentry.addBreadcrumb({ category: 'analytics', level: 'info', message: 'analytics insert failed', data: { code } }); } catch { /* ignore */ }
}

function newSessionId() {
  try { return randomUUID(); } catch { return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`; }
}

async function sendBatch(batch: Row[]): Promise<'done' | 'retry'> {
  const { error } = await supabase.from('analytics_events').insert(batch);
  if (!error) return 'done';
  const code = typeof error.code === 'string' ? error.code : '';
  breadcrumb(code || 'network');
  if (code === '23514') { disabled = true; queue = []; }
  // Without a Postgres/PostgREST code the request never reached the database: keep for later.
  return code ? 'done' : 'retry';
}

function flush(): Promise<void> {
  if (flushing || disabled || queue.length === 0) return flushing ?? Promise.resolve();
  flushing = (async () => {
    try {
      while (queue.length > 0 && !disabled) {
        const batch = queue.slice(0, MAX_QUEUE);
        const outcome = await sendBatch(batch);
        if (outcome === 'retry') break;
        queue = queue.filter(row => !batch.includes(row));
      }
    } catch {
      breadcrumb('exception');
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

/** Records an event without blocking or throwing. Unknown or non-technical properties are dropped. */
export function trackEvent(name: AnalyticsEventName, properties?: AnalyticsProperties): void {
  if (disabled) return;
  try {
    const occurredAt = new Date().toISOString();
    const props = sanitizeProperties({
      platform: Platform.OS,
      app_version: appVersion(),
      flow_version: ONBOARDING_FLOW_VERSION,
      ...(currentSessionId ? { session_id: currentSessionId } : null),
      ...properties,
    });
    const task = supabase.auth.getSession().then(({ data }) => {
      const userId = data?.session?.user?.id;
      if (!userId || disabled) return;
      queue.push({ user_id: userId, event_name: name, occurred_at: occurredAt, properties: props });
      if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
      return flush();
    }).catch(() => breadcrumb('exception'));
    pending.push(task);
    void task.finally(() => { pending = pending.filter(item => item !== task); });
  } catch {
    breadcrumb('exception');
  }
}

/** Test/diagnostic helper: resolves once all events tracked so far were sent or buffered. */
export async function flushAnalytics() {
  await Promise.all(pending);
  await flush();
}

export function resetAnalyticsForTests() {
  queue = []; pending = []; flushing = null; disabled = false; currentSessionId = null;
}

export function getAnalyticsQueueLength() {
  return queue.length;
}

/**
 * Funnel for the step-by-step onboarding. Emits `onboarding_started` once per mount and
 * `onboarding_step_viewed` whenever the visible step changes; the returned callbacks add the
 * dwell time on the current step. Only the step key, never the answer, is recorded.
 */
export function useOnboardingFunnel(stepKey: string | undefined, stepIndex: number, totalSteps: number) {
  const state = useRef<{ sessionId: string; startedAt: number; viewedAt: number; completed: boolean } | null>(null);
  const latest = useRef({ stepKey, stepIndex, totalSteps });
  latest.current = { stepKey, stepIndex, totalSteps };

  useEffect(() => {
    try {
      const now = Date.now();
      if (!state.current) {
        state.current = { sessionId: newSessionId(), startedAt: now, viewedAt: now, completed: false };
        currentSessionId = state.current.sessionId;
        trackEvent('onboarding_started', { total_steps: latest.current.totalSteps });
      }
      state.current.viewedAt = now;
      if (stepKey) trackEvent('onboarding_step_viewed', { step_key: stepKey, step_index: latest.current.stepIndex, total_steps: latest.current.totalSteps });
    } catch { /* never block onboarding */ }
  }, [stepKey]);

  return useMemo(() => {
    const step = (extra?: AnalyticsProperties): AnalyticsProperties => ({
      step_key: latest.current.stepKey, step_index: latest.current.stepIndex, total_steps: latest.current.totalSteps,
      duration_ms: state.current ? Date.now() - state.current.viewedAt : undefined, ...extra,
    });
    const safe = <A extends unknown[]>(fn: (...args: A) => void) => (...args: A) => { try { fn(...args); } catch { breadcrumb('exception'); } };
    return {
      completed: safe((action: OnboardingStepAction) => trackEvent('onboarding_step_completed', step({ action }))),
      back: safe(() => trackEvent('onboarding_step_back', step())),
      saveFailed: safe(() => trackEvent('onboarding_save_failed', step())),
      finished: safe((destination: 'app' | 'paywall') => {
        if (!state.current || state.current.completed) return;
        state.current.completed = true;
        trackEvent('onboarding_completed', { total_steps: latest.current.totalSteps, duration_ms: Date.now() - state.current.startedAt, action: destination });
      }),
    };
  }, []);
}
