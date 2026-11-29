import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { DataConsentProvider } from '../../contexts/DataConsentContext';
import Screen from '../../app/data-consents';
import { AiConsentGate } from '../../components/privacy/DataConsentBoundary';
import { DataConsentPanel } from '../../components/privacy/DataConsentPanel';
import { activeDataConsentCopy as copies } from '../dataConsentCopy';
import { getRuntimeDataConsents, setConsentIdentity } from '../dataConsentRuntime';
import type { DataConsentSnapshot } from '../dataConsentTypes';

// Keep the actual provider, runtime, persistence and consent UI together.
const mockStorage = new Map<string, string>();
const mockRpc = jest.fn();
const mockBack = jest.fn();
let mockUserId = 'a';
jest.mock('../supabase', () => ({ supabaseUrl: 'https://test.supabase.co', supabase: {
  rpc: (...args: unknown[]) => ({ abortSignal: () => mockRpc(...args) }),
} }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key: string) => mockStorage.get(key) ?? null),
  setItem: jest.fn(async (key: string, value: string) => { mockStorage.set(key, value); }),
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => '20000000-0000-4000-8000-000000000001' }));
jest.mock('@/lib/dataConsentCleanup', () => ({ clearConsentDeviceData: jest.fn(async () => {}) }));
jest.mock('@/lib/localization', () => ({ getDeviceAppLocale: () => 'de' }));
jest.mock('@/lib/onboarding', () => ({ hasFinishedOnboardingBefore: jest.fn(async () => true) }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: mockUserId }, loading: false, signOut: jest.fn() }) }));
jest.mock('@/contexts/LocaleContext', () => ({ useLocale: () => ({ locale: 'de' }) }));
jest.mock('@/components/Header', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/ThemedBackground', () => ({ ThemedBackground: ({ children }: React.PropsWithChildren) => children }));
jest.mock('@/components/ui/content-card', () => ({ ContentCard: ({ children }: React.PropsWithChildren) => children }));
jest.mock('@/contexts/NavigationContext', () => ({ NavigationProvider: ({ children }: React.PropsWithChildren) => children }));
jest.mock('@/hooks/useAdaptiveColors', () => ({ useAdaptiveColors: () => ({ effectiveScheme: 'light', isDarkBackground: false, textPrimary: '#000', textSecondary: '#333', textTertiary: '#666' }) }));
jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, useLocalSearchParams: () => ({ scope: 'ai' }),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), canGoBack: () => true, back: mockBack }),
}));
jest.mock('@/lib/dataConsentRuntime', () => {
  const previous = process.env.EXPO_PUBLIC_DATA_CONSENTS_ENABLED;
  process.env.EXPO_PUBLIC_DATA_CONSENTS_ENABLED = 'true';
  const runtime = jest.requireActual('@/lib/dataConsentRuntime');
  if (previous === undefined) delete process.env.EXPO_PUBLIC_DATA_CONSENTS_ENABLED;
  else process.env.EXPO_PUBLIC_DATA_CONSENTS_ENABLED = previous;
  return runtime;
});

let tree: ReactTestRenderer;
let server: DataConsentSnapshot;
const render = (screen: 'consents' | 'feature') => <DataConsentProvider>{screen === 'consents'
  ? <Screen /> : <AiConsentGate><PrivateFeature /></AiConsentGate>}</DataConsentProvider>;
function PrivateFeature() { return <>PRIVATE_AI_FEATURE</>; }
const text = () => JSON.stringify(tree.toJSON());
const buttons = (label: string) => tree.root.findAll(node => node.props.accessibilityRole === 'button'
  && typeof node.props.onPress === 'function' && node.findAll(child => child.props.children === label).length > 0);

beforeEach(() => {
  jest.useFakeTimers(); jest.clearAllMocks(); mockStorage.clear(); mockUserId = 'a'; setConsentIdentity(null);
  server = { enabled: true, userId: 'a', revision: 9, documentVersion: '2026-10-01.1', healthAllowed: true, aiAllowed: false,
    health: { decision: 'granted', documentVersion: '2026-10-01.1', decidedAt: '2026-10-15T11:01:45Z' }, ai: null };
  mockRpc.mockImplementation(async (name: string, args?: Record<string, unknown>) => {
    if (name === 'get_data_consents') return { data: { ...server }, error: null };
    if (name === 'record_data_consent' && args?.p_scope === 'ai' && args.p_decision === 'granted') {
      server = { ...server, revision: server.revision + 1, ai: { decision: 'granted', documentVersion: '2026-10-01.1', decidedAt: '2026-10-20T10:44:13Z' } };
      return { data: { ...server }, error: null };
    }
    throw new Error('unexpected_consent_rpc');
  });
});
afterEach(() => { act(() => tree?.unmount()); jest.useRealTimers(); });

it('saves one personal decision, survives restart and feature re-entry, and opens only after partner permission', async () => {
  await act(async () => { tree = create(render('consents')); });
  await act(async () => { await jest.advanceTimersByTimeAsync(1); });
  expect(tree.root.findByType(DataConsentPanel).props.scope).toBe('ai');
  await act(async () => { await tree.root.findByType(DataConsentPanel).props.onDecide(true); });
  await act(async () => { await jest.advanceTimersByTimeAsync(1); });
  expect(tree.root.findAllByType(DataConsentPanel)).toHaveLength(0);
  expect(text()).toContain(copies.de.familyAiRequired);
  const saved = JSON.parse(mockStorage.get('data_consent_snapshot_v1:test.supabase.co:a')!);
  expect(saved.ai.decision).toBe('granted'); expect(saved.aiAllowed).toBe(false);

  act(() => tree.unmount()); setConsentIdentity(null);
  await act(async () => { tree = create(render('feature')); });
  await act(async () => { await jest.advanceTimersByTimeAsync(1); });
  expect(text()).toContain(copies.de.familyAiRequired); expect(text()).not.toContain('PRIVATE_AI_FEATURE');
  expect(buttons(copies.de.viewConsent)).toHaveLength(0);
  await act(async () => { tree.update(render('consents')); });
  expect(tree.root.findAllByType(DataConsentPanel)).toHaveLength(0);
  await act(async () => { tree.update(render('feature')); });

  // A partner's decision changes permission without changing this person's revision.
  server = { ...server, aiAllowed: true };
  await act(async () => { await buttons(copies.de.checkFamily)[0].props.onPress(); });
  expect(text()).toContain('PRIVATE_AI_FEATURE');
  expect(getRuntimeDataConsents().snapshot?.revision).toBe(saved.revision);
  expect(mockRpc.mock.calls.filter(([name]) => name === 'record_data_consent')).toHaveLength(1);

  // Switching accounts must never inherit the saved decision.
  mockUserId = 'b'; server = { ...server, userId: 'b', revision: 0, health: null, ai: null, healthAllowed: false, aiAllowed: false };
  await act(async () => { tree.update(render('feature')); });
  await act(async () => { await jest.advanceTimersByTimeAsync(1); });
  expect(getRuntimeDataConsents().snapshot?.ai).toBeNull();
  expect(text()).not.toContain('PRIVATE_AI_FEATURE'); expect(text()).not.toContain(copies.de.familyAiRequired);
});
