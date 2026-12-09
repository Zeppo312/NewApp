// The jest setup disables consent; this suite needs the effective transport
// (imports are hoisted, so load the modules after setting the flag).
process.env.EXPO_PUBLIC_DATA_CONSENTS_ENABLED = 'true';
const { boundedRead, transientReadError } = require('../boundedRead') as typeof import('../boundedRead');
const { DataConsentRequiredError, consentAwareFetch, setConsentIdentity, setRuntimeDataConsents } = require('../dataConsentRuntime') as typeof import('../dataConsentRuntime');

const snapshot = { enabled: true, userId: 'a', revision: 1, documentVersion: '2026-10-01.1', healthAllowed: true, aiAllowed: true,
  health: { decision: 'granted', documentVersion: '2026-10-01.1', decidedAt: '2026-10-01T00:00:00Z' },
  ai: { decision: 'granted', documentVersion: '2026-10-01.1', decidedAt: '2026-10-01T00:00:00Z' } } as const;

afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

it('never retries a consent rejection, local or wrapped by PostgREST', () => {
  expect(transientReadError(new DataConsentRequiredError('health'))).toBe(false);
  expect(transientReadError({ message: 'health_consent_required' })).toBe(false);
  expect(transientReadError({ name: 'AbortError', message: 'Aborted' })).toBe(true);
});

it('retries a read whose 10 s timeout fired while the late response still arrived', async () => {
  jest.useFakeTimers();
  setConsentIdentity('a'); setRuntimeDataConsents(snapshot as any);
  let calls = 0;
  jest.spyOn(global, 'fetch').mockImplementation((_input, init) => new Promise(resolve => {
    calls += 1;
    if (calls === 1) init?.signal?.addEventListener('abort', () => resolve(new Response('[]')));
    else resolve(new Response('[{"id":1}]'));
  }));
  const read = boundedRead('timeout-retry', (signal: AbortSignal) => consentAwareFetch('https://test.supabase.co/rest/v1/baby_info', { signal }).then((r: Response) => r.json()));
  void read.catch(() => {});
  await jest.advanceTimersByTimeAsync(10000);
  await jest.advanceTimersByTimeAsync(500);
  await expect(read).resolves.toEqual([{ id: 1 }]);
  expect(calls).toBe(2);
});
