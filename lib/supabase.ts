import { localHealthAllowed, localHealthGeneration } from './localHealthStorage';
import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, type AppStateStatus } from 'react-native';
import * as Linking from 'expo-linking';
import { emitLottiMoment } from '@/lib/lottiMomentEvents';
import { resolveBackendEnvironment } from './backendEnvironment';
import { assertGoogleProviderEnabled, startGoogleSignIn, type GoogleAuthOptions } from './google-auth';
import { consentAwareFetch, setConsentIdentity, getRuntimeDataConsents } from './dataConsentRuntime';
import { invalidateConnectedUsersCache } from './connectedUsersCache';

// Supabase-Konfiguration
// Ersetzen Sie diese Werte mit Ihren eigenen Supabase-Projektdaten
const testBackend = resolveBackendEnvironment(
  process.env.EXPO_PUBLIC_BACKEND_ENV,
  process.env.EXPO_PUBLIC_QA_SUPABASE_URL,
  process.env.EXPO_PUBLIC_QA_SUPABASE_KEY,
  process.env.EXPO_PUBLIC_QA_PROJECT_REF,
);
export const supabaseUrl = testBackend?.url ?? 'https://kwniiyayhzgjfqjsjcfu.supabase.co';
export const supabaseAnonKey = testBackend?.key ?? 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt3bmlpeWF5aHpnamZxanNqY2Z1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM5NzEyNjIsImV4cCI6MjA1OTU0NzI2Mn0.h0CL1_SXhfp9BXSPy0ipprs57qSZ8A_26wh2hP-8vZk';

// Laufzeit-Erkennung:
// - Web: window verfügbar
// - React Native: navigator.product === 'ReactNative'
// Damit Auth auch in nativen Builds zuverlässig initialisiert.
const isReactNativeRuntime =
  typeof navigator !== 'undefined' && navigator.product === 'ReactNative';
const isClient = typeof window !== 'undefined' || isReactNativeRuntime;

// Explicitly share the SDK's normal key with local display-session recovery.
export const supabaseAuthStorageKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;

// Erstellen des Supabase-Clients mit einer Prüfung, ob wir im Browser oder in Node.js sind
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: { fetch: consentAwareFetch },
  auth: {
    storageKey: supabaseAuthStorageKey,
    storage: isClient ? AsyncStorage : undefined,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    flowType: 'pkce', // Empfohlen für mobile Apps
  },
});

/**
 * Auto-Refresh an den AppState koppeln.
 *
 * auth-js erkennt React Native nicht als Browser (kein `document`) und laesst
 * seinen 30-Sekunden-Ticker deshalb dauerhaft laufen - auch waehrend iOS die
 * App suspendiert. Wird die App genau in dem Moment in den Hintergrund
 * geschickt, in dem ein Token-Refresh unterwegs ist, rotiert GoTrue den
 * Refresh-Token serverseitig, waehrend die Antwort den Client nie erreicht.
 * Beim naechsten Start schickt der Client den alten Token, bekommt
 * "Invalid Refresh Token: Already Used" - einen nicht wiederholbaren Fehler -
 * und auth-js verwirft die Sitzung. Genau das laesst Nutzer sich scheinbar
 * grundlos neu anmelden.
 *
 * Deshalb: im Hintergrund keinen Refresh anstossen, beim Aktivieren wieder
 * starten. `startAutoRefresh()` fuehrt sofort einen Tick aus und holt einen
 * faelligen Refresh damit direkt nach dem Resume nach.
 */
if (isReactNativeRuntime) {
  const syncAutoRefreshWithAppState = (state: AppStateStatus) => {
    if (state === 'active') {
      void supabase.auth.startAutoRefresh();
    } else {
      void supabase.auth.stopAutoRefresh();
    }
  };

  syncAutoRefreshWithAppState(AppState.currentState);
  AppState.addEventListener('change', syncAutoRefreshWithAppState);
}

/**
 * 🚀 PERFORMANCE OPTIMIZATION: Auth User Cache
 *
 * Problem: Jede lib-Funktion ruft `supabase.auth.getUser()` auf
 * → 137 Auth-Calls in 60 Minuten!
 *
 * Lösung: Cache User-Daten für 5 Minuten
 * → Reduziert Auth-Calls auf ~1-2 pro Session
 */
let cachedUser: any = null;
let cachedUserTimestamp = 0;
const USER_CACHE_DURATION_MS = 5 * 60 * 1000; // 5 Minuten

type SupabaseUserResponse = Awaited<ReturnType<typeof supabase.auth.getUser>>;

/**
 * In-Flight-Deduplizierung mit Generation-Guard
 *
 * Beim Kaltstart ist der Zeitstempel-Cache noch leer, sodass alle Aufrufer
 * gleichzeitig loslaufen und jeder einen eigenen Auth-Roundtrip erzeugt.
 * Parallele Aufrufer teilen sich deshalb ein Promise.
 *
 * Der Generation-Zaehler schuetzt den Auth-Wechsel: jede Invalidierung
 * (Logout, Login, Token-Refresh) erhoeht ihn. Eine Antwort, die noch zu einer
 * aelteren Generation gehoert, darf den Cache nicht mehr fuellen - sonst
 * schriebe ein Request des vorherigen Nutzers nach dem Wechsel dessen Daten
 * zurueck.
 */
let userCacheGeneration = 0;
let inFlightUserRequest:
  | { generation: number; promise: Promise<SupabaseUserResponse> }
  | null = null;

/**
 * Cached version of supabase.auth.getUser()
 * Use this instead of calling supabase.auth.getUser() directly!
 */
export const getCachedUser = async () => {
  const now = Date.now();

  // Return cached user if still valid
  if (cachedUser && (now - cachedUserTimestamp) < USER_CACHE_DURATION_MS) {
    return { data: { user: cachedUser }, error: null };
  }

  // Laufenden Request derselben Generation mitbenutzen.
  if (inFlightUserRequest && inFlightUserRequest.generation === userCacheGeneration) {
    return inFlightUserRequest.promise;
  }

  const generation = userCacheGeneration;

  const request = (async (): Promise<SupabaseUserResponse> => {
    const result = await supabase.auth.getUser();

    // Nur cachen, wenn zwischenzeitlich nicht invalidiert wurde. Der
    // Zeitstempel entsteht erst jetzt, damit die Laufzeit des Requests nicht
    // von der TTL abgezogen wird.
    if (generation === userCacheGeneration && !result.error && result.data.user) {
      cachedUser = result.data.user;
      cachedUserTimestamp = Date.now();
    }

    return result;
  })();

  const entry = { generation, promise: request };
  inFlightUserRequest = entry;

  try {
    return await request;
  } finally {
    // Nur den eigenen Eintrag abraeumen: eine Invalidierung waehrend des
    // Requests kann bereits einen neuen registriert haben.
    if (inFlightUserRequest === entry) {
      inFlightUserRequest = null;
    }
  }
};

/**
 * Invalidate user cache (call on logout/login)
 */
export const invalidateUserCache = () => {
  cachedUser = null;
  cachedUserTimestamp = 0;
  // Generation erhoehen und laufenden Request verwerfen: sein Ergebnis gehoert
  // zum alten Auth-Zustand und darf weder gecacht noch geteilt werden.
  userCacheGeneration += 1;
  inFlightUserRequest = null;
};

// Listen to auth state changes and invalidate cache
supabase.auth.onAuthStateChange((event, session) => {
  // The SDK can emit an unresolved INITIAL_SESSION after an offline refresh.
  // AuthProvider resolves anonymous startup or restores the bounded local view.
  if (event === 'INITIAL_SESSION' && !session) return;
  setConsentIdentity(session?.user?.id ?? null);
  if (event === 'SIGNED_OUT' || event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
    invalidateUserCache();
  }
  if (event === 'SIGNED_OUT' || event === 'SIGNED_IN') {
    invalidateConnectedUsersCache();
  }
});

