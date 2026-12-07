import { invalidateFamilyAccess, refreshFamilyAccess } from '@/lib/familySubscriptionAccess';
/* eslint-disable react-hooks/globals -- module helpers share the single app-wide locale */
import { caretakerCopy } from '@/lib/caretaker-copy';
import { useLocale } from '@/contexts/LocaleContext';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  AppState,
  StyleSheet,
  ScrollView,
  View,
  TouchableOpacity,
  Share,
  Alert,
  ActivityIndicator,
  TextInput,
  Keyboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import { useAdaptiveColors } from '@/hooks/useAdaptiveColors';
import { useAuth } from '@/contexts/AuthContext';
import { useActiveBaby } from '@/contexts/ActiveBabyContext';
import { useBabyStatus } from '@/contexts/BabyStatusContext';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { router, useLocalSearchParams } from 'expo-router';
import { useFocusEffect } from '@/lib/navigation/useFocusEffect';
import { buildInvitationLink, createInvitationLink, getUserInvitations, getLinkedUsers, deactivateAccountLink } from '@/lib/supabase';
import { redeemInvitationCodeFixed } from '@/lib/redeemInvitationCodeFixed';
import Header from '@/components/Header';
import { ThemedText } from '@/components/ThemedText';
import { HomeBackground } from '@/components/ui/home-glass';
import { LinkedBabySelectionModal } from '@/components/LinkedBabySelectionModal';
import { AccountLinkingQrModal } from '@/components/account-linking-qr-modal';
import { LiquidGlassCard, GLASS_OVERLAY, GLASS_OVERLAY_DARK, LAYOUT_PAD } from '@/constants/DesignGuide';
import {
  DEFAULT_ACCOUNT_LINKING_LOCALE,
  getAccountLinkingLocaleTag,
  translateAccountLinkingText,
  type AccountLinkingTranslationKey,
} from '@/lib/accountLinkingTranslations';

type Invitation = {
  id: string;
  invitationCode: string;
  status: 'pending' | 'accepted' | 'expired';
  createdAt: string | Date;
  expiresAt: string | Date;
};

type LinkedUser = {
  linkId: string;
  firstName: string;
  lastName: string;
  userRole: 'mama' | 'papa' | string;
};

const ACCENT_PURPLE  = '#8E4EC6';
const ACCENT_MINT    = '#A8C4C1';
const ACCENT_ORANGE  = '#FF8C42';
const ACCENT_RED     = '#E06464';
const INVITATION_POLL_MS = 5000;

let ACTIVE_ACCOUNT_LINKING_LOCALE = DEFAULT_ACCOUNT_LINKING_LOCALE;
let ACCOUNT_LINKING_LOCALE_TAG = getAccountLinkingLocaleTag(ACTIVE_ACCOUNT_LINKING_LOCALE);
const t = (
  key: AccountLinkingTranslationKey,
  params?: Record<string, string | number>,
) => translateAccountLinkingText(ACTIVE_ACCOUNT_LINKING_LOCALE, key, params);

const toRgba = (hex: string, opacity = 1) => {
  const cleanHex = hex.replace('#', '');
  const int = parseInt(cleanHex, 16);
  const r = (int >> 16) & 255;
  const g = (int >> 8) & 255;
  const b = int & 255;
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
};

const lightenHex = (hex: string, amount = 0.35) => {
  const cleanHex = hex.replace('#', '');
  const int = parseInt(cleanHex, 16);
  const r = (int >> 16) & 255;
  const g = (int >> 8) & 255;
  const b = int & 255;

  const lightenChannel = (channel: number) =>
    Math.min(255, Math.round(channel + (255 - channel) * amount));
  const toHex = (channel: number) => channel.toString(16).padStart(2, '0');

  return `#${toHex(lightenChannel(r))}${toHex(lightenChannel(g))}${toHex(lightenChannel(b))}`;
};

type GlassCardProps = {
  children: React.ReactNode;
  contentStyle?: any;
  radius: number;
  intensity?: number;
  overlayColor?: string;
};

// LiquidGlassCard applies `style` to its outer frame, not to the glass that
// holds the children. Padding and layout therefore live on an inner view, or
// content runs flush to the rounded edge and gets clipped.
function GlassCard({ children, contentStyle, radius, intensity, overlayColor }: GlassCardProps) {
  return (
    <LiquidGlassCard style={styles.cardShell} radius={radius} intensity={intensity} overlayColor={overlayColor}>
      <View style={contentStyle}>{children}</View>
    </LiquidGlassCard>
  );
}

// Joining a paying partner must be possible before this account has a plan.
// Subscription and shared-feature authorization remain server-side.
export default function AccountLinkingScreen() {
  ACTIVE_ACCOUNT_LINKING_LOCALE = useLocale().locale;
  ACCOUNT_LINKING_LOCALE_TAG = getAccountLinkingLocaleTag(ACTIVE_ACCOUNT_LINKING_LOCALE);
  return <AccountLinkingScreenContent />;
}

