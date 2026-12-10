/**
 * Kurzlebiger Speicher-Cache für loadConnectedUsers (lib/sleepData.ts).
 *
 * Liegt in einem eigenen Modul ohne Supabase-Import, damit lib/supabase.ts
 * (Auth-Wechsel, Verknüpfung lösen) und die Einlöse-Pfade für Einladungscodes
 * den Cache leeren können, ohne einen Importzyklus zu sleepData zu erzeugen.
 */
export const CONNECTED_USERS_CACHE_TTL_MS = 60_000;

type Entry<T> = { value: T; fetchedAt: number };
type Flight<T> = { generation: number; promise: Promise<T> };

const cache = new Map<string, Entry<unknown>>();
const inFlight = new Map<string, Flight<unknown>>();
let generation = 0;

/**
 * Liefert den Cache-Wert (≤ TTL), teilt eine laufende Anfrage oder startet
 * `load`. Gecacht wird nur, was `shouldCache` zulässt und was nicht durch eine
 * zwischenzeitliche Invalidierung überholt wurde.
 */
export function readThroughConnectedUsers<T>(
  key: string,
  load: () => Promise<T>,
  shouldCache: (value: T) => boolean,
  now: () => number = Date.now,
): Promise<T> {
  const hit = cache.get(key) as Entry<T> | undefined;
  if (hit && now() - hit.fetchedAt < CONNECTED_USERS_CACHE_TTL_MS) {
    return Promise.resolve(hit.value);
  }

  const running = inFlight.get(key) as Flight<T> | undefined;
  if (running && running.generation === generation) return running.promise;

  const startedIn = generation;
  const flight: Flight<T> = {
    generation: startedIn,
    promise: (async () => {
      const value = await load();
      if (startedIn === generation && shouldCache(value)) {
        cache.set(key, { value, fetchedAt: now() });
      }
      return value;
    })().finally(() => {
      if (inFlight.get(key) === flight) inFlight.delete(key);
    }),
  };
  inFlight.set(key, flight);
  return flight.promise;
}

/** Leeren bei Logout/Login und wenn sich Kontoverknüpfungen ändern. */
export function invalidateConnectedUsersCache() {
  generation += 1;
  cache.clear();
  inFlight.clear();
}
