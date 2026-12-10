/**
 * useLottiLevel
 *
 * Liefert die langfristige Lotti-Stufe + Gesamtpunkte (all-time).
 *
 * MVP: Aggregation aus den bestehenden Tabellen, ohne neue Progress-Tabelle.
 * Lädt bis zu FETCH_LIMIT Einträge pro Tabelle und gruppiert clientseitig
 * nach Kalendertag — Caps werden in `computeDayPoints` angewandt.
 *
 * HINWEIS für später:
 *   Wenn ein/e Nutzer/in mehrere Monate Daten hat, sollte das auf eine
 *   kleine `lotti_progress_daily`-Tabelle (date, baby_id, feeding_pts,
 *   care_pts, sleep_pts, bonus_pts) umgestellt werden — per Trigger oder
 *   Upsert beim Insert. Bis dahin reicht die clientseitige Aggregation.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@/lib/navigation/useFocusEffect';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, supabaseUrl } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { coalesceLottiProgressRead } from '@/lib/lottiProgressReads';
import { localHealthGeneration } from '@/lib/localHealthStorage';
import { useActiveBaby } from '@/contexts/ActiveBabyContext';
import {
  aggregateEntriesByDay,
  computeLevelInfo,
  sumDayPointsAcrossMap,
  type LottiLevelInfo,
} from '@/lib/lottiPoints';

const FETCH_LIMIT = 10000;
const LAST_SEEN_LEVEL_KEY = (babyId: string | null | undefined) =>
  `lotti_last_seen_level:${babyId ?? 'default'}`;
const LEVEL_UP_DISPLAY_MS = 5500;

export type LottiLevelData = {
  totalPoints: number;
  level: LottiLevelInfo;
  /** true für ~5,5 Sekunden, nachdem ein Level-Up erkannt wurde */
  levelJustIncreased: boolean;
  /** sofort manuell „gesehen" markieren (z. B. nach Tap auf Glow) */
  acknowledgeLevelUp: () => void;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
};

const initialLevel: LottiLevelInfo = computeLevelInfo(0);

export function useLottiLevel(): LottiLevelData {
  const { activeBabyId, isReady } = useActiveBaby();
  const userId = useAuth().user?.id ?? null;
  const requestId = useRef(0);
  const [totalPoints, setTotalPoints] = useState(0);
  const [level, setLevel] = useState<LottiLevelInfo>(initialLevel);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [levelJustIncreased, setLevelJustIncreased] = useState(false);
  const levelUpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const acknowledgeLevelUp = useCallback(() => {
    if (levelUpTimerRef.current) {
      clearTimeout(levelUpTimerRef.current);
      levelUpTimerRef.current = null;
    }
    setLevelJustIncreased(false);
  }, []);

  // Cleanup beim Unmount.
  useEffect(() => {
    return () => {
      if (levelUpTimerRef.current) clearTimeout(levelUpTimerRef.current);
    };
  }, []);

  // Vergleicht das gerade berechnete Level mit dem zuletzt gesehenen
  // (persistiert in AsyncStorage). Beim ersten Mal wird nur gespeichert,
  // ohne Animation auszulösen.
  const checkLevelUp = useCallback(
    async (newLevel: number, babyKey: string | null, current: () => boolean) => {
      try {
        const key = LAST_SEEN_LEVEL_KEY(babyKey);
        const stored = await AsyncStorage.getItem(key);
        if (!current()) return;

        if (stored === null) {
          await AsyncStorage.setItem(key, String(newLevel));
          return;
        }

        const prev = parseInt(stored, 10);
        if (Number.isFinite(prev) && newLevel > prev) {
          setLevelJustIncreased(true);
          if (levelUpTimerRef.current) clearTimeout(levelUpTimerRef.current);
          levelUpTimerRef.current = setTimeout(() => {
            setLevelJustIncreased(false);
            levelUpTimerRef.current = null;
          }, LEVEL_UP_DISPLAY_MS);
          await AsyncStorage.setItem(key, String(newLevel));
        } else if (Number.isFinite(prev) && newLevel < prev) {
          // Z. B. bei Baby-Wechsel: nur den gespeicherten Wert anpassen,
          // nichts anzeigen.
          await AsyncStorage.setItem(key, String(newLevel));
        }
      } catch {
        // Stillschweigend ignorieren — Persistenz ist optional.
      }
    },
    [],
  );

  const load = useCallback(async (force = false) => {
    if (!isReady) return;
    const request = ++requestId.current;
    const generation = localHealthGeneration();
    const current = () => request === requestId.current && generation === localHealthGeneration();
    setError(null);

    if (!userId) {
      setTotalPoints(0);
      setLevel(initialLevel);
      setIsLoading(false);
      return;
    }

    try {
      const key = JSON.stringify(['level', supabaseUrl, userId, activeBabyId, generation]);
      const [careRes, sleepRes] = await coalesceLottiProgressRead(key, async (signal) => {
        let careQuery = supabase
          .from('baby_care_entries')
          .select('feeding_type, diaper_type, start_time')
          .limit(FETCH_LIMIT);

        if (activeBabyId) {
          careQuery = careQuery.eq('baby_id', activeBabyId);
        } else {
          careQuery = careQuery.eq('user_id', userId);
        }

        let sleepQuery = supabase
          .from('sleep_entries')
          .select('start_time')
          .limit(FETCH_LIMIT);

        // Mit Baby: alle Einträge des Babys (RLS begrenzt auf Baby-Mitglieder).
        if (activeBabyId) {
          sleepQuery = sleepQuery.eq('baby_id', activeBabyId);
        } else {
          sleepQuery = sleepQuery.or(
            `user_id.eq.${userId},partner_id.eq.${userId},shared_with_user_id.eq.${userId}`,
          );
        }

        const results = await Promise.all([careQuery.abortSignal(signal), sleepQuery.abortSignal(signal)]);
        const [careRes, sleepRes] = results;
        if (careRes.error) throw careRes.error;
        if (sleepRes.error) throw sleepRes.error;

        return results;
      }, force);
      if (!current()) return;

      const rows = [
        ...((careRes.data ?? []).map((r) => ({
          start_time: r.start_time,
          feeding: !!r.feeding_type,
          care: !!r.diaper_type,
        }))),
        ...((sleepRes.data ?? []).map((r) => ({
          start_time: r.start_time,
          sleep: true,
        }))),
      ];

      const map = aggregateEntriesByDay(rows);
      const total = sumDayPointsAcrossMap(map);
      const nextLevel = computeLevelInfo(total);

      setTotalPoints(total);
      setLevel(nextLevel);
      void checkLevelUp(nextLevel.level, activeBabyId ?? null, current);
    } catch (err) {
      if (!current()) return;
      const message = err instanceof Error ? err.message : 'Unbekannter Fehler';
      setError(message);
    } finally {
      if (current()) setIsLoading(false);
    }
  }, [activeBabyId, checkLevelUp, isReady, userId]);

  useEffect(() => {
    acknowledgeLevelUp();
    setTotalPoints(0);
    setLevel(initialLevel);
    setError(null);
    setIsLoading(true);
    void load();
    return () => { requestId.current += 1; };
  }, [acknowledgeLevelUp, load]);

  useFocusEffect(
    useCallback(() => {
      if (!isReady) return;
      load();
    }, [isReady, load]),
  );

  const refresh = useCallback(() => load(true), [load]);

  return {
    totalPoints,
    level,
    levelJustIncreased,
    acknowledgeLevelUp,
    isLoading,
    error,
    refresh,
  };
}
