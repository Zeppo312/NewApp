import { SLEEP_OFFLINE_ENABLED } from '@/lib/sleepSyncContract';
import { SleepOfflineProvider, useSleepOffline } from '@/contexts/SleepOfflineContext';
import { TrackingSyncProvider } from '@/contexts/TrackingSyncContext';
import { pendingSleepOverlay } from '@/lib/sleepOfflineActions';
import { isPaywallExcludedPath } from '@/lib/paywallRoutes';
import { subscribeToFamilyAccess } from '@/lib/familySubscriptionAccess';
import { useFonts } from 'expo-font';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  usePathname,
  useRouter,
  useSegments,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, View, ActivityIndicator, Alert, Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import FloatingVoiceButton from '@/components/FloatingVoiceButton';
import { ZoomTransitionStage } from '@/components/navigation/ZoomTransitionStage';
import 'react-native-reanimated';
import * as Notifications from '@/lib/notifications';

import { StartupRecovery } from '@/components/StartupRecovery';
import { StartupMessageModal } from '@/components/StartupMessageModal';
import { LottiMomentToast } from '@/components/LottiMomentToast';
import { StoreReviewPrompt } from '@/components/StoreReviewPrompt';
import { TermsConsentGate } from '@/components/moderation/TermsConsentGate';
import { useColorScheme } from '@/hooks/useColorScheme';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { DataConsentProvider } from '@/contexts/DataConsentContext';
import { DataConsentBoundary } from '@/components/privacy/DataConsentBoundary';
import { BabyStatusProvider, useBabyStatus } from '@/contexts/BabyStatusContext';
import { ActiveBabyProvider, useActiveBaby } from '@/contexts/ActiveBabyContext';
import { BabySwitchTransitionProvider } from '@/contexts/BabySwitchTransitionContext';
import { ThemeProvider as AppThemeProvider } from '@/contexts/ThemeContext';
import { NavigationProvider } from '@/contexts/NavigationContext';
import { BackendProvider, useBackend } from '@/contexts/BackendContext';
import { BackgroundProvider } from '@/contexts/BackgroundContext';
import { LocaleProvider, useLocale } from '@/contexts/LocaleContext';
import { SubscriptionAccessProvider } from '@/contexts/SubscriptionAccessContext';
import {
  OnboardingStatusProvider,
  useOnboardingStatus,
} from '@/contexts/OnboardingStatusContext';
import { getDeviceAppLocale } from '@/lib/localization';
import { installTextHyphenation } from '@/lib/hyphenation';
import { useNotifications } from '@/hooks/useNotifications';
import { useSleepWindowNotifications } from '@/hooks/useSleepWindowNotifications';
import { useFeedingReminderNotifications } from '@/hooks/useFeedingReminderNotifications';
import { useNotificationPreferences } from '@/hooks/useNotificationPreferences';
import { useVitaminDReminderNotifications } from '@/hooks/useVitaminDReminderNotifications';
import { initializePersonalization, predictNextSleepWindow, type SleepWindowPrediction } from '@/lib/sleep-window';
import { subscribeSleepPredictionTick } from '@/lib/sleepPredictionTicker';
import { predictNextFeedingTime, type FeedingPrediction } from '@/lib/feeding-interval';
import { getBabyInfo } from '@/lib/baby';
import { supabase, getAppSettings } from '@/lib/supabase';
import type { SleepEntry } from '@/lib/sleepData';
import type { BabyCareEntry } from '@/lib/supabase';
import {
  invalidatePremiumStatusCache,
  invalidateUserProfileCache,
  preloadAppData,
} from '@/lib/appCache';
import { maybeCleanupCache } from '@/lib/imageCache';
import { invalidateSubscriptionTierCache } from '@/lib/entitlements';
import { RootPaywallGate } from '@/components/paywall/root-paywall-gate';
import { subscribeToRevenueCatCustomerInfoUpdates } from '@/lib/revenuecat';
import { SleepEntriesService } from '@/lib/services/SleepEntriesService';
import { normalizeBedtimeAnchor } from '@/lib/bedtime';
import { sleepActivityService } from '@/lib/sleepActivityService';
import { loadAllVisibleSleepEntries } from '@/lib/sleepSharing';
import { findFreshActiveSleepEntry } from '@/lib/sleepEntryGuards';
import { clearSleepWidget, syncSleepWidget } from '@/lib/sleepWidget';
import { loadNightWindowSettings } from '@/lib/nightWindowSettings';
import { COMMUNITY_FALLBACK_ROUTE, isBlockedCommunityPath } from '@/lib/communityAccess';
import {
  clearShoppingWidget,
  drainShoppingWidgetToggles,
  isShoppingWidgetSupported,
} from '@/lib/shoppingWidget';
import {
  clearPlannerWidget,
  drainPlannerWidgetToggles,
  isPlannerWidgetSupported,
} from '@/lib/plannerWidget';
import {
  acknowledgeStartupMessage,
  getPendingStartupMessage,
  type StartupMessage,
} from '@/lib/startupMessages';
import { getTermsConsentState, type TermsConsentStatus } from '@/lib/termsConsent';