function AccountLinkingScreenContent() {
  const colorScheme = useColorScheme() ?? 'light';
  const theme = Colors[colorScheme];
  const adaptiveColors = useAdaptiveColors();
  const isDark = adaptiveColors.effectiveScheme === 'dark' || adaptiveColors.isDarkBackground;
  const textPrimary = isDark ? Colors.dark.textPrimary : '#5C4033';
  const textSecondary = isDark ? Colors.dark.textSecondary : '#7D5A50';
  const glassOverlay = isDark ? GLASS_OVERLAY_DARK : GLASS_OVERLAY;

  const accentPurple = isDark ? lightenHex(ACCENT_PURPLE) : ACCENT_PURPLE;
  const accentMint = isDark ? lightenHex(ACCENT_MINT) : ACCENT_MINT;
  const accentOrange = isDark ? lightenHex(ACCENT_ORANGE) : ACCENT_ORANGE;
  const accentRed = isDark ? lightenHex(ACCENT_RED) : ACCENT_RED;

  const listItemBorderColor = isDark ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.6)';
  const listItemBg = isDark ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.6)';
  const inputBorderColor = isDark ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.6)';
  const inputBg = isDark ? 'rgba(0,0,0,0.3)' : 'rgba(255,255,255,0.7)';
  const inputTextColor = isDark ? Colors.dark.textPrimary : '#333';
  const inputPlaceholderColor = isDark ? 'rgba(240,230,220,0.7)' : '#9BA0A6';
  const sharePillBg = isDark ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.9)';
  const sharePillBorder = isDark ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.6)';
  const { user } = useAuth();
  const { refreshBabies } = useActiveBaby();
  const { refreshBabyDetails } = useBabyStatus();
  const params = useLocalSearchParams<{ invitationCode?: string }>();
  const prefilledInvitationCode = typeof params.invitationCode === 'string'
    ? params.invitationCode.replace(/\s+/g, '').toUpperCase()
    : '';

  const [isLoading, setIsLoading] = useState(false);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [linkedUsers, setLinkedUsers] = useState<LinkedUser[]>([]);
  const [invitationCode, setInvitationCode] = useState(prefilledInvitationCode);
  const [isRedeeming, setIsRedeeming] = useState(false);
  const [qrMode, setQrMode] = useState<{ code: string | null } | null>(null);
  const [codeWasScanned, setCodeWasScanned] = useState(false);
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);
  const [autoRedeemAttempted, setAutoRedeemAttempted] = useState(false);
  const [pendingBabySelection, setPendingBabySelection] = useState<{
    linkedUserId: string;
    linkedUserName?: string | null;
  } | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  // Expired codes are dropped when loading, so they never show as open.
  const pendingInvitations = invitations.filter((invitation) => invitation.status === 'pending');
  const userId = user?.id;

  // Refs keep the background refresh free of stale closures and overlap.
  const hasLoadedRef = useRef(false);
  const loadInFlightRef = useRef(false);
  const knownLinkIdsRef = useRef<Set<string> | null>(null);
  const redeemingRef = useRef(false);
  const focusedRef = useRef(false);
  const linkAddedHandlerRef = useRef<(added: LinkedUser[]) => void>(() => {});

  useEffect(() => {
    hasLoadedRef.current = false;
    knownLinkIdsRef.current = null;
  }, [userId]);

  const loadData = useCallback(async ({ silent = false }: { silent?: boolean } = {}) => {
    if (!userId) {
      setInvitations([]);
      setLinkedUsers([]);
      return;
    }
    if (silent && loadInFlightRef.current) return;

    loadInFlightRef.current = true;
    const showSpinner = !silent && !hasLoadedRef.current;
    if (showSpinner) setIsLoading(true);
    try {
      const [invitationsResult, linkedUsersResult] = await Promise.all([
        getUserInvitations(userId),
        getLinkedUsers(userId),
      ]);
      if (invitationsResult?.success) {
        const now = Date.now();
        setInvitations(((invitationsResult.invitations ?? []) as Invitation[]).filter((invitation) =>
          invitation.status !== 'pending' || new Date(invitation.expiresAt).getTime() > now));
      }

      if (linkedUsersResult?.success) {
        const nextLinkedUsers: LinkedUser[] = linkedUsersResult.linkedUsers ?? [];
        setLinkedUsers(nextLinkedUsers);
        const known = knownLinkIdsRef.current;
        knownLinkIdsRef.current = new Set(nextLinkedUsers.map((linkedUser) => linkedUser.linkId));
        const added = known ? nextLinkedUsers.filter((linkedUser) => !known.has(linkedUser.linkId)) : [];
        if (added.length > 0 && !redeemingRef.current) linkAddedHandlerRef.current(added);
      }
      hasLoadedRef.current = true;
    } catch (error) {
      console.error('Error loading account linking data:', error);
      if (!silent) Alert.alert(t('common.error'), t('screen.loadFailed'));
    } finally {
      loadInFlightRef.current = false;
      if (showSpinner) setIsLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (userId) {
      void loadData();
    }
  }, [loadData, userId]);

  useFocusEffect(useCallback(() => {
    focusedRef.current = true;
    setIsFocused(true);
    if (hasLoadedRef.current) void loadData({ silent: true });
    return () => {
      focusedRef.current = false;
      setIsFocused(false);
      setQrMode(null);
    };
  }, [loadData]));

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && focusedRef.current && hasLoadedRef.current) {
        void loadData({ silent: true });
      }
    });
    return () => subscription.remove();
  }, [loadData]);

  // While an own invitation can still be redeemed, watch for the partner
  // accepting it so this screen never keeps showing a stale open invitation.
  const isWaitingForPartner = Boolean(qrMode?.code) || pendingInvitations.length > 0;
  useEffect(() => {
    if (!isFocused || !isWaitingForPartner || !userId) return;
    const interval = setInterval(() => {
      if (AppState.currentState === 'active') void loadData({ silent: true });
    }, INVITATION_POLL_MS);
    return () => clearInterval(interval);
  }, [isFocused, isWaitingForPartner, loadData, userId]);

  useEffect(() => {
    if (prefilledInvitationCode) {
      setInvitationCode(prefilledInvitationCode);
    }
  }, [prefilledInvitationCode]);

  const refreshLinkedBabyState = useCallback(async () => {
    if (user?.id) {
      invalidateFamilyAccess(user.id);
      void refreshFamilyAccess(user.id, { force: true });
    }
    await Promise.allSettled([
      loadData(),
      refreshBabies(),
      refreshBabyDetails(),
    ]);

  }, [loadData, refreshBabies, refreshBabyDetails, user]);

  const handleLinkAdded = (added: LinkedUser[]) => {
    setQrMode((current) => (current?.code ? null : current));
    if (user?.id) {
      invalidateFamilyAccess(user.id);
      void refreshFamilyAccess(user.id, { force: true });
    }
    void Promise.allSettled([refreshBabies(), refreshBabyDetails()]);
    Alert.alert(
      t('linked.newTitle'),
      t('linked.newMessage', {
        name: [added[0].firstName, added[0].lastName].filter(Boolean).join(' ').trim() || t('common.user'),
      }),
    );
  };
  useEffect(() => {
    linkAddedHandlerRef.current = handleLinkAdded;
  });

  const handleCreateInvitation = async (showQr = false) => {
    if (!user?.id) {
      Alert.alert(t('common.error'), t('auth.signInAgain'));
      return;
    }

    setIsCreating(true);
    try {
      const result = await createInvitationLink(user.id);
      if (result.success && result.invitationCode && result.invitationLink) {
        if (showQr) {
          setQrMode({ code: result.invitationCode });
        } else {
          await Share.share({
            message: t('create.shareMessage', {
              code: result.invitationCode,
              link: result.invitationLink,
            }),
            title: t('create.shareTitle'),
          });
        }
        await loadData();

      } else {
        Alert.alert(t('common.error'), t('create.failed'));
      }
    } catch (error) {
      console.error('Error creating invitation:', error);
      Alert.alert(t('common.error'), t('create.failed'));
    } finally {
      setIsCreating(false);
    }
  };

  const handleShowQr = () => {
    const existingInvitation = pendingInvitations.find((invitation) =>
      new Date(invitation.expiresAt).getTime() > Date.now());
    if (existingInvitation) {
      setQrMode({ code: existingInvitation.invitationCode });
    } else {
      void handleCreateInvitation(true);
    }
  };

  const redeemInvitation = useCallback(async (rawCode: string, shouldShowSuccessAlert = true) => {
    if (!rawCode.trim()) {
      Alert.alert(t('common.error'), t('redeem.empty'));
      return;
    }
    const cleanedCode = rawCode.replace(/\s+/g, '').toUpperCase();

    setIsRedeeming(true);
    redeemingRef.current = true;
    try {
      if (!user?.id) {
        Alert.alert(t('common.error'), t('auth.signInAgain'));
        return;
      }
      const result = await redeemInvitationCodeFixed(user.id, cleanedCode);
      if (result.success) {
        const creatorName = result.creatorInfo?.firstName || t('redeem.creatorFallback');
        setInvitationCode('');
        setCodeWasScanned(false);
        await refreshLinkedBabyState();

        if (result.linkedUserId) {
          setPendingBabySelection({
            linkedUserId: result.linkedUserId,
            linkedUserName: creatorName || null,
          });
          return;
        }

        if (shouldShowSuccessAlert) {
          Alert.alert(
            t('redeem.successTitle'),
            t('redeem.successMessage', { name: creatorName }),
          );
        }
      } else {
        const errorMessage = result.error?.message ||
          t('redeem.failed');
        Alert.alert(t('common.error'), errorMessage);
      }
    } catch (error: any) {
      console.error('Exception redeeming invitation:', error);
      Alert.alert(
        t('common.error'),
        t('redeem.unexpected', { message: error?.message ?? t('redeem.unknownError') }),
      );
    } finally {
      redeemingRef.current = false;
      setIsRedeeming(false);
    }
  }, [refreshLinkedBabyState, setCodeWasScanned, setInvitationCode, setIsRedeeming, setPendingBabySelection, user]);

  const handleRedeemInvitation = async () => {
    await redeemInvitation(invitationCode, true);
  };

  useEffect(() => {
    if (!user?.id || !prefilledInvitationCode || autoRedeemAttempted || isRedeeming) {
      return;
    }

    setAutoRedeemAttempted(true);
    void redeemInvitation(prefilledInvitationCode, false);
  }, [autoRedeemAttempted, isRedeeming, prefilledInvitationCode, redeemInvitation, user?.id]);

  const performDeactivateLink = async (link: LinkedUser) => {
    if (!link?.linkId) return;
    setUnlinkingId(link.linkId);
    try {
      const result = await deactivateAccountLink(link.linkId);
      if (result.success) {
        if (user?.id) {
          invalidateFamilyAccess(user.id);
          void refreshFamilyAccess(user.id, { force: true });
        }
        Alert.alert(t('linked.unlinkedTitle'), t('linked.unlinkedMessage'));
        void loadData();

      } else {
        const errorMessage = result.error?.message || t('linked.unlinkFailed');
        Alert.alert(t('common.error'), errorMessage);
      }
    } catch (error) {
      console.error('Error deactivating account link:', error);
      Alert.alert(t('common.error'), t('linked.unlinkFailed'));
    } finally {
      setUnlinkingId(null);
    }
  };

  const handleDeactivateLink = (link: LinkedUser) => {
    const displayName = [link.firstName, link.lastName].filter(Boolean).join(' ').trim() || t('linked.unnamedAccount');
    Alert.alert(
      t('linked.unlinkTitle'),
      t('linked.unlinkQuestion', { name: displayName }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('linked.unlinkAction'),
          style: 'destructive',
          onPress: () => performDeactivateLink(link),
        },
      ]
    );
  };

  const formatDate = (d: string | Date) =>
    new Date(d).toLocaleDateString(ACCOUNT_LINKING_LOCALE_TAG, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

  const getLinkedUserName = (linkedUser: LinkedUser) =>
    [linkedUser.firstName, linkedUser.lastName].filter(Boolean).join(' ').trim() || t('common.user');

  const getLinkedUserRole = (role: LinkedUser['userRole']) => {
    if (role === 'mama') return t('linked.roleMama');
    if (role === 'papa') return t('linked.rolePapa');
    return t('linked.roleUser');
  };

  const linkedCountLabel = t(
    linkedUsers.length === 1 ? 'hero.linkedCount.one' : 'hero.linkedCount.other',
    { count: linkedUsers.length },
  );
  const pendingCountLabel = t(
    pendingInvitations.length === 1 ? 'hero.pendingCount.one' : 'hero.pendingCount.other',
    { count: pendingInvitations.length },
  );

  return (
    <HomeBackground style={[styles.background, isDark && styles.backgroundDark]}>
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <Header
          topSafeAreaHandled
          title={t(qrMode ? (qrMode.code === null ? 'qr.scan' : 'qr.show') : 'screen.title')}
          subtitle={t('screen.subtitle')}
          showBackButton
          showBabySwitcher={false}
          onBackPress={qrMode ? () => setQrMode(null) : undefined}
        />

        {qrMode ? (
          <AccountLinkingQrModal
            code={qrMode.code}
            invitationLink={buildInvitationLink(qrMode.code ?? '')}
            locale={ACTIVE_ACCOUNT_LINKING_LOCALE}
            isDark={isDark}
            onClose={() => setQrMode(null)}
            onScanned={(code) => {
              setInvitationCode(code);
              setCodeWasScanned(true);
              setQrMode(null);
            }}
          />
        ) : (
          <ScrollView
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {isLoading ? (
              <GlassCard contentStyle={styles.centerCard} radius={26} intensity={26} overlayColor={glassOverlay}>
                <ActivityIndicator size="large" color={isDark ? adaptiveColors.accent : theme.accent} />
                <ThemedText style={[styles.loadingText, { color: textSecondary }]}>
                  {t('screen.loading')}
                </ThemedText>
              </GlassCard>
            ) : (
              <>
                <GlassCard contentStyle={styles.heroCard} radius={28} intensity={30} overlayColor={glassOverlay}>
                  <View style={[styles.heroOrb, styles.heroOrbTop, { backgroundColor: toRgba(accentPurple, 0.16) }]} />
                  <View style={[styles.heroOrb, styles.heroOrbBottom, { backgroundColor: toRgba(accentMint, 0.2) }]} />

                  <View style={[styles.heroIcon, { backgroundColor: toRgba(accentPurple, isDark ? 0.24 : 0.14) }]}>
                    <IconSymbol name="person.2.fill" size={30} color={accentPurple} />
                  </View>
                  <ThemedText style={[styles.heroEyebrow, { color: accentPurple }]}>
                    {t('hero.eyebrow')}
                  </ThemedText>
                  <ThemedText style={[styles.heroTitle, { color: textPrimary }]}>
                    {t('hero.title')}
                  </ThemedText>
                  <ThemedText style={[styles.heroDescription, { color: textSecondary }]}>
                    {t('hero.description')}
                  </ThemedText>

                  <View style={styles.statusRow}>
                    <View style={[styles.statusPill, { backgroundColor: listItemBg, borderColor: listItemBorderColor }]}>
                      <IconSymbol name="link" size={15} color={accentPurple} />
                      <ThemedText style={[styles.statusText, { color: textPrimary }]}>
                        {linkedCountLabel}
                      </ThemedText>
                    </View>
                    <View style={[styles.statusPill, { backgroundColor: listItemBg, borderColor: listItemBorderColor }]}>
                      <IconSymbol name="envelope.fill" size={15} color={accentOrange} />
                      <ThemedText style={[styles.statusText, { color: textPrimary }]}>
                        {pendingCountLabel}
                      </ThemedText>
                    </View>
                  </View>
                </GlassCard>

                <GlassCard contentStyle={styles.sectionCard} radius={24} intensity={26} overlayColor={glassOverlay}>
                  <View style={styles.sectionHeader}>
                    <View style={[styles.sectionIcon, { backgroundColor: toRgba(accentPurple, isDark ? 0.22 : 0.12) }]}>
                      <IconSymbol name="paperplane.fill" size={20} color={accentPurple} />
                    </View>
                    <View style={styles.sectionHeadingText}>
                      <ThemedText style={[styles.sectionTitle, { color: textPrimary }]}>
                        {t('create.title')}
                      </ThemedText>
                      <ThemedText style={[styles.sectionDescription, { color: textSecondary }]}>
                        {t('create.description')}
                      </ThemedText>
                    </View>
                  </View>

                  <TouchableOpacity
                    onPress={() => void handleCreateInvitation()}
                    disabled={isCreating}
                    activeOpacity={0.9}
                    accessibilityRole="button"
                    style={[styles.primaryAction, { backgroundColor: accentPurple }, isCreating && styles.actionDisabled]}
                  >
                    <View style={styles.actionLabelRow}>
                      {isCreating ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <IconSymbol name="plus" size={20} color="#FFFFFF" />
                      )}
                      <ThemedText style={styles.primaryActionText}>{t('create.button')}</ThemedText>
                    </View>
                    <View style={styles.actionArrowLight}>
                      <IconSymbol name="arrow.up.right" size={15} color="#FFFFFF" />
                    </View>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={handleShowQr}
                    disabled={isCreating}
                    accessibilityRole="button"
                    style={[styles.secondaryAction, { borderColor: toRgba(accentPurple, 0.55) }, isCreating && styles.actionDisabled]}
                  >
                    <IconSymbol name="qrcode" size={22} color={accentPurple} />
                    <ThemedText style={[styles.secondaryActionText, { color: textPrimary }]}>{t('qr.show')}</ThemedText>
                  </TouchableOpacity>

                  <View style={styles.hintRow}>
                    <IconSymbol name="lock.shield" size={13} color={textSecondary} />
                    <ThemedText style={[styles.hintText, { color: textSecondary }]}>
                      {t('create.hint')}
                    </ThemedText>
                  </View>
                </GlassCard>

                <GlassCard contentStyle={styles.sectionCard} radius={24} intensity={26} overlayColor={glassOverlay}>
                  <View style={styles.sectionHeader}>
                    <View style={[styles.sectionIcon, { backgroundColor: toRgba(accentMint, isDark ? 0.24 : 0.18) }]}>
                      <IconSymbol name="link" size={20} color={accentMint} />
                    </View>
                    <View style={styles.sectionHeadingText}>
                      <ThemedText style={[styles.sectionTitle, { color: textPrimary }]}>
                        {t('redeem.title')}
                      </ThemedText>
                      <ThemedText style={[styles.sectionDescription, { color: textSecondary }]}>
                        {t('redeem.description')}
                      </ThemedText>
                    </View>
                  </View>

                  <TouchableOpacity
                    onPress={() => {
                      Keyboard.dismiss();
                      setQrMode({ code: null });
                    }}
                    disabled={isRedeeming}
                    accessibilityRole="button"
                    style={[styles.secondaryAction, styles.scanAction, { borderColor: accentMint }, isRedeeming && styles.actionDisabled]}
                  >
                    <IconSymbol name="barcode.viewfinder" size={22} color={textPrimary} />
                    <ThemedText style={[styles.secondaryActionText, { color: textPrimary }]}>{t('qr.scan')}</ThemedText>
                  </TouchableOpacity>

                  <View
                    style={[
                      styles.inputShell,
                      { borderColor: inputBorderColor, backgroundColor: inputBg },
                    ]}
                  >
                    <TextInput
                      style={[styles.inputGlass, { color: inputTextColor }]}
                      placeholder={t('redeem.placeholder')}
                      placeholderTextColor={inputPlaceholderColor}
                      value={invitationCode}
                      onChangeText={(value) => {
                        setCodeWasScanned(false);
                        setInvitationCode(value.replace(/\s+/g, '').toUpperCase());
                      }}
                      onSubmitEditing={() => {
                        if (invitationCode.trim() && !isRedeeming) void handleRedeemInvitation();
                      }}
                      autoCapitalize="characters"
                      autoCorrect={false}
                      spellCheck={false}
                      maxLength={32}
                      returnKeyType="done"
                      accessibilityLabel={t('redeem.accessibility')}
                    />
                    {(invitationCode.length === 8 || invitationCode.length === 32) && (
                      <IconSymbol name="checkmark.circle.fill" size={22} color={accentMint} />
                    )}
                  </View>

                  <TouchableOpacity
                    onPress={handleRedeemInvitation}
                    disabled={isRedeeming || !invitationCode.trim()}
                    activeOpacity={0.9}
                    accessibilityRole="button"
                    style={[
                      styles.primaryAction,
                      styles.redeemAction,
                      { backgroundColor: accentMint },
                      (isRedeeming || !invitationCode.trim()) && styles.actionDisabled,
                    ]}
                  >
                    <View style={styles.actionLabelRow}>
                      {isRedeeming ? (
                        <ActivityIndicator color={textPrimary} />
                      ) : (
                        <IconSymbol name="checkmark" size={20} color={textPrimary} />
                      )}
                      <ThemedText style={[styles.primaryActionText, { color: textPrimary }]}>
                        {isRedeeming ? t('redeem.loading') : t('redeem.button')}
                      </ThemedText>
                    </View>
                    {!isRedeeming && (
                      <View style={[styles.actionArrowDark, { backgroundColor: toRgba(textPrimary, 0.1) }]}>
                        <IconSymbol name="chevron.right" size={15} color={textPrimary} />
                      </View>
                    )}
                  </TouchableOpacity>

                  <View style={styles.hintRow}>
                    <IconSymbol name="info.circle" size={13} color={textSecondary} />
                    <ThemedText style={[styles.hintText, { color: textSecondary }]}>
                      {t(codeWasScanned ? 'qr.scanned' : 'redeem.hint')}
                    </ThemedText>
                  </View>
                </GlassCard>

                {linkedUsers.length > 0 && (
                  <GlassCard contentStyle={styles.sectionCard} radius={24} intensity={26} overlayColor={glassOverlay}>
                    <View style={styles.listHeader}>
                      <ThemedText style={[styles.sectionTitle, { color: textPrimary }]}>
                        {t('linked.title')}
                      </ThemedText>
                      <ThemedText style={[styles.listSubtitle, { color: textSecondary }]}>
                        {t('linked.subtitle')}
                      </ThemedText>
                    </View>

                    <View style={styles.list}>
                      {linkedUsers.map((u) => (
                        <View key={u.linkId} style={[styles.listItem, { backgroundColor: listItemBg, borderColor: listItemBorderColor }]}>
                          <View style={styles.listItemLeft}>
                            <View style={[styles.avatar, { backgroundColor: toRgba(accentPurple, 0.16), borderColor: listItemBorderColor }]}>
                              <IconSymbol name="person.fill" size={20} color={accentPurple} />
                            </View>
                            <View style={styles.listItemText}>
                              <ThemedText style={[styles.userName, { color: textPrimary }]}>
                                {getLinkedUserName(u)}
                              </ThemedText>
                              <ThemedText style={[styles.userRole, { color: textSecondary }]}>
                                {getLinkedUserRole(u.userRole)}
                              </ThemedText>
                            </View>
                          </View>
                          <TouchableOpacity
                            onPress={() => handleDeactivateLink(u)}
                            disabled={unlinkingId === u.linkId}
                            accessibilityLabel={t('linked.unlinkAccessibility', { name: getLinkedUserName(u) })}
                            accessibilityRole="button"
                            style={[
                              styles.unlinkPill,
                              {
                                backgroundColor: isDark ? toRgba(accentRed, 0.18) : 'rgba(255,200,200,0.6)',
                                borderColor: listItemBorderColor,
                              },
                              unlinkingId === u.linkId && { opacity: 0.7 },
                            ]}
                          >
                            {unlinkingId === u.linkId ? (
                              <ActivityIndicator color={accentRed} />
                            ) : (
                              <IconSymbol name="xmark.circle.fill" size={18} color={accentRed} />
                            )}
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>

                    <View style={[styles.hintRow, styles.hintRowLeft]}>
                      <IconSymbol name="info.circle" size={13} color={textSecondary} />
                      <ThemedText style={[styles.hintText, { color: textSecondary }]}>
                        {t('linked.familyReinvite')}
                      </ThemedText>
                    </View>
                  </GlassCard>
                )}

                {pendingInvitations.length > 0 && (
                  <GlassCard contentStyle={styles.sectionCard} radius={24} intensity={26} overlayColor={glassOverlay}>
                    <View style={styles.listHeader}>
                      <ThemedText style={[styles.sectionTitle, { color: textPrimary }]}>
                        {t('pending.title')}
                      </ThemedText>
                      <ThemedText style={[styles.listSubtitle, { color: textSecondary }]}>
                        {t('pending.subtitle')}
                      </ThemedText>
                    </View>

                    <View style={styles.list}>
                      {pendingInvitations.map((inv) => (
                          <View key={inv.id} style={[styles.listItem, styles.pendingInvitation, { backgroundColor: listItemBg, borderColor: listItemBorderColor }]}>
                            <View style={styles.pendingDetails}>
                              <View style={[styles.avatar, { backgroundColor: toRgba(accentOrange, 0.14), borderColor: listItemBorderColor }]}>
                                <IconSymbol name="doc.on.doc" size={19} color={accentOrange} />
                              </View>
                              <View style={styles.listItemText}>
                                <ThemedText selectable style={[styles.invCode, { color: textPrimary }]}>
                                  {t('pending.code', { code: inv.invitationCode })}
                                </ThemedText>
                                <ThemedText style={[styles.metaText, { color: textSecondary }]}>
                                  {t('pending.created', { date: formatDate(inv.createdAt) })}
                                </ThemedText>
                                <ThemedText style={[styles.metaText, { color: textSecondary }]}>
                                  {t('pending.expires', { date: formatDate(inv.expiresAt) })}
                                </ThemedText>
                              </View>
                            </View>

                            <View style={styles.pendingActions}>
                              <TouchableOpacity
                                onPress={() => setQrMode({ code: inv.invitationCode })}
                                accessibilityRole="button"
                                accessibilityLabel={`${t('qr.show')}: ${inv.invitationCode}`}
                                style={[styles.pendingQrAction, { backgroundColor: sharePillBg, borderColor: sharePillBorder }]}
                              >
                                <IconSymbol name="qrcode" size={18} color={accentPurple} />
                                <ThemedText style={[styles.pendingQrText, { color: textPrimary }]}>{t('qr.show')}</ThemedText>
                              </TouchableOpacity>

                              <TouchableOpacity
                                onPress={() => {
                                  void Share.share({
                                    message: t('pending.shareMessage', {
                                      code: inv.invitationCode,
                                      link: buildInvitationLink(inv.invitationCode),
                                    }),
                                    title: t('pending.shareTitle'),
                                  });
                                }}
                                accessibilityRole="button"
                                accessibilityLabel={t('pending.shareAccessibility', { code: inv.invitationCode })}
                                style={[styles.sharePill, { backgroundColor: sharePillBg, borderColor: sharePillBorder }]}
                              >
                                <IconSymbol name="square.and.arrow.up" size={18} color={accentPurple} />
                              </TouchableOpacity>
                            </View>
                          </View>
                        ))}
                    </View>
                  </GlassCard>
                )}

                <TouchableOpacity
                  accessibilityRole="button"
                  activeOpacity={0.85}
                  onPress={() => router.push('/caregiver')}
                >
                  <GlassCard contentStyle={styles.caretakerCard} radius={24} intensity={26} overlayColor={glassOverlay}>
                    <View style={[styles.sectionIcon, { backgroundColor: toRgba(accentOrange, isDark ? 0.24 : 0.14) }]}>
                      <IconSymbol name="figure.and.child.holdinghands" size={20} color={accentOrange} />
                    </View>
                    <View style={styles.sectionHeadingText}>
                      <View style={styles.caretakerTitleRow}>
                        <ThemedText style={[styles.caretakerTitle, { color: textPrimary }]}>
                          {caretakerCopy(ACTIVE_ACCOUNT_LINKING_LOCALE).title}
                        </ThemedText>
                        <View style={[styles.premiumBadge, { backgroundColor: toRgba(accentPurple, isDark ? 0.28 : 0.12) }]}>
                          <IconSymbol name="crown.fill" size={11} color={accentPurple} />
                          <ThemedText style={[styles.premiumBadgeText, { color: accentPurple }]}>Premium</ThemedText>
                        </View>
                      </View>
                      <ThemedText style={[styles.sectionDescription, { color: textSecondary }]}>
                        {caretakerCopy(ACTIVE_ACCOUNT_LINKING_LOCALE).subtitle}
                      </ThemedText>
                    </View>
                    <IconSymbol name="chevron.right" size={16} color={textSecondary} />
                  </GlassCard>
                </TouchableOpacity>
              </>
            )}
          </ScrollView>
        )}



        <LinkedBabySelectionModal
          visible={Boolean(pendingBabySelection)}
          currentUserId={user?.id}
          linkedUserId={pendingBabySelection?.linkedUserId}
          linkedUserName={pendingBabySelection?.linkedUserName}
          locale={ACTIVE_ACCOUNT_LINKING_LOCALE}
          onApplied={async () => {
            setPendingBabySelection(null);
            await refreshLinkedBabyState();
            Alert.alert(t('baby.appliedTitle'), t('baby.appliedMessage'));
          }}
        />
      </SafeAreaView>
    </HomeBackground>
  );
}

const styles = StyleSheet.create({
  background: { flex: 1, width: '100%', backgroundColor: '#F5EEE0' },
  backgroundDark: { backgroundColor: Colors.dark.background },
  safeArea: { flex: 1 },
  cardShell: { width: '100%' },
  scrollContent: {
    paddingHorizontal: LAYOUT_PAD,
    paddingBottom: 140,
    paddingTop: 12,
    gap: 16,
  },
  centerCard: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 180,
    paddingVertical: 32,
    borderRadius: 26,
  },
  loadingText: { marginTop: 12, fontSize: 15, fontWeight: '600' },
  heroCard: {
    borderRadius: 28,
    paddingHorizontal: 22,
    paddingVertical: 26,
    alignItems: 'center',
    overflow: 'hidden',
  },
  heroOrb: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
  },
  heroOrbTop: { top: -84, right: -52 },
  heroOrbBottom: { bottom: -104, left: -46 },
  heroIcon: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    textAlign: 'center',
    marginBottom: 7,
  },
  heroTitle: {
    maxWidth: 320,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '800',
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  heroDescription: {
    maxWidth: 330,
    marginTop: 10,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  statusRow: {
    marginTop: 20,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  statusPill: {
    maxWidth: '100%',
    minHeight: 34,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 17,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  statusText: { flexShrink: 1, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  sectionCard: {
    borderRadius: 24,
    padding: 20,
    overflow: 'hidden',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 13,
    marginBottom: 18,
  },
  sectionIcon: {
    width: 42,
    height: 42,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeadingText: { flex: 1, gap: 4 },
  sectionTitle: {
    fontSize: 18,
    lineHeight: 23,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  sectionDescription: {
    fontSize: 14,
    lineHeight: 20,
  },
  primaryAction: {
    minHeight: 56,
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  redeemAction: { marginTop: 12 },
  secondaryAction: {
    minHeight: 52,
    borderRadius: 18,
    borderWidth: 1,
    marginTop: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  scanAction: { marginTop: 0, marginBottom: 14 },
  actionDisabled: { opacity: 0.52 },
  actionLabelRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  primaryActionText: { flexShrink: 1, color: '#FFFFFF', fontSize: 15, lineHeight: 20, fontWeight: '800' },
  secondaryActionText: { flexShrink: 1, fontSize: 15, lineHeight: 20, fontWeight: '800', textAlign: 'center' },
  actionArrowLight: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  actionArrowDark: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: 7,
    marginTop: 12,
    paddingHorizontal: 4,
  },
  hintRowLeft: { marginTop: 14, paddingHorizontal: 2 },
  hintText: { flex: 1, fontSize: 12, lineHeight: 17 },
  inputShell: {
    minHeight: 56,
    borderWidth: 1.5,
    borderRadius: 18,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  inputGlass: {
    flex: 1,
    minHeight: 54,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 1.7,
  },
  listHeader: { gap: 4, marginBottom: 14 },
  listSubtitle: { fontSize: 13, lineHeight: 19 },
  list: { gap: 10 },
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    padding: 13,
    gap: 10,
  },
  listItemLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  pendingInvitation: { flexDirection: 'column', alignItems: 'stretch' },
  pendingDetails: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pendingActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pendingQrAction: { flex: 1, minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  pendingQrText: { flexShrink: 1, fontSize: 14, lineHeight: 18, fontWeight: '700', textAlign: 'center' },
  caretakerCard: {
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 16,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
  },
  caretakerTitleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  caretakerTitle: { flexShrink: 1, fontSize: 17, lineHeight: 22, fontWeight: '800', letterSpacing: -0.2 },
  premiumBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  premiumBadgeText: { fontSize: 11, lineHeight: 14, fontWeight: '800' },
  listItemText: { flex: 1, minWidth: 0 },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  userName: { fontSize: 15, lineHeight: 20, fontWeight: '800' },
  userRole: { fontSize: 12, lineHeight: 17, marginTop: 1 },
  invCode: { fontSize: 15, lineHeight: 20, fontWeight: '800', letterSpacing: 0.5 },
  metaText: { fontSize: 11, lineHeight: 16, marginTop: 1 },
  sharePill: {
    width: 42,
    height: 42,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  unlinkPill: {
    width: 42,
    height: 42,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
});
