/**
 * AsyncStorage, das auf iOS-Datenschutz (Data Protection) wartet statt zu scheitern.
 *
 * Hintergrund (Sentry LOTTI-BABY-11): iOS startet die App auch im Hintergrund
 * (Background Fetch, Push, Standort, Prewarming) - u. a. nach einem Neustart,
 * bevor das Geraet zum ersten Mal entsperrt wurde. Bis dahin sind alle Dateien
 * mit NSFileProtectionCompleteUntilFirstUserAuthentication verschluesselt. Das
 * native AsyncStorage kann dann `manifest.json` nicht lesen und lehnt *jeden*
 * Aufruf mit "Failed to read storage file ... NSCocoaErrorDomain Code=257 /
 * Operation not permitted" ab. Viele Aufrufer fangen das nicht ab
 * (onunhandledrejection) oder behandeln den Fehler wie "kein Wert gespeichert"
 * und schreiben spaeter Standardwerte ueber echte Daten.
 *
 * Die Daten selbst sind dabei intakt: RNCAsyncStorage legt das Manifest
 * bewusst nicht neu an, wenn es existiert aber gesperrt ist, und versucht die
 * Initialisierung beim naechsten Aufruf erneut.
 *
 * Deshalb pausiert dieser Wrapper Speicherzugriffe, solange die Dateien
 * gesperrt sind, und setzt sie fort, sobald ein Probe-Lesen wieder klappt
 * (spaetestens wenn die App aktiv wird - das geht nur bei entsperrtem Geraet).
 * Aufrufer sehen also weder den Fehler noch einen falschen `null`-Wert.
 *
 * Metro leitet `@react-native-async-storage/async-storage` app-weit hierher
 * um (siehe metro.config.js), damit auch Supabase-Auth und alle ~90 Aufrufer
 * ohne Einzelanpassung abgedeckt sind.
 */
import type { AsyncStorageStatic } from '@react-native-async-storage/async-storage';

type AppStateStatusLike = string | null | undefined;

export type ProtectedDataAppState = {
  readonly currentState: AppStateStatusLike;
  addEventListener: (
    type: 'change',
    listener: (state: AppStateStatusLike) => void,
  ) => { remove: () => void } | void;
};

export type ProtectedDataStorageOptions = {
  appState?: ProtectedDataAppState | null;
  /** Wartezeiten zwischen Probe-Versuchen, solange die App im Hintergrund ist. */
  retryDelaysMs?: readonly number[];
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  onLockStateChange?: (locked: boolean) => void;
};

const PROTECTED_DATA_ERROR_PATTERN =
  /NSCocoaErrorDomain Code=(?:257|513)\b|NSPOSIXErrorDomain Code=1\b|Operation not permitted/;

const DEFAULT_RETRY_DELAYS_MS = [500, 1_000, 2_000, 5_000, 10_000, 30_000];
// Im Vordergrund ist das Geraet entsperrt. Scheitert das Probe-Lesen dort
// wiederholt, ist es kein Data-Protection-Fall: Sperre aufheben, damit die
// Aufrufer den echten Fehler bekommen statt ewig zu warten.
const MAX_FOREGROUND_PROBE_FAILURES = 2;
const PROBE_KEY = '@lotti/protected-data-probe';

const messageOf = (value: unknown): string => {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && 'message' in value) {
    const message = (value as { message?: unknown }).message;
    return typeof message === 'string' ? message : '';
  }
  return '';
};

/**
 * Erkennt den Fehler, den RNCAsyncStorage liefert, wenn iOS die Dateien wegen
 * Data Protection sperrt. multiSet/multiRemove/multiMerge lehnen mit einem
 * Fehler-Array ab, die Einzel-Methoden mit einem Error.
 */
export function isProtectedDataUnavailableError(error: unknown): boolean {
  const errors = Array.isArray(error) ? error : [error];
  return errors.some((entry) => PROTECTED_DATA_ERROR_PATTERN.test(messageOf(entry)));
}

type Method = keyof Pick<
  AsyncStorageStatic,
  | 'getItem'
  | 'setItem'
  | 'removeItem'
  | 'mergeItem'
  | 'clear'
  | 'getAllKeys'
  | 'multiGet'
  | 'multiSet'
  | 'multiRemove'
  | 'multiMerge'
>;

// Index des optionalen Callback-Parameters je Methode.
const CALLBACK_INDEX: Record<Method, number> = {
  getItem: 1,
  setItem: 2,
  removeItem: 1,
  mergeItem: 2,
  clear: 0,
  getAllKeys: 0,
  multiGet: 1,
  multiSet: 1,
  multiRemove: 1,
  multiMerge: 1,
};