// Importieren der Meilenstein-Task-Definition
import { defineMilestoneCheckerTask } from '@/tasks/milestoneCheckerTask';
import * as Sentry from '@sentry/react-native';

Sentry.init({
  dsn: 'https://a379435f1d8ad0e5df795df00050dd95@o4506394338263040.ingest.us.sentry.io/4509762120056832',

  // Fehlerdiagnose bleibt aktiv; keine Standard-PII und keine Sitzungsaufzeichnung.
  sendDefaultPii: false,
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 0,
  integrations: [
    Sentry.feedbackIntegration(),
  ],

  // uncomment the line below to enable Spotlight (https://spotlightjs.com)
  // spotlight: __DEV__,
});

// Task-Definition früh registrieren. Ohne native Registrierung läuft daraus
// derzeit kein systemischer Background-Fetch.
defineMilestoneCheckerTask();

// Konfiguriere das Verhalten von Benachrichtigungen für die gesamte App
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

// Lange Wörter bei großer Systemschrift nach Silben trennen statt mitten im Wort.
installTextHyphenation();



type TermsConsentCheck = {
  userId: string | null;
  status: 'idle' | 'loading' | TermsConsentStatus;
};

// Wrapper-Komponente, die den AuthProvider verwendet
function RootLayoutNav() {
  const sleepOffline = useSleepOffline();
  const sleepOfflineActionsRef = useRef(sleepOffline.actions); sleepOfflineActionsRef.current = sleepOffline.actions;
  const router = useRouter();
  const pathname = usePathname();
  const segments = useSegments();
  const colorScheme = useColorScheme();
  const { loading, user, signOut, refreshSession } = useAuth();
  const { isLocaleReady, locale } = useLocale();
  const layoutCopy = locale === 'en'
    ? { error: 'Error', startupFailed: 'The message could not be confirmed. Please try again.', loading: 'Loading …' }
    : locale === 'es'
      ? { error: 'Error', startupFailed: 'No se pudo confirmar el mensaje. Inténtalo de nuevo.', loading: 'Cargando …' }
      : { error: 'Fehler', startupFailed: 'Die Nachricht konnte gerade nicht bestätigt werden. Bitte versuche es erneut.', loading: 'Lade …' };
  const userId = user?.id ?? null;
  const [initialRoute, setInitialRoute] = useState<string | null>(null);
  const [hasCompletedBootstrap, setHasCompletedBootstrap] = useState(false);
  const { isResolved: isBabyStatusResolved, refreshBabyDetails } = useBabyStatus();
  const { isResolved: isOnboardingStatusResolved, refresh: refreshOnboarding } = useOnboardingStatus();
  const { requestPermissions, expoPushToken } = useNotifications();
  const { activeBabyId, activeBaby, isReady: isActiveBabyReady, refreshBabies } = useActiveBaby();
  // Nur per Ref lesen: activeBaby ist bei jeder Aktualisierung der Babyliste ein
  // neues Objekt und darf Live-Activity-Restore & Co. nicht neu starten.
  const activeBabyRef = useRef(activeBaby); activeBabyRef.current = activeBaby;
  const { activeBackend } = useBackend();
  const [sleepPrediction, setSleepPrediction] = useState<SleepWindowPrediction | null>(null);
  const [hasActiveSleepEntry, setHasActiveSleepEntry] = useState(false);
  const [feedingPrediction, setFeedingPrediction] = useState<FeedingPrediction | null>(null);
  const [hasActiveFeedingEntry, setHasActiveFeedingEntry] = useState(false);
  const { preferences: notifPrefs, isLoaded: notificationPreferencesLoaded } = useNotificationPreferences();
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [notificationSettingsLoaded, setNotificationSettingsLoaded] = useState(false);
  const [appStateRevision, setAppStateRevision] = useState(0);
  const startupMessageCheckInFlight = useRef(false);
  const primarySegment = typeof segments[0] === 'string' ? segments[0] : null;
  const isLegalConsentRoute = pathname === '/nutzungsbedingungen' || pathname === '/datenschutz' || pathname === '/data-consents';
  const shouldSkipGlobalPaywallCheck = useMemo(() => {
    if (!pathname || isPaywallExcludedPath(pathname)) {
      return true;
    }

    return primarySegment === '(auth)' || primarySegment === 'auth';
  }, [pathname, primarySegment]);
  const shouldSkipStartupMessageCheck = useMemo(() => {
    if (!pathname) {
      return true;
    }

    if (primarySegment === '(auth)' || primarySegment === 'auth') {
      return true;
    }

    return pathname === '/data-consents' || pathname === '/paywall' || pathname === '/caregiver' || pathname === '/caregiver-join';
  }, [pathname, primarySegment]);
  const sleepEntriesService = useMemo(() => {
    if (!userId) return null;
    return new SleepEntriesService(userId);
  }, [activeBackend, userId]);
  const [startupMessage, setStartupMessage] = useState<StartupMessage | null>(null);
  const [isAcknowledgingStartupMessage, setIsAcknowledgingStartupMessage] = useState(false);
  // `status` unterscheidet bewusst zwischen "noch nicht geprueft" (idle/loading),
  // "belegt fehlend" (required) und "unbekannt" (error). Nur `required` darf das
  // Gate oeffnen, sonst blitzt es waehrend der Pruefung auf.
  const [termsConsent, setTermsConsent] = useState<TermsConsentCheck>({
    userId: null,
    status: 'idle',
  });

  const refreshPaywallState = useCallback(async () => {
    await invalidateUserProfileCache();
    // Sonderrollen (einschließlich Lite-Tester) beeinflussen denselben
    // Tier-Cache wie Store-Abos und müssen nach dem Profil-Refresh neu gelten.
    invalidateSubscriptionTierCache();
    setAppStateRevision((prev) => prev + 1);
  }, []);

  useEffect(() => subscribeToFamilyAccess(changedUserId => {
    if (changedUserId === userId) setAppStateRevision(prev => prev + 1);
  }), [userId]);

  const handleRevenueCatCustomerInfoUpdate = useCallback(async () => {
    invalidateSubscriptionTierCache();
    await invalidatePremiumStatusCache();
    setAppStateRevision((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        // RevenueCat aktualisiert CustomerInfo beim Aktivieren selbst. Den
        // last-known-active Cache behalten wir bis zu diesem Update bei.
        void refreshPaywallState();
      }
    });

    return () => {
      sub.remove();
    };
  }, [refreshPaywallState]);

  useEffect(() => {
    // Der Tier-Cache darf weder zwischen Konten noch zwischen neu gesetzten
    // Sonderzugängen weiterverwendet werden.
    invalidateSubscriptionTierCache();
    if (!userId) return;

    return subscribeToRevenueCatCustomerInfoUpdates(userId, () => {
      void handleRevenueCatCustomerInfoUpdate();
    });
  }, [handleRevenueCatCustomerInfoUpdate, userId]);

  // Im Home-Screen-Widget abgehakte Einkäufe nach Supabase nachziehen — auch
  // dann, wenn die Einkaufsliste selbst gar nicht geöffnet wird.
  useEffect(() => {
    if (!isShoppingWidgetSupported()) return undefined;

    if (!userId) {
      void clearShoppingWidget();
      return undefined;
    }

    let inFlight = false;
    const drain = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        await drainShoppingWidgetToggles({ locale });
      } catch (error) {
        console.warn('Failed to sync shopping widget toggles:', error);
      } finally {
        inFlight = false;
      }
    };

    void drain();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void drain();
    });

    return () => {
      sub.remove();
    };
  }, [locale, userId]);

  // Im Planer-Widget abgehakte Aufgaben nach Supabase nachziehen und den
  // Tages-Snapshot auffrischen — auch wenn der Planer nie geöffnet wird und
  // der gespeicherte Stand noch von gestern ist.
  useEffect(() => {
    if (!isPlannerWidgetSupported()) return undefined;

    if (!userId) {
      void clearPlannerWidget();
      return undefined;
    }

    let inFlight = false;
    const drain = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        await drainPlannerWidgetToggles({ userId, locale });
      } catch (error) {
        console.warn('Failed to sync planner widget toggles:', error);
      } finally {
        inFlight = false;
      }
    };

    void drain();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void drain();
    });

    return () => {
      sub.remove();
    };
  }, [locale, userId]);

  const handlePaywallDenied = useCallback((next: string) => {
    router.replace({ pathname: '/paywall', params: { next, origin: next, trialExpired: '1' } });
  }, [router]);

  useEffect(() => {
    if (loading || !userId || !isBabyStatusResolved || shouldSkipStartupMessageCheck) {
      if (!userId) {
        setStartupMessage(null);
      }
      return;
    }

    if (startupMessageCheckInFlight.current || isAcknowledgingStartupMessage) return;

    let cancelled = false;
    startupMessageCheckInFlight.current = true;

    const checkStartupMessage = async () => {
      try {
        const nextMessage = await getPendingStartupMessage();
        if (cancelled) return;
        setStartupMessage(nextMessage);
      } catch (error) {
        console.error('Startup message check failed:', error);
      } finally {
        startupMessageCheckInFlight.current = false;
      }
    };

    void checkStartupMessage();

    return () => {
      cancelled = true;
      startupMessageCheckInFlight.current = false;
    };
  }, [
    appStateRevision,
    isAcknowledgingStartupMessage,
    isBabyStatusResolved,
    loading,
    shouldSkipStartupMessageCheck,
    userId,
  ]);

  // EULA-Gate: Bestandsnutzer ohne aktuelle Zustimmung müssen bestätigen,
  // bevor sie Community und Chat weiter nutzen können (App Store Guideline 1.2).
  useEffect(() => {
    if (loading || !userId || primarySegment === '(auth)' || primarySegment === 'auth' || isLegalConsentRoute) {
      return;
    }

    let cancelled = false;

    setTermsConsent((current) =>
      current.userId === userId ? current : { userId, status: 'loading' },
    );

    void getTermsConsentState(userId).then((state) => {
      if (cancelled) return;
      setTermsConsent({ userId, status: state.status });
    });

    return () => {
      cancelled = true;
    };
  }, [appStateRevision, isLegalConsentRoute, loading, primarySegment, userId]);

  const handleStartupMessageConfirm = useCallback(async () => {
    if (!startupMessage || isAcknowledgingStartupMessage) {
      return;
    }

    const confirmedMessageId = startupMessage.id;
    setIsAcknowledgingStartupMessage(true);

    try {
      await acknowledgeStartupMessage(confirmedMessageId);
      setStartupMessage((current) =>
        current?.id === confirmedMessageId ? null : current,
      );
    } catch (error) {
      console.error('Failed to acknowledge startup message:', error);
      Alert.alert(
        layoutCopy.error,
        layoutCopy.startupFailed,
      );
    } finally {
      setIsAcknowledgingStartupMessage(false);
    }
  }, [isAcknowledgingStartupMessage, startupMessage]);

  useEffect(() => {
    if (!userId) {
      setNotificationsEnabled(false);
      setNotificationSettingsLoaded(false);
      return;
    }

    let mounted = true;
    setNotificationSettingsLoaded(false);

    const loadNotificationSetting = async () => {
      try {
        const { data, error } = await getAppSettings();
        if (!mounted) return;

        if (error) {
          console.error('Fehler beim Laden von notifications_enabled:', error);
          setNotificationsEnabled(true);
        } else {
          setNotificationsEnabled(data?.notifications_enabled !== false);
        }
      } catch (error) {
        if (mounted) {
          console.error('Fehler beim Laden von notifications_enabled:', error);
          setNotificationsEnabled(true);
        }
      } finally {
        if (mounted) setNotificationSettingsLoaded(true);
      }
    };

    void loadNotificationSetting();

    const channel = supabase
      .channel(`user-settings-notifications-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'user_settings',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const nextValue = (payload.new as { notifications_enabled?: unknown } | null)
            ?.notifications_enabled;
          if (typeof nextValue === 'boolean') {
            setNotificationsEnabled(nextValue);
            setNotificationSettingsLoaded(true);
            return;
          }
          void loadNotificationSetting();
        }
      )
      .subscribe();

    return () => {
      mounted = false;
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    initializePersonalization(activeBabyId ?? undefined).catch((error) => {
      console.error('Fehler beim Initialisieren der Sleep-Personalisierung:', error);
    });
  }, [userId, activeBabyId]);

  // Registriere Push-Notifications, wenn der Benutzer angemeldet ist
  useEffect(() => {
    if (userId && notificationSettingsLoaded && notificationsEnabled) {
      // Push-Token registrieren für Remote-Notifications
      requestPermissions().catch(error => {
        console.error('Fehler beim Registrieren von Push-Notifications:', error);
      });
    }
  }, [userId, notificationSettingsLoaded, notificationsEnabled, requestPermissions]);

  // Sperre für die nutzergenerierten Bereiche. Sitzt bewusst hier und nicht in
  // den einzelnen Screens: so greift sie auch bei Deep Links, alten Push-Zielen
  // und Verlaufseinträgen, ohne dass eine Route vergessen werden kann.
  useEffect(() => {
    if (!isBlockedCommunityPath(pathname)) return;
    router.replace(COMMUNITY_FALLBACK_ROUTE as never);
  }, [pathname, router]);

  // Sleep Window Prediction für Benachrichtigungen berechnen — und, weil hier
  // ohnehin Einträge und Vorhersage vorliegen, gleich das Schlaf-Widget füttern.
  useEffect(() => {
    if (!userId || !activeBabyId || !sleepEntriesService) {
      setSleepPrediction(null);
      setHasActiveSleepEntry(false);
      void clearSleepWidget();
      return;
    }

    if (SLEEP_OFFLINE_ENABLED) return; // The dedicated provider uses confirmed snapshots plus the journal for native surfaces.
    let cancelled = false;
    const loadSleepPrediction = async () => {
      try {
        // Baby-Info (frisch, wegen preferred_bedtime), sichtbare Einträge (inkl.
        // Partner, derselbe Service wie im Sleep Tracker) und die Nachtfenster-
        // Einstellungen (ein AsyncStorage-Lesevorgang) sind unabhängig → parallel.
        const [{ data: babyInfo, error: babyError }, { data: entries, error }, nightWindowSettings] = await Promise.all([
          getBabyInfo(activeBabyId),
          sleepEntriesService.getEntries(activeBabyId ?? undefined),
          loadNightWindowSettings(userId),
        ]);
        if (cancelled) return;
        if (babyError || !babyInfo?.birth_date) {
          setSleepPrediction(null);
          return;
        }

        if (error) {
          console.error('Fehler beim Laden der Schlafeinträge für Prediction:', error);
          setSleepPrediction(null);
          return;
        }

        const hasActiveEntry = Boolean(findFreshActiveSleepEntry(entries || []));
        setHasActiveSleepEntry(hasActiveEntry);
        if (hasActiveEntry) {
          // Während ein Sleep-Timer läuft, keine Schlafenszeit-Erinnerung planen.
          setSleepPrediction(null);
          // Das Widget zeigt in diesem Fall die laufende Dauer, keine Vorhersage.
          void syncSleepWidget((entries || []) as SleepEntry[], {
            locale,
            babyName: babyInfo?.name ?? null,
            nightWindowSettings,
          });
          return;
        }

        // Prediction berechnen
        const anchorBedtime = normalizeBedtimeAnchor(
          (babyInfo as { preferred_bedtime?: string | null }).preferred_bedtime
        );
        const prediction = await predictNextSleepWindow({
          userId,
          babyId: activeBabyId ?? undefined,
          birthdate: babyInfo.birth_date,
          entries: (entries || []) as SleepEntry[],
          anchorBedtime,
        });
        if (cancelled) return;

        // Nur setzen, wenn Confidence ausreichend ist
        // Der Hook prüft confidence >= 0.6, gleiche Schwelle hier
        if (prediction && prediction.confidence >= 0.6) {
          setSleepPrediction(prediction);
        } else {
          setSleepPrediction(null);
        }

        void syncSleepWidget((entries || []) as SleepEntry[], {
          prediction,
          locale,
          babyName: babyInfo?.name ?? null,
          nightWindowSettings,
        });
      } catch (error) {
        if (cancelled) return;
        console.error('Fehler beim Berechnen der Sleep Prediction:', error);
        setSleepPrediction(null);
      }
    };

    loadSleepPrediction();

    // Gemeinsamer 5-Minuten-Takt mit dem Sleep Tracker, nur im Vordergrund.
    const unsubscribe = subscribeSleepPredictionTick(() => { void loadSleepPrediction(); });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [userId, activeBabyId, locale, sleepEntriesService]);

  // Feeding Prediction für Benachrichtigungen berechnen
  useEffect(() => {
    if (!userId || !activeBabyId) {
      setFeedingPrediction(null);
      setHasActiveFeedingEntry(false);
      return;
    }

    let cancelled = false;

    const loadFeedingPrediction = async () => {
      try {
        // Baby-Info laden
        const { data: babyInfo, error: babyError } = await getBabyInfo(activeBabyId);
        if (cancelled) return;

        if (babyError || !babyInfo?.birth_date) {
          setHasActiveFeedingEntry(false);
          setFeedingPrediction(null);
          return;
        }

        // Fütterungseinträge der letzten 7 Tage laden
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

        const { data: entries, error } = await supabase
          .from('baby_care_entries')
          .select('*')
          .eq('baby_id', activeBabyId)
          .eq('entry_type', 'feeding')
          .gte('start_time', sevenDaysAgo.toISOString())
          .order('start_time', { ascending: false });

        if (cancelled) return;

        if (error) {
          console.error('Fehler beim Laden der Feeding-Einträge für Prediction:', error);
          setFeedingPrediction(null);
          return;
        }

        const hasOpenFeeding = (entries || []).some((entry) => entry.end_time == null);
        setHasActiveFeedingEntry(hasOpenFeeding);

        if (hasOpenFeeding) {
          setFeedingPrediction(null);
          return;
        }

        const prediction = predictNextFeedingTime({
          babyBirthDate: babyInfo.birth_date,
          recentFeedings: (entries || []) as BabyCareEntry[],
        });

        setFeedingPrediction(prediction);
      } catch (error) {
        console.error('Fehler beim Berechnen der Feeding Prediction:', error);
        setFeedingPrediction(null);
      }
    };

    void loadFeedingPrediction();

    // Alle 5 Minuten aktualisieren
    const interval = setInterval(loadFeedingPrediction, 5 * 60 * 1000);

    const channel = supabase
      .channel(`feeding-reminder-prediction-${userId}-${activeBabyId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'baby_care_entries',
          filter: `baby_id=eq.${activeBabyId}`,
        },
        (payload) => {
          const nextRow = payload.new as { entry_type?: unknown } | null;
          const previousRow = payload.old as { entry_type?: unknown } | null;
          const entryType = nextRow?.entry_type ?? previousRow?.entry_type;
          if (entryType !== 'feeding') return;
          void loadFeedingPrediction();
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      clearInterval(interval);
      void supabase.removeChannel(channel);
    };
  }, [userId, activeBabyId]);

  // Live Activity nach App-Start / Update wiederherstellen
  useEffect(() => {
    if (!userId || !sleepActivityService.isLiveActivitySupported()) return;

    let cancelled = false;

    if (SLEEP_OFFLINE_ENABLED) return;
    const restoreLiveActivity = async () => {
      try {
        const existing = await sleepActivityService.restoreCurrentActivity();
        if (cancelled) return;

        // Nur offene Einträge laden statt der kompletten Historie. Ohne babyId wie
        // bisher: ein laufender Schlaf jedes sichtbaren Babys zählt. Neueste
        // zuerst; ein frischer offener Eintrag ist höchstens 24 h alt, 10 Zeilen
        // reichen also auch neben vergessenen Alt-Einträgen.
        const { success, entries } = await loadAllVisibleSleepEntries(undefined, undefined, { onlyActive: true, limit: 10 });
        if (cancelled || !success || !entries) return;

        const activeEntry = findFreshActiveSleepEntry(pendingSleepOverlay(entries, sleepOfflineActionsRef.current));

        // Kein aktiver Schlaf in DB → stale Activity beenden
        if (!activeEntry?.start_time) {
          if (existing?.isTracking) {
            await sleepActivityService.endAllSleepActivities();
          }
          return;
        }

        const startDate = new Date(activeEntry.start_time);
        if (!Number.isFinite(startDate.getTime())) return;

        // Prüfe ob bestehende Activity zur richtigen Session gehört
        if (existing?.isTracking) {
          const existingStart = new Date(existing.startTime).getTime();
          const dbStart = startDate.getTime();
          // Gleiche Session (Toleranz 2s) → nichts zu tun
          if (Number.isFinite(existingStart) && Math.abs(existingStart - dbStart) < 2000) {
            return;
          }
          // Falsche Session → beenden und neu starten
          await sleepActivityService.endAllSleepActivities();
          if (cancelled) return;
        }

        // Baby-Name für die Live Activity: aus dem bereits geladenen activeBaby,
        // nur ohne Treffer per Abfrage.
        const knownBaby = activeBabyRef.current;
        let babyName: string | undefined =
          knownBaby && knownBaby.id === activeBabyId ? (knownBaby.name || undefined) : undefined;
        if (!babyName && activeBabyId) {
          try {
            const { data: babyInfo } = await getBabyInfo(activeBabyId);
            babyName = babyInfo?.name || undefined;
          } catch { /* Name ist optional */ }
        }

        await sleepActivityService.startSleepActivity(startDate, babyName);
      } catch (error) {
        console.error('Failed to restore live activity on app start:', error);
      }
    };

    void restoreLiveActivity();

    return () => { cancelled = true; };
  }, [userId, activeBabyId]);

  // Sleep Window Notifications Hook (läuft unabhängig vom Screen)
  useSleepWindowNotifications(
    sleepPrediction,
    notificationSettingsLoaded &&
      notificationPreferencesLoaded &&
      notificationsEnabled &&
      notifPrefs.sleepWindowReminder,
    userId,
    activeBabyId,
    expoPushToken,
    hasActiveSleepEntry
  );

  // Feeding Reminder Notifications Hook
  useFeedingReminderNotifications(
    feedingPrediction,
    notificationSettingsLoaded &&
      notificationPreferencesLoaded &&
      notificationsEnabled &&
      notifPrefs.feedingReminder,
    userId,
    activeBabyId,
    expoPushToken,
    hasActiveFeedingEntry
  );

  useVitaminDReminderNotifications(
    notificationSettingsLoaded &&
      notificationPreferencesLoaded &&
      notificationsEnabled &&
      notifPrefs.vitaminDReminder,
    notifPrefs.vitaminDReminderHour,
    notifPrefs.vitaminDReminderMinute,
    userId,
  );

  // Wir verwenden jetzt die index.tsx Datei als Einstiegspunkt, die die Weiterleitung basierend auf dem Auth-Status übernimmt
  useEffect(() => {
    if (!loading) {
      console.log('Layout: Auth loading complete, setting initial route');
      // Wir setzen die initiale Route auf den Root-Pfad, der dann zur richtigen Route weiterleitet
      setInitialRoute('index');
    }
  }, [loading]);

  const isBootstrapReady =
    !loading &&
    Boolean(initialRoute) &&
    isLocaleReady &&
    isActiveBabyReady &&
    isBabyStatusResolved &&
    isOnboardingStatusResolved;

  // Die Sperre gilt nur fuer den Kaltstart. Spaetere Kindwechsel duerfen den
  // bereits laufenden Navigator nicht unmounten.
  useEffect(() => {
    if (!isBootstrapReady || hasCompletedBootstrap) return;
    setHasCompletedBootstrap(true);
    SplashScreen.hideAsync().catch(() => {});
  }, [hasCompletedBootstrap, isBootstrapReady]);

  const retryBootstrap = useCallback(async () => {
    // Retry only the unresolved stage. Dependent providers react to its result.
    if (loading) { await refreshSession(); return; }
    if (!isActiveBabyReady) { await refreshBabies(); return; }
    if (!isBabyStatusResolved) { await refreshBabyDetails(); return; }
    if (!isOnboardingStatusResolved) await refreshOnboarding();
  }, [loading, refreshSession, isActiveBabyReady, refreshBabies, isBabyStatusResolved, refreshBabyDetails, isOnboardingStatusResolved, refreshOnboarding]);

  if (!hasCompletedBootstrap && !isBootstrapReady) {
    return <StartupRecovery locale={locale} onRetry={retryBootstrap} />;
  }

  // Wenn der Benutzer angemeldet ist, zur Hauptapp navigieren, sonst zum Login-Screen
  // Anpassen der Themes, um den weißen Banner zu entfernen
  const customLightTheme = {
    ...DefaultTheme,
    colors: {
      ...DefaultTheme.colors,
      background: 'transparent',
    },
  };

  const customDarkTheme = {
    ...DarkTheme,
    colors: {
      ...DarkTheme.colors,
      background: 'transparent',
    },
  };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={colorScheme === 'dark' ? customDarkTheme : customLightTheme}>
        <RootPaywallGate userId={userId} pathname={pathname} revision={appStateRevision}
          ready={!loading && isBabyStatusResolved} excluded={shouldSkipGlobalPaywallCheck}
          onDenied={handlePaywallDenied} locale={locale} onSignOut={() => { void signOut(); }}>
          {(isPaywallCheckBlocking) => <>
        <ZoomTransitionStage>
        <Stack
          initialRouteName={initialRoute ?? undefined}
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: 'transparent' },
            animation: 'slide_from_right'
          }}
        >
        <Stack.Screen name="index" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="paywall" />
        <Stack.Screen name="dsgvo" />
        <Stack.Screen name="account-deletion" />
        <Stack.Screen name="data-consents" />
        <Stack.Screen name="subscription" />
        <Stack.Screen name="lottis-fuersorge" />
        <Stack.Screen name="frag-lotti" />
        <Stack.Screen name="paywall-access-admin" />
        <Stack.Screen name="paywall-content-admin" />
        <Stack.Screen name="subscription-features-admin" />
        <Stack.Screen name="startup-message-admin" />
        <Stack.Screen name="pregnancy-stats" />
        <Stack.Screen name="pregnancy-briefing" />
        <Stack.Screen name="loyalty-cards" />
        <Stack.Screen name="prints-shop" />
        <Stack.Screen name="pregnancy-setup" />
        <Stack.Screen name="milestones" />
        <Stack.Screen name="health" />
        <Stack.Screen name="wochenmoment" />
        <Stack.Screen name="admin-dashboard" />
        <Stack.Screen name="moderation-admin" />
        <Stack.Screen name="invite" />
        <Stack.Screen name="caregiver" />
        <Stack.Screen name="caregiver-join" />
        <Stack.Screen name="+not-found" />
        <Stack.Screen name="auth/callback" />
        <Stack.Screen name="auth/google-callback" />
        <Stack.Screen name="auth/reset-password" />
      </Stack>
        </ZoomTransitionStage>
      <StartupMessageModal
        visible={!isPaywallCheckBlocking && Boolean(startupMessage)}
        message={startupMessage}
        isSubmitting={isAcknowledgingStartupMessage}
        onConfirm={() => {
          void handleStartupMessageConfirm();
        }}
      />
      <TermsConsentGate
        visible={
          Boolean(userId) &&
          primarySegment !== '(auth)' &&
          primarySegment !== 'auth' &&
          !isLegalConsentRoute &&
          termsConsent.userId === userId &&
          termsConsent.status === 'required'
        }
        locale={locale}
        onAccepted={() => setTermsConsent({ userId: userId ?? null, status: 'accepted' })}
        onSignOut={() => {
          void signOut();
        }}
      />
      <LottiMomentToast />
      <StoreReviewPrompt userId={userId} canPrompt={
        pathname === '/home' && primarySegment === '(tabs)' && !isPaywallCheckBlocking &&
        !startupMessage && !isAcknowledgingStartupMessage &&
        termsConsent.userId === userId && termsConsent.status === 'accepted' &&
        !hasActiveSleepEntry && !hasActiveFeedingEntry
      } />
      {!isPaywallCheckBlocking && <FloatingVoiceButton />}
      <ImageCacheMaintenance />
      <StatusBar hidden={true} />
          </>}
        </RootPaywallGate>
    </ThemeProvider>
    </GestureHandlerRootView>
  );
}