// Hilfsfunktion, um zu prüfen, ob der Client bereit ist
export const isSupabaseReady = () => {
  return isClient;
};

// Debug-Funktion, um zu prüfen, ob Supabase korrekt funktioniert
export const checkSupabaseConnection = async () => {
  // Prüfen, ob wir im Browser sind
  if (!isClient) {
    console.log('Skipping Supabase connection check (server-side rendering)');
    return { success: false, error: 'Server-side rendering' };
  }

  // Prüfen, ob die Supabase-Anmeldedaten konfiguriert sind
  if (supabaseUrl.includes('example.supabase.co')) {
    console.log('Supabase credentials not configured, using demo mode');
    return { success: false, error: 'Supabase credentials not configured' };
  }

  try {
    // Timeout für die Verbindungsprüfung (3 Sekunden)
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('Connection timeout')), 3000);
    });

    // Supabase-Verbindungsprüfung
    const connectionPromise = supabase.from('contractions').select('count');

    // Wir verwenden Promise.race, um einen Timeout zu implementieren
    const result = await Promise.race([
      connectionPromise,
      timeoutPromise
    ]) as { data: any, error: any };

    if (result.error) {
      console.error('Supabase connection error:', result.error);
      return { success: false, error: result.error };
    }

    console.log('Supabase connection successful:', result.data);
    return { success: true, data: result.data };
  } catch (error) {
    console.error('Supabase connection exception:', error);
    return { success: false, error };
  }
};

// Typdefinitionen für Supabase-Tabellen
export type Contraction = {
  id: string;
  user_id: string;
  start_time: string;
  end_time: string | null;
  duration: number | null; // in seconds
  interval: number | null; // time since last contraction in seconds
  intensity: string | null; // Stärke der Wehe (schwach, mittel, stark)
  notes?: string | null;
  created_at: string;
};

export type DoctorQuestion = {
  id: string;
  user_id: string;
  question: string;
  answer?: string | null;
  is_answered: boolean;
  created_at: string;
  updated_at: string;
};

export type ChecklistItem = {
  id: string;
  user_id: string;
  item_name: string;
  is_checked: boolean;
  category: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  position: number;
};

import { GeburtsplanData } from '@/types/geburtsplan';

export type Geburtsplan = {
  id: string;
  user_id: string;
  content: string;
  structured_data?: GeburtsplanData;
  created_at: string;
  updated_at: string;
};

// Einheitliche Tabelle für Füttern/Windeln (baby_care_entries)
export type BabyCareEntry = {
  id?: string;
  user_id?: string;
  baby_id?: string | null;
  entry_type: 'feeding' | 'diaper' | 'custom';
  start_time: string; // ISO
  end_time?: string | null; // ISO
  notes?: string | null;
  // Feeding-spezifisch
  feeding_type?: 'BREAST' | 'BOTTLE' | 'SOLIDS' | 'PUMP' | 'WATER' | null;
  feeding_volume_ml?: number | null;
  feeding_side?: 'LEFT' | 'RIGHT' | 'BOTH' | null;
  // Diaper-spezifisch
  diaper_type?: 'WET' | 'DIRTY' | 'BOTH' | null;
  diaper_fever_measured?: boolean | null;
  diaper_temperature_c?: number | null;
  diaper_suppository_given?: boolean | null;
  diaper_suppository_dose_mg?: number | null;
  // Benutzerdefinierte Aktivitaet (Snapshot + Referenz auf die Vorlage)
  custom_activity_type_id?: string | null;
  custom_name?: string | null;
  custom_emoji?: string | null;
  custom_color?: string | null;
  custom_tracking_mode?: 'event' | 'quantity' | 'duration' | null;
  custom_quantity?: number | null;
  custom_unit?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type FeatureRequest = {
  id: string;
  user_id: string;
  title: string;
  description: string;
  category: 'feature' | 'improvement' | 'bug-fix';
  priority: 'low' | 'medium' | 'high';
  status?: 'pending' | 'under_review' | 'planned' | 'completed' | 'rejected';
  created_at: string;
  updated_at: string;
};

// Hilfsfunktionen für die Authentifizierung

// E-Mail-Authentifizierung
export type SignUpTermsConsent = {
  version: string;
  acceptedAt: string;
};

export const signUpWithEmail = async (
  email: string,
  password: string,
  termsConsent: SignUpTermsConsent,
) => {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        terms_version: termsConsent.version,
        terms_accepted_at: termsConsent.acceptedAt,
        terms_consent_source: 'signup',
      },
    },
  });
  return { data, error };
};

// OTP-Token erneut senden
export const resendOTPToken = async (email: string) => {
  const { data, error } = await supabase.auth.resend({
    type: 'signup',
    email,
  });
  return { data, error };
};

// OTP-Token verifizieren
export const verifyOTPToken = async (email: string, token: string) => {
  const { data, error } = await supabase.auth.verifyOtp({
    email,
    token,
    type: 'email',
  });
  return { data, error };
};

// Prüfung ob E-Mail verifiziert ist
export const checkEmailVerification = async () => {
  const { data: { user } } = await getCachedUser();
  return {
    isVerified: user?.email_confirmed_at ? true : false,
    user,
  };
};

export const signInWithEmail = async (email: string, password: string) => {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  return { data, error };
};

// Telefon-Authentifizierung
export const signUpWithPhone = async (phone: string, password: string) => {
  const { data, error } = await supabase.auth.signUp({
    phone,
    password,
  });
  return { data, error };
};

export const signInWithPhone = async (phone: string, password: string) => {
  const { data, error } = await supabase.auth.signInWithPassword({
    phone,
    password,
  });
  return { data, error };
};

// OTP (One-Time Password) für Telefon-Authentifizierung
export const signInWithOtp = async (phone: string) => {
  const { data, error } = await supabase.auth.signInWithOtp({
    phone,
  });
  return { data, error };
};

export const verifyOtp = async (phone: string, token: string) => {
  const { data, error } = await supabase.auth.verifyOtp({
    phone,
    token,
    type: 'sms',
  });
  return { data, error };
};

// Magic Link (passwortlose Anmeldung)
export const signInWithMagicLink = async (email: string) => {
  const { data, error } = await supabase.auth.signInWithOtp({
    email,
  });
  return { data, error };
};

// Social Logins
export const signInWithGoogle = async (options: GoogleAuthOptions) => {
  await assertGoogleProviderEnabled(supabaseUrl, supabaseAnonKey);
  return startGoogleSignIn(supabase, options);
};

export const signInWithApple = async () => {
  try {
    // Import Apple Authentication (only available on iOS)
    const AppleAuthentication = require('expo-apple-authentication');
    
    // Check if Apple Authentication is available
    const isAvailable = await AppleAuthentication.isAvailableAsync();
    if (!isAvailable) {
      return { data: null, error: { message: 'Apple Sign-In ist auf diesem Gerät nicht verfügbar' } };
    }

    // Request Apple Authentication
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
    });

    if (!credential.identityToken) {
      return { data: null, error: { message: 'Kein Apple identityToken erhalten' } };
    }

    const signInPayload: any = {
      provider: 'apple',
      token: credential.identityToken,
    };

    if (credential.nonce) {
      signInPayload.nonce = credential.nonce;
    }

    if (credential.authorizationCode) {
      signInPayload.access_token = credential.authorizationCode;
    }

    // Sign in with Supabase using the Apple credential
    const { data, error } = await supabase.auth.signInWithIdToken(signInPayload);

    if (error?.message?.includes('Unacceptable audience in id_token')) {
      const audienceMatch = error.message.match(/\[([^\]]+)\]/);
      const audience = audienceMatch?.[1];
      const audienceHint = audience
        ? `"${audience}" in den Client IDs`
        : 'die iOS Bundle-ID in den Client IDs';

      return {
        data: null,
        error: {
          message: `Apple Sign-In ist nicht vollständig konfiguriert. Bitte in Supabase unter Authentication > Providers > Apple ${audienceHint} ergänzen.`,
          originalMessage: error.message,
        },
      };
    }

    // If sign-in successful, create/update profile
    if (data.user && !error) {
      const { user } = data;
      
      // Extract name from Apple credential
      const fullName = credential.fullName;
      const firstName = fullName?.givenName || '';
      const lastName = fullName?.familyName || '';
      
      // Update or create profile if we have name information
      if (firstName || lastName) {
        await supabase
          .from('profiles')
          .upsert({
            id: user.id,
            first_name: firstName,
            last_name: lastName,
            updated_at: new Date().toISOString(),
          })
          .select()
          .single();
      }
    }

    return { data, error };
  } catch (error: any) {
    if (error.code === 'ERR_REQUEST_CANCELED') {
      return { data: null, error: { message: 'Apple Sign-In wurde abgebrochen' } };
    }
    return { data: null, error: { message: error.message || 'Apple Sign-In fehlgeschlagen' } };
  }
};