export function createProtectedDataAsyncStorage(
  base: AsyncStorageStatic,
  options: ProtectedDataStorageOptions = {},
): AsyncStorageStatic & { isProtectedDataLocked: () => boolean } {
  const appState = options.appState ?? null;
  const retryDelays = options.retryDelaysMs?.length ? options.retryDelaysMs : DEFAULT_RETRY_DELAYS_MS;
  const setTimer = options.setTimer ?? ((callback, ms) => setTimeout(callback, ms));
  const clearTimer = options.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));

  let locked = false;
  let waiters: (() => void)[] = [];
  let probeTimer: unknown = null;
  let probeInFlight = false;
  // Die App wurde aktiv, waehrend ein Hintergrund-Probe lief: dessen Ergebnis
  // stammt noch aus der Sperrzeit, also sofort erneut pruefen.
  let probeAgainNow = false;
  let retryIndex = 0;
  let foregroundProbeFailures = 0;
  let appStateSubscribed = false;

  const isActive = () => appState?.currentState === 'active';

  const unlock = () => {
    if (!locked) return;
    locked = false;
    retryIndex = 0;
    foregroundProbeFailures = 0;
    probeAgainNow = false;
    if (probeTimer !== null) {
      clearTimer(probeTimer);
      probeTimer = null;
    }
    options.onLockStateChange?.(false);
    const pending = waiters;
    waiters = [];
    pending.forEach((resolve) => resolve());
  };

  const scheduleProbe = (delayMs?: number) => {
    if (!locked || probeInFlight || probeTimer !== null) return;
    const delay = delayMs ?? retryDelays[Math.min(retryIndex, retryDelays.length - 1)];
    retryIndex += 1;
    probeTimer = setTimer(() => {
      probeTimer = null;
      void probe();
    }, delay);
  };

  const probe = async () => {
    if (!locked || probeInFlight) return;
    probeInFlight = true;
    try {
      await base.getItem(PROBE_KEY);
      probeInFlight = false;
      unlock();
    } catch (error) {
      probeInFlight = false;
      if (!isProtectedDataUnavailableError(error)) {
        // Anderer Fehler: nicht endlos blockieren, die Aufrufer sehen ihn selbst.
        unlock();
        return;
      }
      if (probeAgainNow) {
        probeAgainNow = false;
        void probe();
        return;
      }
      if (isActive()) {
        foregroundProbeFailures += 1;
        if (foregroundProbeFailures >= MAX_FOREGROUND_PROBE_FAILURES) {
          unlock();
          return;
        }
      }
      scheduleProbe();
    }
  };

  const subscribeToAppState = () => {
    if (appStateSubscribed || !appState) return;
    appStateSubscribed = true;
    appState.addEventListener('change', (state) => {
      // Aktiv sein geht nur mit entsperrtem Geraet - sofort neu pruefen.
      if (state === 'active' && locked) {
        retryIndex = 0;
        if (probeInFlight) {
          probeAgainNow = true;
          return;
        }
        if (probeTimer !== null) {
          clearTimer(probeTimer);
          probeTimer = null;
        }
        void probe();
      }
    });
  };

  const lock = () => {
    subscribeToAppState();
    if (!locked) {
      locked = true;
      retryIndex = 0;
      options.onLockStateChange?.(true);
    }
    scheduleProbe();
  };

  const waitUntilUnlocked = () =>
    locked ? new Promise<void>((resolve) => waiters.push(resolve)) : Promise.resolve();

  const run = async <T>(operation: () => Promise<T>): Promise<T> => {
    let foregroundRetried = false;
    for (;;) {
      await waitUntilUnlocked();
      try {
        return await operation();
      } catch (error) {
        if (!isProtectedDataUnavailableError(error)) throw error;
        // Im Vordergrund ist das Geraet entsperrt; ein bleibender Fehler ist
        // dann kein Data-Protection-Problem. Einmal erneut versuchen (Uebergang
        // beim Entsperren), danach den echten Fehler weitergeben.
        if (isActive()) {
          if (foregroundRetried) throw error;
          foregroundRetried = true;
        }
        lock();
      }
    }
  };

  const wrap = <M extends Method>(method: M): AsyncStorageStatic[M] => {
    const callbackIndex = CALLBACK_INDEX[method];
    return ((...args: unknown[]) => {
      const callback = args[callbackIndex];
      const callArgs = args.slice(0, callbackIndex);
      const call = () =>
        (base[method] as (...a: unknown[]) => Promise<unknown>).apply(base, callArgs);
      const promise = run(call);
      if (typeof callback === 'function') {
        promise.then(
          (result) => callback(null, result),
          (error) => callback(error),
        );
      }
      return promise;
    }) as AsyncStorageStatic[M];
  };

  return {
    getItem: wrap('getItem'),
    setItem: wrap('setItem'),
    removeItem: wrap('removeItem'),
    mergeItem: wrap('mergeItem'),
    clear: wrap('clear'),
    getAllKeys: wrap('getAllKeys'),
    multiGet: wrap('multiGet'),
    multiSet: wrap('multiSet'),
    multiRemove: wrap('multiRemove'),
    multiMerge: wrap('multiMerge'),
    flushGetRequests: () => base.flushGetRequests(),
    isProtectedDataLocked: () => locked,
  };
}