// Preload der App-Daten laeuft bewusst unterhalb des AuthProvider: die Session
// ist dann bereits aufgeloest und die User-ID wird direkt durchgereicht, statt
// erneut getUser() aufzurufen. Rendert nichts und blockiert nichts.
function AppDataPreloader() {
  const { user, loading } = useAuth();
  const userId = user?.id ?? null;
  const preloadedUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (loading) return;

    if (!userId) {
      // Nach einem Logout erneut vorladen, auch wenn sich derselbe Nutzer
      // danach wieder anmeldet.
      preloadedUserIdRef.current = null;
      return;
    }

    if (preloadedUserIdRef.current === userId) return;
    preloadedUserIdRef.current = userId;

    void preloadAppData(userId).catch((preloadError) => {
      console.warn('Preload warning (non-critical):', preloadError);
    });
  }, [loading, userId]);

  return null;
}

// Bild-Cache-Pflege. Diese Komponente wird bewusst erst im gerenderten Baum
// von RootLayoutNav gemountet, also hinter dem echten Ready-Gate (Auth, Route,
// Locale aufgeloest). Damit konkurriert die Dateisystemarbeit nicht mehr mit
// der Provider-Initialisierung. Zweiter Ausloeser ist der Wechsel in den
// Hintergrund. Die Drosselung auf einen Lauf pro Tag steckt in
// maybeCleanupCache().
function ImageCacheMaintenance() {
  useEffect(() => {
    const runCleanup = () => {
      void maybeCleanupCache()
        .then((result) => {
          if (!result.skipped && result.removed > 0) {
            console.log(
              `Image cache cleanup: ${result.removed} files removed, ${result.freedMB.toFixed(2)} MB freed`
            );
          }
        })
        .catch(() => {
          // imageCache ist optional
        });
    };

    // Erster Lauf erst im Leerlauf nach dem ersten sichtbaren Frame. Der
    // Mount liegt zwar hinter dem Ready-Gate, faellt aber noch mit dem
    // Splash-Hide zusammen - an einem Tag mit tatsaechlich faelliger
    // Bereinigung wuerde die Dateisystemarbeit sonst damit konkurrieren.
    // Ohne requestIdleCallback bleibt der Background-Wechsel als Ausloeser.
    const idleApi = globalThis as unknown as {
      requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number;
      cancelIdleCallback?: (handle: number) => void;
    };
    const idleHandle = idleApi.requestIdleCallback?.(runCleanup, { timeout: 10000 });

    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background') {
        runCleanup();
      }
    });

    return () => {
      if (idleHandle !== undefined) {
        idleApi.cancelIdleCallback?.(idleHandle);
      }
      appStateSubscription.remove();
    };
  }, []);

  return null;
}