export const signInWithFacebook = async () => {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'facebook',
  });
  return { data, error };
};

// Anonyme Authentifizierung
export const signInAnonymously = async () => {
  const { data, error } = await supabase.auth.signUp({
    email: `${Math.random().toString(36).substring(2)}@anonymous.com`,
    password: Math.random().toString(36).substring(2),
  });
  return { data, error };
};

// Einfügen in die einheitliche Tabelle baby_care_entries
export const addBabyCareEntry = async (
  entry: BabyCareEntry,
  babyId?: string,
  options?: {
    expectedUserId?: string;
    expectedLocalGeneration?: number;
    diaperInventoryItemId?: string | null;
    // 'none' = bewusst kein Pulver abziehen (z. B. abgepumpte Muttermilch).
    bottleInventoryItemId?: string | null | 'none';
  }
) => {
  let dispatched = false;
  try {
    const localUserId = getRuntimeDataConsents().userId;
    const localBabyId = babyId ?? entry.baby_id;
    if (localUserId && localBabyId && localHealthAllowed(localUserId)) {
      if (options?.expectedUserId && options.expectedUserId !== localUserId || options?.expectedLocalGeneration !== undefined && options.expectedLocalGeneration !== localHealthGeneration()) throw new Error('Activity scope changed');
      const { queueTrackingCreate, trackingScope } = await import('./trackingOutbox');
      const data = await queueTrackingCreate('care', trackingScope(localUserId, localBabyId), entry,
        entry.entry_type === 'diaper' ? options?.diaperInventoryItemId : options?.bottleInventoryItemId);
      if (entry.entry_type !== 'custom') emitLottiMoment(entry.entry_type === 'diaper' ? 'care' : 'feeding');
      return { data, error: null, saveStatus: 'queued' as const };
    }
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { data: null, error: new Error('Nicht angemeldet'), saveStatus: 'rejected' as const };
    if (options?.expectedUserId && userData.user.id !== options.expectedUserId || options?.expectedLocalGeneration !== undefined && options.expectedLocalGeneration !== localHealthGeneration()) return { data:null,error:new Error('Activity scope changed'),saveStatus:'rejected' as const };

    const payload = {
      user_id: userData.user.id,
      baby_id: babyId ?? entry.baby_id ?? null,
      entry_type: entry.entry_type,
      start_time: entry.start_time,
      end_time: entry.end_time ?? null,
      notes: entry.notes ?? null,
      feeding_type: entry.feeding_type ?? null,
      feeding_volume_ml: entry.feeding_volume_ml ?? null,
      feeding_side: entry.feeding_side ?? null,
      diaper_type: entry.diaper_type ?? null,
      diaper_fever_measured: entry.diaper_fever_measured ?? null,
      diaper_temperature_c: entry.diaper_temperature_c ?? null,
      diaper_suppository_given: entry.diaper_suppository_given ?? null,
      diaper_suppository_dose_mg: entry.diaper_suppository_dose_mg ?? null,
      custom_activity_type_id: entry.custom_activity_type_id ?? null,
      custom_name: entry.custom_name ?? null,
      custom_emoji: entry.custom_emoji ?? null,
      custom_color: entry.custom_color ?? null,
      custom_tracking_mode: entry.custom_tracking_mode ?? null,
      custom_quantity: entry.custom_quantity ?? null,
      custom_unit: entry.custom_unit ?? null,
    };

    dispatched = true;
    const { data, error, status } = await supabase
      .from('baby_care_entries')
      .insert(payload)
      .select()
      .single();

    if (!error && data?.id) {
      if (payload.entry_type === 'feeding') {
        emitLottiMoment('feeding');
        if (
          payload.baby_id &&
          payload.feeding_type === 'BOTTLE' &&
          typeof payload.feeding_volume_ml === 'number' &&
          payload.feeding_volume_ml > 0 &&
          options?.bottleInventoryItemId !== 'none'
        ) {
          const volumeMl = payload.feeding_volume_ml;
          import('./shopping')
            .then(({ recordBottleUsage }) =>
              recordBottleUsage(payload.baby_id!, volumeMl, options?.bottleInventoryItemId)
            )
            .catch((usageError) => {
              console.warn('Failed to record bottle usage in inventory:', usageError);
            });
        }
      } else if (payload.entry_type === 'diaper') {
        emitLottiMoment('care');
        if (payload.baby_id) {
          // Dynamischer Import, weil lib/shopping.ts selbst aus dieser Datei importiert.
          import('./shopping')
            .then(({ recordDiaperUsage }) =>
              recordDiaperUsage(payload.baby_id!, options?.diaperInventoryItemId)
            )
            .catch((usageError) => {
              console.warn('Failed to record diaper usage in inventory:', usageError);
            });
        }
      }
    }

    return { data, error, saveStatus: !error && data?.id ? 'confirmed' as const :
      (error && (/^(22|23)/.test(error.code ?? '') || error.code === '42501' || status === 401 || status === 403) ? 'rejected' as const : 'confirmation_unknown' as const) };
  } catch (err) {
    return { data: null, error: err, saveStatus: dispatched ? 'confirmation_unknown' as const : 'rejected' as const };
  }
};

export const getBabyCareEntriesForDate = async (date: Date, babyId?: string, signal?: AbortSignal) => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { data: null, error: new Error('Nicht angemeldet') };

    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    let query = supabase
      .from('baby_care_entries')
      .select('*')
      .gte('start_time', startOfDay.toISOString())
      .lte('start_time', endOfDay.toISOString());

    if (babyId) {
      query = query.eq('baby_id', babyId);
    }

    const ordered = query.order('start_time', { ascending: false });
    const { data, error } = await (signal ? ordered.abortSignal(signal) : ordered);

    return { data, error };
  } catch (err) {
    return { data: null, error: err };
  }
};

export const getBabyCareEntriesForDateRange = async (startDate: Date, endDate: Date, babyId?: string) => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { data: null, error: new Error('Nicht angemeldet') };

    let query = supabase
      .from('baby_care_entries')
      .select('*')
      .gte('start_time', startDate.toISOString())
      .lte('start_time', endDate.toISOString());

    if (babyId) {
      query = query.eq('baby_id', babyId);
    }

    const { data, error } = await query.order('start_time', { ascending: true });

    return { data, error };
  } catch (err) {
    return { data: null, error: err };
  }
};

