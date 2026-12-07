import React from 'react';
import { Alert, AppState } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import AccountLinkingScreen from '../../app/(tabs)/account-linking';
import { getLinkedUsers, getUserInvitations } from '@/lib/supabase';

const mockUser = { id: 'inviter' };
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('@/contexts/LocaleContext', () => ({ useLocale: () => ({ locale: 'de' }) }));
jest.mock('@/contexts/ActiveBabyContext', () => ({ useActiveBaby: () => ({ refreshBabies: jest.fn() }) }));
jest.mock('@/contexts/BabyStatusContext', () => ({ useBabyStatus: () => ({ refreshBabyDetails: jest.fn() }) }));
jest.mock('@/hooks/useAdaptiveColors', () => ({ useAdaptiveColors: () => ({ effectiveScheme: 'light' }) }));
jest.mock('@/hooks/useColorScheme', () => ({ useColorScheme: () => 'light' }));
jest.mock('@/lib/familySubscriptionAccess', () => ({ invalidateFamilyAccess: jest.fn(), refreshFamilyAccess: jest.fn() }));
jest.mock('@/lib/redeemInvitationCodeFixed', () => ({ redeemInvitationCodeFixed: jest.fn() }));
jest.mock('@/lib/supabase', () => ({
  getUserInvitations: jest.fn(),
  getLinkedUsers: jest.fn(),
  createInvitationLink: jest.fn(), buildInvitationLink: jest.fn(), deactivateAccountLink: jest.fn(),
}));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() }, useLocalSearchParams: () => ({}),
  useFocusEffect: (callback: () => void) => jest.requireActual('react').useEffect(callback, [callback]),
}));
jest.mock('@/components/Header', () => () => null);
jest.mock('@/components/LinkedBabySelectionModal', () => ({ LinkedBabySelectionModal: () => null }));
jest.mock('@/components/account-linking-qr-modal', () => ({ AccountLinkingQrModal: () => null }));
jest.mock('@/components/ThemedBackground', () => ({ ThemedBackground: jest.requireActual('react-native').View }));
jest.mock('@/components/ThemedText', () => ({ ThemedText: jest.requireActual('react-native').Text }));
jest.mock('@/components/ui/IconSymbol', () => ({ IconSymbol: () => null }));
jest.mock('@/constants/DesignGuide', () => ({ LiquidGlassCard: jest.requireActual('react-native').View, LAYOUT_PAD: 16 }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: jest.requireActual('react-native').View }));

const future = new Date(Date.now() + 86_400_000).toISOString();
const past = new Date(Date.now() - 86_400_000).toISOString();
const invitation = (code: string, status: string, expiresAt = future) => ({
  id: code, invitationCode: code, status, createdAt: past, expiresAt,
});
const mockInvitations = getUserInvitations as jest.Mock;
const mockLinkedUsers = getLinkedUsers as jest.Mock;

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  Object.defineProperty(AppState, 'currentState', { configurable: true, get: () => 'active' });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  mockInvitations.mockReset();
  mockLinkedUsers.mockReset();
});

const render = async () => {
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<AccountLinkingScreen />); });
  return tree;
};

it('picks up an accepted invitation without leaving the screen', async () => {
  mockInvitations.mockResolvedValue({ success: true, invitations: [invitation('ABCD1234', 'pending')] });
  mockLinkedUsers.mockResolvedValue({ success: true, linkedUsers: [] });
  const tree = await render();
  try {
    expect(JSON.stringify(tree.toJSON())).toContain('Offene Einladungen');

    mockInvitations.mockResolvedValue({ success: true, invitations: [invitation('ABCD1234', 'accepted')] });
    mockLinkedUsers.mockResolvedValue({ success: true, linkedUsers: [{ linkId: 'l1', firstName: 'Levi', lastName: '', userRole: 'papa' }] });
    await act(async () => { jest.advanceTimersByTime(5000); });

    const text = JSON.stringify(tree.toJSON());
    expect(text).not.toContain('Offene Einladungen');
    expect(text).toContain('Levi');
    expect(Alert.alert).toHaveBeenCalledWith('Verknüpfung erfolgreich', expect.stringContaining('Levi'));
  } finally { act(() => tree.unmount()); }
});

it('hides expired codes and does not poll without open invitations', async () => {
  mockInvitations.mockResolvedValue({ success: true, invitations: [invitation('OLD12345', 'pending', past)] });
  mockLinkedUsers.mockResolvedValue({ success: true, linkedUsers: [] });
  const tree = await render();
  try {
    expect(JSON.stringify(tree.toJSON())).not.toContain('Offene Einladungen');
    const callsAfterMount = mockInvitations.mock.calls.length;
    await act(async () => { jest.advanceTimersByTime(20_000); });
    expect(mockInvitations.mock.calls.length).toBe(callsAfterMount);
    expect(Alert.alert).not.toHaveBeenCalled();
  } finally { act(() => tree.unmount()); }
});