// Hauptkomponente, die den AuthProvider einrichtet
export default Sentry.wrap(function RootLayout() {
  const [loaded, fontError] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });
  const [appIsReady, setAppIsReady] = useState(false);
  const deviceLocale = getDeviceAppLocale();
  const preparingText = deviceLocale === 'en' ? 'Loading app …' : deviceLocale === 'es' ? 'Cargando la app …' : 'App wird geladen …';

  // Vor dem Mount wird nur noch auf die Schriftarten gewartet. Kein Preload und
  // kein Netzwerkaufruf: der Auth-Start soll nicht dahinter eingereiht werden.
  // Ein Font-Fehler darf die App nicht dauerhaft im Ladezustand festhalten.
  useEffect(() => {
    if (loaded || fontError) {
      if (fontError) {
        console.warn('Font loading failed, continuing with system fonts:', fontError);
      }
      setAppIsReady(true);
    }
  }, [loaded, fontError]);

  // Splash-Screen wird in RootLayoutNav ausgeblendet, sobald Auth + Baby-Status resolved sind.
  // Dadurch wird verhindert, dass der falsche Modus kurz aufblitzt.

  // Anzeigen eines Ladeindikators, wenn die App noch nicht bereit ist
  if (!appIsReady) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#FFFFFF' }}>
        <ActivityIndicator size="large" color="#E9C9B6" />
        <Text style={{ marginTop: 10, color: '#7D5A50' }}>{preparingText}</Text>
      </View>
    );
  }

  // Umschließen der App mit dem AuthProvider und BabyStatusProvider
  return (
    <AuthProvider>
      <DataConsentProvider>
      <SubscriptionAccessProvider>
        <LocaleProvider>
            <BackendProvider>
              <BackgroundProvider>
                <AppThemeProvider>
                  <DataConsentBoundary>
                  <AppDataPreloader />
                  <NavigationProvider>
                    <ActiveBabyProvider>
                      <BabyStatusProvider>
                        <OnboardingStatusProvider>
                          <TrackingSyncProvider><SleepOfflineProvider><BabySwitchTransitionProvider><RootLayoutNav /></BabySwitchTransitionProvider></SleepOfflineProvider></TrackingSyncProvider>
                        </OnboardingStatusProvider>
                      </BabyStatusProvider>
                    </ActiveBabyProvider>
                  </NavigationProvider>
                  </DataConsentBoundary>
                </AppThemeProvider>
              </BackgroundProvider>
            </BackendProvider>
        </LocaleProvider>
      </SubscriptionAccessProvider>
      </DataConsentProvider>
    </AuthProvider>
  );
});