export const deleteBabyCareEntry = async (id: string, babyId?: string) => {
  try {
    const localUserId = getRuntimeDataConsents().userId;
    if (localUserId && babyId && localHealthAllowed(localUserId)) {
      const { findLocalTrackingRow, queueTrackingUpdate, trackingScope } = await import('./trackingOutbox');
      const row = await findLocalTrackingRow('care', localUserId, id, babyId);
      if (row) { await queueTrackingUpdate('care', trackingScope(localUserId, babyId), id, {}, row, true); return { error: null }; }
    }
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { error: new Error('Nicht angemeldet') };

    let query = supabase.from('baby_care_entries').delete().eq('id', id);
    if (babyId) {
      query = query.eq('baby_id', babyId);
    }

    const { error } = await query;
    return { error };
  } catch (err) {
    return { error: err };
  }
};

export const stopBabyCareEntryTimer = async (id: string, babyId?: string) => {
  try {
    const localUserId = getRuntimeDataConsents().userId;
    if (localUserId && babyId && localHealthAllowed(localUserId)) {
      const { findLocalTrackingRow, queueTrackingUpdate, trackingScope } = await import('./trackingOutbox');
      const row = await findLocalTrackingRow('care', localUserId, id, babyId);
      if (row) { const data = await queueTrackingUpdate('care', trackingScope(localUserId, babyId), id, { end_time: new Date().toISOString() }, row); return { data, error: null }; }
    }
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { error: new Error('Nicht angemeldet') };

    let query = supabase
      .from('baby_care_entries')
      .update({ end_time: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', id);

    if (babyId) {
      query = query.eq('baby_id', babyId);
    }

    const { data, error } = await query.select().single();
    return { data, error };
  } catch (err) {
    return { data: null, error: err };
  }
};

export const getBabyCareEntriesForMonth = async (date: Date, babyId?: string) => {
  const first = new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999);
  return getBabyCareEntriesForDateRange(first, last, babyId);
};

export const updateBabyCareEntry = async (
  id: string,
  updates: Partial<BabyCareEntry>,
  babyId?: string
) => {
  try {
    const localUserId = getRuntimeDataConsents().userId;
    if (localUserId && babyId && localHealthAllowed(localUserId)) {
      const { findLocalTrackingRow, queueTrackingUpdate, trackingScope } = await import('./trackingOutbox');
      const row = await findLocalTrackingRow('care', localUserId, id, babyId);
      if (row) { const data = await queueTrackingUpdate('care', trackingScope(localUserId, babyId), id, updates, row); return { data, error: null }; }
    }
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { data: null, error: new Error('Nicht angemeldet') };

    // Only allow certain fields to be updated
    const payload = {
      start_time: updates.start_time,
      end_time: updates.end_time ?? null,
      notes: updates.notes ?? null,
      feeding_type: updates.feeding_type ?? null,
      feeding_volume_ml: updates.feeding_volume_ml ?? null,
      feeding_side: updates.feeding_side ?? null,
      diaper_type: updates.diaper_type ?? null,
      diaper_fever_measured: updates.diaper_fever_measured ?? null,
      diaper_temperature_c: updates.diaper_temperature_c ?? null,
      diaper_suppository_given: updates.diaper_suppository_given ?? null,
      diaper_suppository_dose_mg: updates.diaper_suppository_dose_mg ?? null,
      custom_activity_type_id: updates.custom_activity_type_id ?? null,
      custom_name: updates.custom_name ?? null,
      custom_emoji: updates.custom_emoji ?? null,
      custom_color: updates.custom_color ?? null,
      custom_tracking_mode: updates.custom_tracking_mode ?? null,
      custom_quantity: updates.custom_quantity ?? null,
      custom_unit: updates.custom_unit ?? null,
      updated_at: new Date().toISOString(),
    };

    let query = supabase.from('baby_care_entries').update(payload).eq('id', id);
    if (babyId) {
      query = query.eq('baby_id', babyId);
    }

    const { data, error } = await query.select().single();

    return { data, error };
  } catch (err) {
    return { data: null, error: err };
  }
};

export const signOut = async () => {
  const { error } = await supabase.auth.signOut();
  return { error };
};

export const getCurrentUser = async () => {
  const { data, error } = await getCachedUser();
  return { user: data.user, error };
};

// Hilfsfunktionen für Wehen-Daten
export const saveContraction = async (contraction: Omit<Contraction, 'id' | 'user_id' | 'created_at'>) => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { data: null, error: new Error('Nicht angemeldet') };

    // Verwenden der neuen RPC-Funktion zum Hinzufügen und Synchronisieren
    const { data: rpcData, error: rpcError } = await supabase.rpc('add_contraction_and_sync', {
      p_user_id: userData.user.id,
      p_start_time: contraction.start_time,
      p_end_time: contraction.end_time,
      p_duration: contraction.duration,
      p_intensity: contraction.intensity,
      p_notes: contraction.notes || null
    });

    if (rpcError) {
      console.error('Error adding contraction with sync:', rpcError);

      // Fallback auf die alte Methode
      const { data, error } = await supabase
        .from('contractions')
        .insert({
          ...contraction,
          user_id: userData.user.id,
        })
        .select()
        .single();

      return { data, error, synced: false };
    }

    console.log('Contraction added with sync:', rpcData);

    // Umwandeln des Formats, um mit der bestehenden Implementierung kompatibel zu sein
    return {
      data: { id: rpcData.contractionId, ...contraction, user_id: userData.user.id },
      error: null,
      synced: rpcData.synced,
      syncedTo: rpcData.syncedTo
    };
  } catch (err) {
    console.error('Failed to save contraction:', err);
    return { data: null, error: err instanceof Error ? err : new Error('Unknown error') };
  }
};

export const getContractions = async () => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { data: null, error: new Error('Nicht angemeldet') };

    // Verwenden der verbesserten RPC-Funktion
    const { data: rpcData, error: rpcError } = await supabase.rpc('get_contractions_with_sync_info', {
      p_user_id: userData.user.id
    });

    if (rpcError) {
      // Fallback auf die alte Methode
      const { data: fallbackData, error: fallbackError } = await supabase
        .from('contractions')
        .select('*')
        .eq('user_id', userData.user.id)
        .order('start_time', { ascending: false });

      // A recovered legacy RPC error must not open React Native's warning overlay.
      // Keep actual load failures visible, including a failed fallback.
      const log = rpcError.code === '42803' && !fallbackError ? console.info : console.error;
      log('Falling back from get_contractions_with_sync_info:', rpcError);

      return { data: fallbackData, error: fallbackError };
    }

    console.log('Contractions with sync info:', rpcData);

    // Umwandeln des Formats, um mit der bestehenden Implementierung kompatibel zu sein
    return {
      // The RPC uses camelCase, while table queries and tracker callers use snake_case.
      data: rpcData.contractions.map((contraction: any) => ({
        ...contraction,
        start_time: contraction.start_time ?? contraction.startTime,
        end_time: contraction.end_time ?? contraction.endTime ?? null,
      })),
      error: null,
      syncInfo: rpcData.syncInfo
    };
  } catch (err) {
    console.error('Failed to fetch contractions:', err);
    return { data: null, error: err instanceof Error ? err : new Error('Unknown error') };
  }
};

