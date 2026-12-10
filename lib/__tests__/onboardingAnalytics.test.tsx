import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

const mockInsert = jest.fn();
const mockGetSession = jest.fn();
jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: (...args: unknown[]) => mockGetSession(...args) },
    from: (table: string) => ({ insert: (rows: unknown) => mockInsert(table, rows) }),
  },
}));
let mockUuid = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `session-${++mockUuid}` }));
jest.mock('@sentry/react-native', () => ({ addBreadcrumb: jest.fn() }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.0.28' } } }));

import * as Sentry from '@sentry/react-native';
import {
  flushAnalytics, getAnalyticsQueueLength, resetAnalyticsForTests, sanitizeProperties, trackEvent, useOnboardingFunnel,
} from '../onboardingAnalytics';
import { ONBOARDING_FLOW_VERSION } from '../onboarding-flow';

const session = { data: { session: { user: { id: 'user-1' } } } };
const sentRows = () => mockInsert.mock.calls.flatMap(([, rows]) => rows as any[]);

beforeEach(() => {
  resetAnalyticsForTests();
  mockInsert.mockReset().mockResolvedValue({ error: null });
  mockGetSession.mockReset().mockResolvedValue(session);
  jest.mocked(Sentry.addBreadcrumb).mockClear();
});

describe('trackEvent', () => {
  it('inserts own rows with technical properties into analytics_events', async () => {
    trackEvent('paywall_viewed', { origin: 'onboarding' });
    await flushAnalytics();
    expect(mockInsert).toHaveBeenCalledWith('analytics_events', [expect.objectContaining({
      user_id: 'user-1', event_name: 'paywall_viewed', occurred_at: expect.any(String),
      properties: { origin: 'onboarding', platform: 'ios', app_version: '1.0.28', flow_version: ONBOARDING_FLOW_VERSION },
    })]);
  });

  it('returns synchronously and never throws, whatever the backend does', async () => {
    mockInsert.mockReturnValue(new Promise(() => {}));
    expect(trackEvent('onboarding_started')).toBeUndefined();
    mockGetSession.mockRejectedValue(new Error('storage'));
    expect(() => trackEvent('onboarding_started')).not.toThrow();
    mockGetSession.mockImplementation(() => { throw new Error('sync'); });
    expect(() => trackEvent('onboarding_started')).not.toThrow();
    mockGetSession.mockResolvedValue(session);
    resetAnalyticsForTests();
    mockInsert.mockRejectedValue(new Error('boom'));
    trackEvent('onboarding_started');
    await expect(flushAnalytics()).resolves.toBeUndefined();
    expect(Sentry.addBreadcrumb).toHaveBeenCalledWith(expect.objectContaining({ data: { code: 'exception' } }));
  });

  it('drops answers, health data and free text through the allow-list', () => {
    const props = sanitizeProperties({
      step_key: 'mood', step_index: 3, duration_ms: 1234.6, action: 'skip',
      mood: 2, energy: 4, due_date: '2027-01-01', birth_date: '2026-01-01', is_baby_born: true,
      first_name: 'Alex', baby_name: 'Mia', need: 'sleep', challenge: 'remember', wellbeing: { mood: 1 },
      origin: 'Alex mag Schlaf <3',
    });
    expect(props).toEqual({ step_key: 'mood', step_index: 3, duration_ms: 1235, action: 'skip' });
  });

  it('records nothing without a signed-in session', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    trackEvent('onboarding_started');
    await flushAnalytics();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('buffers a bounded number of events while offline and sends them with the next event', async () => {
    mockInsert.mockResolvedValue({ error: { message: 'TypeError: Network request failed', code: '' } });
    for (let index = 0; index < 25; index += 1) trackEvent('onboarding_step_viewed', { step_index: index });
    await flushAnalytics();
    expect(getAnalyticsQueueLength()).toBe(20);
    mockInsert.mockClear().mockResolvedValue({ error: null });
    trackEvent('onboarding_completed');
    await flushAnalytics();
    expect(getAnalyticsQueueLength()).toBe(0);
    const rows = sentRows();
    expect(rows).toHaveLength(20);
    expect(rows[0].properties.step_index).toBe(6);
    expect(rows.at(-1).event_name).toBe('onboarding_completed');
  });

  it('drops rows rejected by the database and stops for the session on a CHECK violation', async () => {
    mockInsert.mockResolvedValueOnce({ error: { code: '42501', message: 'rls' } });
    trackEvent('onboarding_started');
    await flushAnalytics();
    expect(getAnalyticsQueueLength()).toBe(0);
    mockInsert.mockResolvedValueOnce({ error: { code: '23514', message: 'check' } });
    trackEvent('onboarding_started');
    await flushAnalytics();
    mockInsert.mockClear();
    trackEvent('onboarding_started');
    await flushAnalytics();
    expect(mockInsert).not.toHaveBeenCalled();
    expect(jest.mocked(Sentry.addBreadcrumb).mock.calls.map(([crumb]) => crumb.data)).toEqual([{ code: '42501' }, { code: '23514' }]);
  });
});

describe('useOnboardingFunnel', () => {
  let tree: ReactTestRenderer;
  let funnel: ReturnType<typeof useOnboardingFunnel>;
  const Probe = ({ step, index }: { step: string; index: number }) => { funnel = useOnboardingFunnel(step, index, 5); return null; };

  it('emits start, step views with dwell time, back, failure and a single completion with one session id', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(1_000);
    act(() => { tree = create(<Probe step="welcome" index={0} />); });
    jest.mocked(Date.now).mockReturnValue(4_000);
    act(() => funnel.completed('next'));
    act(() => tree.update(<Probe step="firstName" index={1} />));
    jest.mocked(Date.now).mockReturnValue(5_500);
    act(() => funnel.back());
    act(() => funnel.saveFailed());
    act(() => { funnel.finished('paywall'); funnel.finished('app'); });
    trackEvent('paywall_viewed', { origin: 'onboarding' });
    await flushAnalytics();
    act(() => tree.unmount());

    const rows = sentRows();
    expect(rows.map(row => [row.event_name, row.properties.step_key, row.properties.action, row.properties.duration_ms])).toEqual([
      ['onboarding_started', undefined, undefined, undefined],
      ['onboarding_step_viewed', 'welcome', undefined, undefined],
      ['onboarding_step_completed', 'welcome', 'next', 3_000],
      ['onboarding_step_viewed', 'firstName', undefined, undefined],
      ['onboarding_step_back', 'firstName', undefined, 1_500],
      ['onboarding_save_failed', 'firstName', undefined, 1_500],
      ['onboarding_completed', undefined, 'paywall', 4_500],
      ['paywall_viewed', undefined, undefined, undefined],
    ]);
    expect(new Set(rows.map(row => row.properties.session_id))).toEqual(new Set([`session-${mockUuid}`]));
    expect(rows[2].properties).toMatchObject({ step_index: 0, total_steps: 5, flow_version: ONBOARDING_FLOW_VERSION });
  });
});