// Funktion zum einmaligen Synchronisieren aller bestehenden Wehen
export const syncAllExistingContractions = async () => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { success: false, error: 'Nicht angemeldet' };

    console.log('Attempting to sync all existing contractions for user:', userData.user.id);

    // Prüfen, ob der Benutzer verknüpfte Benutzer hat
    const linkedUsersResult = await getLinkedUsersWithDetails();
    if (!linkedUsersResult.success || !linkedUsersResult.linkedUsers || linkedUsersResult.linkedUsers.length === 0) {
      console.log('No linked users found, skipping sync');
      return {
        success: true,
        message: 'Keine verknüpften Benutzer gefunden',
        syncedCount: 0,
        linkedUsers: []
      };
    }

    console.log('Found linked users:', linkedUsersResult.linkedUsers);

    // Verwenden der verbesserten RPC-Funktion
    const { data, error } = await supabase.rpc('sync_all_existing_contractions', {
      p_user_id: userData.user.id
    });

    if (error) {
      console.error('Error syncing all existing contractions:', error);

      // Fallback: Manuelles Synchronisieren der Wehen
      console.log('Attempting manual sync as fallback...');

      // Abrufen aller Wehen des Benutzers
      const { data: myContractions, error: myError } = await supabase
        .from('contractions')
        .select('*')
        .eq('user_id', userData.user.id);

      if (myError) {
        console.error('Error fetching user contractions:', myError);
        return { success: false, error: myError };
      }

      console.log(`Found ${myContractions?.length || 0} contractions for current user`);

      let syncedCount = 0;

      // Für jeden verknüpften Benutzer
      for (const linkedUser of linkedUsersResult.linkedUsers) {
        console.log(`Syncing with linked user: ${linkedUser.firstName} (${linkedUser.userId})`);

        // Abrufen aller Wehen des verknüpften Benutzers
        const { data: theirContractions, error: theirError } = await supabase
          .from('contractions')
          .select('*')
          .eq('user_id', linkedUser.userId);

        if (theirError) {
          console.error(`Error fetching contractions for linked user ${linkedUser.userId}:`, theirError);
          continue;
        }

        console.log(`Found ${theirContractions?.length || 0} contractions for linked user ${linkedUser.userId}`);

        // Kopieren aller Wehen vom Benutzer zum verknüpften Benutzer
        if (myContractions && myContractions.length > 0) {
          for (const contraction of myContractions) {
            // Prüfen, ob die Wehe bereits beim verknüpften Benutzer existiert
            const exists = theirContractions?.some(c =>
              new Date(c.start_time).getTime() === new Date(contraction.start_time).getTime()
            );

            if (!exists) {
              console.log(`Copying contraction from ${userData.user.id} to ${linkedUser.userId}:`, contraction);

              // Hinzufügen der Wehe für den verknüpften Benutzer
              const { error: insertError } = await supabase
                .from('contractions')
                .insert({
                  user_id: linkedUser.userId,
                  start_time: contraction.start_time,
                  end_time: contraction.end_time,
                  duration: contraction.duration,
                  intensity: contraction.intensity,
                  notes: contraction.notes
                });

              if (insertError) {
                console.error(`Error copying contraction to linked user ${linkedUser.userId}:`, insertError);
              } else {
                syncedCount++;
              }
            }
          }
        }

        // Kopieren aller Wehen vom verknüpften Benutzer zum Benutzer
        if (theirContractions && theirContractions.length > 0) {
          for (const contraction of theirContractions) {
            // Prüfen, ob die Wehe bereits beim Benutzer existiert
            const exists = myContractions?.some(c =>
              new Date(c.start_time).getTime() === new Date(contraction.start_time).getTime()
            );

            if (!exists) {
              console.log(`Copying contraction from ${linkedUser.userId} to ${userData.user.id}:`, contraction);

              // Hinzufügen der Wehe für den Benutzer
              const { error: insertError } = await supabase
                .from('contractions')
                .insert({
                  user_id: userData.user.id,
                  start_time: contraction.start_time,
                  end_time: contraction.end_time,
                  duration: contraction.duration,
                  intensity: contraction.intensity,
                  notes: contraction.notes
                });

              if (insertError) {
                console.error(`Error copying contraction to current user:`, insertError);
              } else {
                syncedCount++;
              }
            }
          }
        }
      }

      console.log(`Manual sync completed, synced ${syncedCount} contractions`);

      return {
        success: true,
        syncedCount,
        linkedUsers: linkedUsersResult.linkedUsers,
        message: 'Manuelle Synchronisierung erfolgreich'
      };
    }

    console.log('All existing contractions synced:', data);
    return data; // Die Funktion gibt { success: true, syncedCount: X, linkedUsers: [...] } zurück
  } catch (err) {
    console.error('Failed to sync all existing contractions:', err);
    return { success: false, error: err instanceof Error ? err.message : 'Unbekannter Fehler' };
  }
};

// Funktion zum Abrufen aller verknüpften Benutzer mit Details
export const getLinkedUsersWithDetails = async () => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { success: false, error: 'Nicht angemeldet' };

    const userId = userData.user.id;

    // Bevorzugt die ältere, eindeutigere RPC-Funktion. Einige Datenbankstände
    // haben get_linked_users_with_details nicht oder mit abweichendem Rückgabeformat.
    const { data: infoData, error: infoError } = await supabase.rpc('get_linked_users_with_info', {
      p_user_id: userId
    });

    if (!infoError) {
      console.log('Linked users with info:', infoData);
      return infoData;
    }

    console.warn('Falling back from get_linked_users_with_info to direct query:', infoError);

    const { data: links, error: linksError } = await supabase
      .from('account_links')
      .select('creator_id, invited_id, relationship_type, created_at, accepted_at')
      .or(`creator_id.eq.${userId},invited_id.eq.${userId}`)
      .eq('status', 'accepted');

    if (linksError) {
      console.error('Error fetching linked users with direct query:', linksError);
      return { success: false, error: linksError };
    }

    const linkedUserIds = Array.from(
      new Set(
        (links ?? [])
          .map((link: any) => (link.creator_id === userId ? link.invited_id : link.creator_id))
          .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
      )
    );

    if (linkedUserIds.length === 0) {
      return { success: true, linkedUsers: [] };
    }

    const { data: profiles, error: profilesError } = await supabase
      .from('profiles')
      .select('id, first_name, last_name, user_role')
      .in('id', linkedUserIds);

    if (profilesError) {
      console.error('Error fetching linked user profiles:', profilesError);
      return { success: false, error: profilesError };
    }

    const profileById = new Map((profiles ?? []).map((profile: any) => [profile.id, profile]));
    const normalizedUsers = linkedUserIds.map((linkedUserId) => {
      const profile = profileById.get(linkedUserId);
      const link = (links ?? []).find((entry: any) =>
        (entry.creator_id === userId && entry.invited_id === linkedUserId) ||
        (entry.invited_id === userId && entry.creator_id === linkedUserId)
      );

      return {
        userId: linkedUserId,
        firstName: profile?.first_name ?? '',
        lastName: profile?.last_name ?? '',
        userRole: profile?.user_role ?? null,
        relationshipType: link?.relationship_type ?? null,
        createdAt: link?.created_at ?? null,
        acceptedAt: link?.accepted_at ?? null,
      };
    });

    return {
      success: true,
      linkedUsers: normalizedUsers,
    };
  } catch (err) {
    console.error('Failed to fetch linked users with details:', err);
    return { success: false, error: err };
  }
};

export const updateContraction = async (id: string, updates: Partial<Contraction>) => {
  const { data, error } = await supabase
    .from('contractions')
    .update(updates)
    .eq('id', id)
    .select()
    .single();

  return { data, error };
};

export const deleteContraction = async (id: string) => {
  try {
    console.log(`Attempting to delete contraction with ID: ${id}`);

    const { data: userData } = await getCachedUser();
    if (!userData.user) return { error: new Error('Nicht angemeldet') };

    // Verwenden der neuen RPC-Funktion zum Löschen und Synchronisieren
    const { data: rpcData, error: rpcError } = await supabase.rpc('delete_contraction_and_sync', {
      p_user_id: userData.user.id,
      p_contraction_id: id
    });

    if (rpcError) {
      console.error(`Error deleting contraction with sync for ID ${id}:`, rpcError);

      // Fallback auf die alte Methode
      const { error } = await supabase
        .from('contractions')
        .delete()
        .eq('id', id);

      if (error) {
        console.error(`Error deleting contraction with ID ${id}:`, error);
      }

      return { error, synced: false };
    }

    console.log('Contraction deleted with sync:', rpcData);

    return {
      error: null,
      synced: rpcData.synced,
      deletedCount: rpcData.deletedCount,
      syncedCount: rpcData.syncedCount
    };
  } catch (err) {
    console.error(`Exception when deleting contraction with ID ${id}:`, err);
    return { error: err instanceof Error ? err : new Error('Unknown error during deletion') };
  }
};

// Hilfsfunktionen für den Baby-Status
export const getBabyBornStatus = async () => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { data: false, error: new Error('Nicht angemeldet') };

    const { data, error } = await supabase
      .from('user_settings')
      .select('is_baby_born')
      .eq('user_id', userData.user.id)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error && error.code !== 'PGRST116') {
      console.error('Error fetching baby born status:', error);
      return { data: false, error };
    }

    return { data: data?.is_baby_born || false, error: null };
  } catch (err) {
    console.error('Failed to get baby born status:', err);
    return { data: false, error: err };
  }
};

export const setBabyBornStatus = async (isBabyBorn: boolean) => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { data: null, error: new Error('Nicht angemeldet') };

    // Verwenden der neuen RPC-Funktion
    const { data, error } = await supabase.rpc('update_baby_born_status_and_sync', {
      p_user_id: userData.user.id,
      p_is_baby_born: isBabyBorn
    });

    if (error) {
      console.error('Error updating baby born status and syncing:', error);
      return { data: null, error };
    }

    console.log('Baby born status updated and synced:', data);

    // Extrahieren der verknüpften Benutzer aus dem Ergebnis
    const linkedUsers = data.syncResult?.linkedUsers || [];

    return {
      data: { is_baby_born: isBabyBorn },
      error: null,
      linkedUsers: linkedUsers
    };
  } catch (err) {
    console.error('Failed to set baby born status:', err);
    return { data: null, error: err };
  }
};

// Hilfsfunktionen für den Geburtsplan

// Prüfen, ob ein Geburtsplan existiert
export const hasGeburtsplan = async () => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { exists: false, error: new Error('Nicht angemeldet') };

    // Wir prüfen, ob ein Geburtsplan existiert
    const { data, error } = await supabase
      .from('geburtsplan')
      .select('id')
      .eq('user_id', userData.user.id)
      .limit(1)
      .maybeSingle();

    if (error && error.code !== 'PGRST116') throw error;

    return { exists: !!data, error: null };
  } catch (error) {
    console.error('Error checking geburtsplan existence:', error);
    return { exists: false, error };
  }
};

export const getGeburtsplan = async () => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { data: null, error: new Error('Nicht angemeldet') };

    // Wir holen alle Geburtspläne des Benutzers, sortiert nach dem neuesten zuerst
    const { data, error } = await supabase
      .from('geburtsplan')
      .select('*')
      .eq('user_id', userData.user.id)
      .order('updated_at', { ascending: false })
      .limit(1)
      .single();

    if (error && error.code !== 'PGRST116') throw error; // PGRST116 means no rows returned

    // Wenn Daten gefunden wurden, prüfen wir, ob der Inhalt ein gültiges JSON ist
    if (data && data.content) {
      try {
        // Prüfen, ob der Inhalt mit einem { beginnt (wahrscheinlich JSON)
        if (data.content.trim().startsWith('{')) {
          const parsedContent = JSON.parse(data.content);

          // Prüfen, ob es das neue Format mit structuredData und textContent ist
          if (parsedContent.structuredData && parsedContent.textContent) {
            data.structured_data = parsedContent.structuredData;
            data.textContent = parsedContent.textContent;
          }
          // Prüfen, ob es das alte Format mit allgemeineAngaben ist
          else if (parsedContent.allgemeineAngaben) {
            data.structured_data = parsedContent;
          }
          // Sonst ist es wahrscheinlich ein einfacher Text
          else {
            // Nichts tun, der Inhalt bleibt in data.content
          }
        }
      } catch (e) {
        // Wenn das Parsen fehlschlägt, ist es wahrscheinlich kein JSON, also ignorieren wir es
        console.log('Content is not valid JSON, treating as plain text');
      }
    }

    return { data, error: null };
  } catch (error) {
    console.error('Error fetching geburtsplan:', error);
    return { data: null, error };
  }
};

// Speichern oder Aktualisieren des Geburtsplans (Textversion)
export const saveGeburtsplan = async (content: string) => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { data: null, error: new Error('Nicht angemeldet') };

    // Zuerst prüfen, ob bereits ein Geburtsplan existiert
    const { data: existingData, error: fetchError } = await supabase
      .from('geburtsplan')
      .select('id')
      .eq('user_id', userData.user.id)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (fetchError && fetchError.code !== 'PGRST116') throw fetchError;

    let result;

    if (existingData && existingData.id) {
      // Wenn ein Geburtsplan existiert, aktualisieren wir diesen
      result = await supabase
        .from('geburtsplan')
        .update({
          content,
          updated_at: new Date().toISOString()
        })
        .eq('id', existingData.id)
        .select()
        .single();
    } else {
      // Wenn kein Geburtsplan existiert, erstellen wir einen neuen
      result = await supabase
        .from('geburtsplan')
        .insert({
          user_id: userData.user.id,
          content,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .select()
        .single();
    }

    const { data, error } = result;

    if (error) throw error;
    return { data, error: null };
  } catch (error) {
    console.error('Error saving geburtsplan:', error);
    return { data: null, error };
  }
};

// Speichern oder Aktualisieren des strukturierten Geburtsplans
export const saveStructuredGeburtsplan = async (structuredData: any, textContent: string) => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { data: null, error: new Error('Nicht angemeldet') };

    // Wir speichern die strukturierten Daten und den generierten Text zusammen in der content-Spalte
    const combinedData = {
      structuredData: structuredData,
      textContent: textContent
    };
    const combinedContent = JSON.stringify(combinedData);

    // Zuerst prüfen, ob bereits ein Geburtsplan existiert
    const { data: existingData, error: fetchError } = await supabase
      .from('geburtsplan')
      .select('id')
      .eq('user_id', userData.user.id)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (fetchError && fetchError.code !== 'PGRST116') throw fetchError;

    let result;

    if (existingData && existingData.id) {
      // Wenn ein Geburtsplan existiert, aktualisieren wir diesen
      result = await supabase
        .from('geburtsplan')
        .update({
          content: combinedContent,
          updated_at: new Date().toISOString()
        })
        .eq('id', existingData.id)
        .select()
        .single();
    } else {
      // Wenn kein Geburtsplan existiert, erstellen wir einen neuen
      result = await supabase
        .from('geburtsplan')
        .insert({
          user_id: userData.user.id,
          content: combinedContent,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .select()
        .single();
    }

    const { data, error } = result;

    if (error) throw error;

    // Für die Rückgabe setzen wir die strukturierten Daten, damit die Anwendung sie verwenden kann
    if (data) {
      data.structured_data = structuredData;
      data.textContent = textContent;
    }

    return { data, error: null };
  } catch (error) {
    console.error('Error saving structured geburtsplan:', error);
    return { data: null, error };
  }
};

// Löschen des Geburtsplans
export const deleteGeburtsplan = async () => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { error: new Error('Nicht angemeldet') };

    const { error } = await supabase
      .from('geburtsplan')
      .delete()
      .eq('user_id', userData.user.id);

    if (error) throw error;
    return { error: null };
  } catch (error) {
    console.error('Error deleting geburtsplan:', error);
    return { error };
  }
};

// Hilfsfunktionen für die Krankenhaus-Checkliste

// Abrufen aller Checklisten-Einträge
export const getHospitalChecklist = async () => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { data: null, error: new Error('Nicht angemeldet') };

    const { data, error } = await supabase
      .from('hospital_checklist')
      .select('*')
      .eq('user_id', userData.user.id)
      .order('position', { ascending: true });

    if (error) throw error;
    return { data, error: null };
  } catch (error) {
    console.error('Error fetching hospital checklist:', error);
    return { data: null, error };
  }
};

// Hinzufügen eines neuen Checklisten-Eintrags
export const addChecklistItem = async (item: Omit<ChecklistItem, 'id' | 'user_id' | 'created_at' | 'updated_at'>) => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { data: null, error: new Error('Nicht angemeldet') };

    const { data, error } = await supabase
      .from('hospital_checklist')
      .insert({
        ...item,
        user_id: userData.user.id,
      })
      .select()
      .single();

    if (error) throw error;
    return { data, error: null };
  } catch (error) {
    console.error('Error adding checklist item:', error);
    return { data: null, error };
  }
};

// Aktualisieren eines Checklisten-Eintrags
export const updateChecklistItem = async (id: string, updates: Partial<ChecklistItem>) => {
  try {
    const { data, error } = await supabase
      .from('hospital_checklist')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    return { data, error: null };
  } catch (error) {
    console.error('Error updating checklist item:', error);
    return { data: null, error };
  }
};

// Aktualisieren des Status eines Checklisten-Eintrags (abgehakt/nicht abgehakt)
export const toggleChecklistItem = async (id: string, isChecked: boolean) => {
  return updateChecklistItem(id, { is_checked: isChecked });
};

// Löschen eines Checklisten-Eintrags
export const deleteChecklistItem = async (id: string) => {
  try {
    const { error } = await supabase
      .from('hospital_checklist')
      .delete()
      .eq('id', id);

    if (error) throw error;
    return { error: null };
  } catch (error) {
    console.error('Error deleting checklist item:', error);
    return { error };
  }
};

// Aktualisieren der Position mehrerer Checklisten-Einträge (für Drag & Drop)
export const updateChecklistPositions = async (items: { id: string, position: number }[]) => {
  try {
    const updates = items.map(item => ({
      id: item.id,
      position: item.position
    }));

    const { data, error } = await supabase
      .from('hospital_checklist')
      .upsert(updates, { onConflict: 'id' })
      .select();

    if (error) throw error;
    return { data, error: null };
  } catch (error) {
    console.error('Error updating checklist positions:', error);
    return { data: null, error };
  }
};

// Hilfsfunktionen für Frauenarzt-Fragen

// Frage speichern
export const saveDoctorQuestion = async (question: string) => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { data: null, error: new Error('Nicht angemeldet') };

    const { data, error } = await supabase
      .from('doctor_questions')
      .insert({
        user_id: userData.user.id,
        question,
        is_answered: false,
        updated_at: new Date().toISOString()
      })
      .select()
      .single();

    if (error) throw error;
    return { data, error: null };
  } catch (error) {
    console.error('Error saving doctor question:', error);
    return { data: null, error };
  }
};

// Alle Fragen abrufen
export const getDoctorQuestions = async () => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { data: null, error: new Error('Nicht angemeldet') };

    const { data, error } = await supabase
      .from('doctor_questions')
      .select('*')
      .eq('user_id', userData.user.id)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return { data, error: null };
  } catch (error) {
    console.error('Error fetching doctor questions:', error);
    return { data: null, error };
  }
};

// Frage aktualisieren
export const updateDoctorQuestion = async (id: string, updates: Partial<DoctorQuestion>) => {
  try {
    const { data, error } = await supabase
      .from('doctor_questions')
      .update({
        ...updates,
        updated_at: new Date().toISOString()
      })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    return { data, error: null };
  } catch (error) {
    console.error('Error updating doctor question:', error);
    return { data: null, error };
  }
};

// Frage löschen
export const deleteDoctorQuestion = async (id: string) => {
  try {
    const { error } = await supabase
      .from('doctor_questions')
      .delete()
      .eq('id', id);

    if (error) throw error;
    return { error: null };
  } catch (error) {
    console.error('Error deleting doctor question:', error);
    return { error };
  }
};

// Hilfsfunktionen für App-Einstellungen

// Typ-Definition für App-Einstellungen
export type AppSettings = {
  id?: string;
  user_id?: string;
  theme: 'light' | 'dark' | 'system';
  notifications_enabled: boolean;
  sleep_window_notifications_enabled: boolean;
  feeding_notifications_enabled: boolean;
  vitamin_d_reminder_enabled: boolean;
  vitamin_d_reminder_hour: number;
  vitamin_d_reminder_minute: number;
  partner_notifications_enabled: boolean;
  planner_notifications_enabled: boolean;
  language_preference?: 'system' | 'de' | 'en' | 'es';
  resolved_language?: 'de' | 'en' | 'es';
  due_date?: string | null;
  is_baby_born?: boolean;
  preferred_backend?: 'supabase' | 'convex'; // Backend preference for dual-backend architecture
  community_identity_mode?: 'username' | 'real_name' | null;
  community_use_avatar?: boolean | null;
  created_at?: string;
  updated_at?: string;
};

// App-Einstellungen laden
export const getAppSettings = async () => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { data: null, error: new Error('Nicht angemeldet') };

    const { data, error } = await supabase
      .from('user_settings')
      .select('*')
      .eq('user_id', userData.user.id)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error && error.code !== 'PGRST116') {
      console.error('Error fetching app settings:', error);
      return { data: null, error };
    }

    // Standardwerte, falls keine Einstellungen gefunden wurden
    const defaultSettings: AppSettings = {
      theme: 'light',
      notifications_enabled: true,
      sleep_window_notifications_enabled: true,
      feeding_notifications_enabled: true,
      vitamin_d_reminder_enabled: true,
      vitamin_d_reminder_hour: 9,
      vitamin_d_reminder_minute: 0,
      partner_notifications_enabled: true,
      planner_notifications_enabled: true,
      language_preference: 'system',
      resolved_language: 'de',
      due_date: null,
      is_baby_born: false
    };

    return { data: data || defaultSettings, error: null };
  } catch (err) {
    console.error('Failed to get app settings:', err);
    return { data: null, error: err };
  }
};

// App-Einstellungen speichern
export const saveAppSettings = async (settings: Partial<AppSettings>) => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { data: null, error: new Error('Nicht angemeldet') };

    // Zuerst prüfen, ob bereits ein Eintrag existiert
    const { data: existingData, error: fetchError } = await supabase
      .from('user_settings')
      .select('id')
      .eq('user_id', userData.user.id)
      .maybeSingle();

    if (fetchError && fetchError.code !== 'PGRST116') {
      console.error('Error checking existing settings:', fetchError);
      return { data: null, error: fetchError };
    }

    let result;

    if (existingData && existingData.id) {
      // Wenn ein Eintrag existiert, aktualisieren wir diesen
      result = await supabase
        .from('user_settings')
        .update({
          ...settings,
          updated_at: new Date().toISOString()
        })
        .eq('id', existingData.id)
        .select()
        .single();
    } else {
      // Wenn kein Eintrag existiert, erstellen wir einen neuen
      result = await supabase
        .from('user_settings')
        .insert({
          user_id: userData.user.id,
          ...settings,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .select()
        .single();
    }

    if (result.error) {
      console.error('Error saving app settings:', result.error);
      return { data: null, error: result.error };
    }

    return { data: result.data, error: null };
  } catch (err) {
    console.error('Failed to save app settings:', err);
    return { data: null, error: err };
  }
};

// Typdefinitionen für Account-Verlinkung
export type AccountLink = {
  id: string;
  creator_id: string;
  invited_id: string | null;
  invitation_code: string;
  status: 'pending' | 'accepted' | 'rejected';
  created_at: string;
  expires_at: string;
  accepted_at: string | null;
  relationship_type: string | null;
};

// Funktion zum Generieren eines eindeutigen Einladungscodes
export const generateInvitationCode = () => {
  // 8-stelliger alphanumerischer Code mit nur Großbuchstaben und Zahlen
  // Vermeidet Buchstaben, die leicht verwechselt werden können (O/0, I/1, etc.)
  const allowedChars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';

  for (let i = 0; i < 8; i++) {
    const randomIndex = Math.floor(Math.random() * allowedChars.length);
    code += allowedChars[randomIndex];
  }

  return code;
};

export const buildInvitationLink = (invitationCode: string) =>
  Linking.createURL('invite', {
    queryParams: { code: invitationCode },
  });

// Funktion zum Erstellen eines Einladungslinks
export const createInvitationLink = async (userId: string, relationshipType: string = 'partner') => {
  // Generiere einen eindeutigen Code
  let invitationCode = generateInvitationCode();
  let isUnique = false;
  let attempts = 0;

  // Stelle sicher, dass der Code eindeutig ist
  while (!isUnique && attempts < 5) {
    attempts++;

    // Prüfe, ob der Code bereits existiert
    const { data: existingCode, error: checkError } = await supabase
      .from('account_links')
      .select('id')
      .eq('invitation_code', invitationCode)
      .maybeSingle();

    if (checkError) {
      console.error('Error checking invitation code uniqueness:', checkError);
      break;
    }

    if (!existingCode) {
      isUnique = true;
    } else {
      console.log(`Code ${invitationCode} already exists, generating a new one (attempt ${attempts})`);
      invitationCode = generateInvitationCode();
    }
  }

  if (!isUnique) {
    console.error('Failed to generate a unique invitation code after multiple attempts');
    return { success: false, error: { message: 'Konnte keinen eindeutigen Einladungscode generieren.' } };
  }

  console.log(`Creating invitation with code: ${invitationCode}`);
  const { data, error } = await supabase
    .from('account_links')
    .insert({
      creator_id: userId,
      invitation_code: invitationCode,
      relationship_type: relationshipType
    })
    .select();

  if (error) {
    console.error('Error creating invitation link:', error);
    return { success: false, error };
  }

  return {
    success: true,
    invitationCode: data[0].invitation_code,
    invitationLink: buildInvitationLink(data[0].invitation_code)
  };
};

// Funktion zum Abrufen aller Einladungen eines Benutzers mit Profilinformationen
export const getUserInvitations = async (userId: string) => {
  try {
    // Verwenden der neuen RPC-Funktion, die Benutzerinformationen zurückgibt
    const { data, error } = await supabase.rpc('get_user_invitations_with_info', {
      p_user_id: userId
    });

    if (error) {
      console.error('Error fetching user invitations:', error);
      return { success: false, error };
    }

    console.log('User invitations with info:', data);
    return data; // Die Funktion gibt bereits { success: true, invitations: [...] } zurück
  } catch (error) {
    console.error('Exception fetching user invitations:', error);
    return {
      success: false,
      error: { message: 'Fehler beim Abrufen der Einladungen.' }
    };
  }
};

// Funktion zum Abrufen verknüpfter Benutzer mit Profilinformationen
export const getLinkedUsers = async (userId: string) => {
  try {
    // Verwenden der neuen RPC-Funktion, die Benutzerinformationen zurückgibt
    const { data, error } = await supabase.rpc('get_linked_users_with_info', {
      p_user_id: userId
    });

    if (error) {
      console.error('Error fetching linked users:', error);
      return { success: false, error };
    }

    console.log('Linked users with info:', data);
    return data; // Die Funktion gibt bereits { success: true, linkedUsers: [...] } zurück
  } catch (error) {
    console.error('Exception fetching linked users:', error);
    return {
      success: false,
      error: { message: 'Fehler beim Abrufen der verknüpften Benutzer.' }
    };
  }
};

// Funktion zum Deaktivieren einer bestehenden Account-Verknüpfung
export const deactivateAccountLink = async (linkId: string) => {
  try {
    if (!linkId) {
      return { success: false, error: { message: 'Link-ID fehlt.' } };
    }

    const { data: userData, error: userErr } = await getCachedUser();
    if (userErr || !userData.user) {
      return { success: false, error: userErr ?? { message: 'Nicht angemeldet.' } };
    }

    const { data, error } = await supabase
      .from('account_links')
      .update({ status: 'rejected' })
      .eq('id', linkId)
      .select()
      .maybeSingle();
    invalidateConnectedUsersCache();

    if (error) {
      console.error('Error deactivating account link:', error);
      return { success: false, error };
    }

    return { success: true, link: data };
  } catch (error) {
    console.error('Exception deactivating account link:', error);
    return { success: false, error: { message: 'Fehler beim Deaktivieren der Verknüpfung.' } };
  }
};

// Funktion zum Abrufen des Entbindungstermins mit Informationen über verknüpfte Benutzer
export const getDueDateWithLinkedUsers = async (userId: string, signal?: AbortSignal) => {
  try {
    // Verwenden der neuen RPC-Funktion
    const request = supabase.rpc('get_due_date_with_linked_users', {
      p_user_id: userId
    });

    const { data, error } = await (signal ? request.abortSignal(signal) : request);
    if (error) {
      console.error('Error fetching due date with linked users:', error);
      return { success: false, error };
    }

    return data; // Die Funktion gibt { success: true, dueDate: ..., isBabyBorn: ..., linkedUsers: [...] } zurück
  } catch (error) {
    console.error('Exception fetching due date with linked users:', error);
    return {
      success: false,
      error
    };
  }
};

// Funktion zum Aktualisieren des Entbindungstermins und Synchronisieren mit verknüpften Benutzern
export const updateDueDateAndSync = async (userId: string, dueDate: Date) => {
  try {
    // Verwenden der neuen RPC-Funktion
    const { data, error } = await supabase.rpc('update_due_date_and_sync', {
      p_user_id: userId,
      p_due_date: dueDate.toISOString()
    });

    if (error) {
      console.error('Error updating due date and syncing:', error);
      return { success: false, error };
    }

    console.log('Due date updated and synced:', data);
    return data; // Die Funktion gibt { success: true, dueDate: ..., syncResult: {...} } zurück
  } catch (error) {
    console.error('Exception updating due date and syncing:', error);
    return {
      success: false,
      error: { message: 'Fehler beim Aktualisieren des Entbindungstermins.' }
    };
  }
};

// Hilfsfunktionen für Verbesserungsvorschläge

// Verbesserungsvorschlag speichern
export const saveFeatureRequest = async (request: Omit<FeatureRequest, 'id' | 'user_id' | 'created_at' | 'updated_at'>) => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { data: null, error: new Error('Nicht angemeldet') };

    const { data, error } = await supabase
      .from('feature_requests')
      .insert({
        user_id: userData.user.id,
        title: request.title,
        description: request.description,
        category: request.category,
        priority: request.priority,
        status: 'pending',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) throw error;
    return { data, error: null };
  } catch (error) {
    console.error('Error saving feature request:', error);
    return { data: null, error };
  }
};

// Alle Verbesserungsvorschläge des Benutzers abrufen
export const getFeatureRequests = async () => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { data: null, error: new Error('Nicht angemeldet') };

    const { data, error } = await supabase
      .from('feature_requests')
      .select('*')
      .eq('user_id', userData.user.id)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return { data, error: null };
  } catch (error) {
    console.error('Error fetching feature requests:', error);
    return { data: null, error };
  }
};

// Verbesserungsvorschlag löschen
export const deleteFeatureRequest = async (id: string) => {
  try {
    const { data: userData } = await getCachedUser();
    if (!userData.user) return { error: new Error('Nicht angemeldet') };

    const { error } = await supabase
      .from('feature_requests')
      .delete()
      .eq('id', id)
      .eq('user_id', userData.user.id);

    if (error) throw error;
    return { error: null };
  } catch (error) {
    console.error('Error deleting feature request:', error);
    return { error };
  }
};
