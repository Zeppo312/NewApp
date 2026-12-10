/**
 * Supabase-Zugriffe für Gesundheit & Krankheits-Modus und U-Untersuchungen.
 *
 * Alle Tabellen sind pro Kind (baby_id) und per RLS für alle Mitglieder des
 * Kindes freigegeben (Eltern, verknüpfte Partner). Gesundheitsdaten liegen nur
 * serverseitig; es gibt bewusst keinen lokalen Lese-Cache.
 */
import {
  buildHealthEntryPayload,
  mapEpisodeRow,
  mapHealthEntryRow,
  mapLegacyCareRow,
  normalizeText,
  sortEntriesDesc,
  TITLE_MAX_LENGTH,
  type EpisodeCategory,
  type HealthEntry,
  type HealthEntryInput,
  type HealthValidationError,
  type IllnessEpisode,
} from './babyHealth';
import { mapCheckupRow, type CheckupKey, type CheckupRecord } from './checkups';
import { getCachedUser, supabase } from './supabase';

type Result<T> = { data: T; error: null } | { data: null; error: object };

/** Fehler aus der Validierung, damit die UI eine passende Meldung zeigen kann. */
export class HealthValidationFailure extends Error {
  constructor(public readonly code: HealthValidationError) {
    super(code);
  }
}

const requireUserId = async (): Promise<string> => {
  const { data, error } = await getCachedUser();
  if (error) throw error;
  if (!data.user) throw new Error('Nicht angemeldet');
  return data.user.id;
};

const wrap = async <T>(run: () => Promise<T>): Promise<Result<T>> => {
  try {
    return { data: await run(), error: null };
  } catch (error) {
    return { data: null, error: error && typeof error === 'object' ? error : new Error(String(error)) };
  }
};

/** Eindeutiger Index "eine aktive Episode pro Kind" verletzt. */
export const isActiveEpisodeConflict = (error: unknown) =>
  !!error && typeof error === 'object' && (error as { code?: string }).code === '23505';

// ---------------------------------------------------------------------------
// Episoden
// ---------------------------------------------------------------------------

export const getIllnessEpisodes = (babyId: string) => wrap(async () => {
  if (!babyId) return [] as IllnessEpisode[];
  const { data, error } = await supabase
    .from('baby_illness_episodes')
    .select('*')
    .eq('baby_id', babyId)
    .order('started_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []).map(mapEpisodeRow);
});

/** Nur die aktive Episode (für den Home-Hinweis, nutzt den Teilindex). */
export const getActiveIllnessEpisode = (babyId: string) => wrap(async () => {
  if (!babyId) return null;
  const { data, error } = await supabase
    .from('baby_illness_episodes')
    .select('*')
    .eq('baby_id', babyId)
    .is('ended_at', null)
    .limit(1);
  if (error) throw error;
  return data?.[0] ? mapEpisodeRow(data[0]) : null;
});

export type EpisodeInput = {
  title: string;
  category: EpisodeCategory;
  startedAt: Date;
  endedAt?: Date | null;
  notes?: string | null;
};

const episodePayload = (input: EpisodeInput) => {
  const title = normalizeText(input.title, TITLE_MAX_LENGTH);
  if (!title) throw new Error('missingTitle');
  if (input.endedAt && input.endedAt.getTime() < input.startedAt.getTime()) throw new Error('endBeforeStart');
  return {
    title,
    category: input.category,
    started_at: input.startedAt.toISOString(),
    ended_at: input.endedAt ? input.endedAt.toISOString() : null,
    notes: normalizeText(input.notes),
  };
};

export const createIllnessEpisode = (babyId: string, input: EpisodeInput) => wrap(async () => {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('baby_illness_episodes')
    .insert({ baby_id: babyId, user_id: userId, ...episodePayload(input) })
    .select()
    .single();
  if (error) throw error;
  return mapEpisodeRow(data);
});

export const updateIllnessEpisode = (id: string, input: EpisodeInput) => wrap(async () => {
  const { data, error } = await supabase
    .from('baby_illness_episodes')
    .update(episodePayload(input))
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return mapEpisodeRow(data);
});

export const endIllnessEpisode = (episode: IllnessEpisode, endedAt: Date = new Date()) => wrap(async () => {
  const end = endedAt.getTime() < Date.parse(episode.startedAt) ? new Date(episode.startedAt) : endedAt;
  const { data, error } = await supabase
    .from('baby_illness_episodes')
    .update({ ended_at: end.toISOString() })
    .eq('id', episode.id)
    .select()
    .single();
  if (error) throw error;
  return mapEpisodeRow(data);
});

export const deleteIllnessEpisode = (id: string) => wrap(async () => {
  const { error } = await supabase.from('baby_illness_episodes').delete().eq('id', id);
  if (error) throw error;
  return true;
});

// ---------------------------------------------------------------------------
// Messwerte / Medikamente / Symptome
// ---------------------------------------------------------------------------

const HEALTH_ENTRY_LIMIT = 500;

/**
 * Einträge eines Kindes im Zeitraum, inkl. Fieber/Zäpfchen aus dem
 * Windel-Modal (nur lesend). Fällt die Altdaten-Abfrage aus, bleiben die
 * eigentlichen Einträge sichtbar.
 */
export const getHealthEntries = (babyId: string, range: { from: Date; to: Date }) => wrap(async () => {
  if (!babyId) return [] as HealthEntry[];
  const fromIso = range.from.toISOString();
  const toIso = new Date(range.to.getTime() + 5 * 60_000).toISOString();

  const [health, legacy] = await Promise.all([
    supabase
      .from('baby_health_entries')
      .select('*')
      .eq('baby_id', babyId)
      .gte('measured_at', fromIso)
      .lte('measured_at', toIso)
      .order('measured_at', { ascending: false })
      .limit(HEALTH_ENTRY_LIMIT),
    supabase
      .from('baby_care_entries')
      .select('id, baby_id, user_id, start_time, diaper_fever_measured, diaper_temperature_c, diaper_suppository_given, diaper_suppository_dose_mg')
      .eq('baby_id', babyId)
      .eq('entry_type', 'diaper')
      .or('diaper_fever_measured.eq.true,diaper_suppository_given.eq.true')
      .gte('start_time', fromIso)
      .lte('start_time', toIso)
      .order('start_time', { ascending: false })
      .limit(HEALTH_ENTRY_LIMIT),
  ]);
  if (health.error) throw health.error;
  if (legacy.error) console.warn('Health: legacy diaper fever values unavailable', legacy.error);

  const entries = (health.data ?? []).map(mapHealthEntryRow).filter((entry): entry is HealthEntry => !!entry);
  const legacyEntries = legacy.error ? [] : (legacy.data ?? []).flatMap(mapLegacyCareRow);
  return sortEntriesDesc([...entries, ...legacyEntries]);
});

/** Letzte Temperatur der letzten 3 Tage (für den Home-Hinweis). */
export const getLatestTemperature = (babyId: string) => wrap(async () => {
  const { data, error } = await supabase
    .from('baby_health_entries')
    .select('*')
    .eq('baby_id', babyId)
    .eq('entry_type', 'temperature')
    .gte('measured_at', new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString())
    .order('measured_at', { ascending: false })
    .limit(1);
  if (error) throw error;
  return data?.[0] ? mapHealthEntryRow(data[0]) : null;
});

const validatedPayload = (input: HealthEntryInput) => {
  const result = buildHealthEntryPayload(input);
  if (result.error) throw new HealthValidationFailure(result.error);
  return result.payload!;
};

export const createHealthEntry = (babyId: string, input: HealthEntryInput) => wrap(async () => {
  const payload = validatedPayload(input);
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('baby_health_entries')
    .insert({ baby_id: babyId, user_id: userId, ...payload })
    .select()
    .single();
  if (error) throw error;
  const mapped = mapHealthEntryRow(data);
  if (!mapped) throw new Error('Ungültige Antwort');
  return mapped;
});

export const updateHealthEntry = (id: string, input: HealthEntryInput) => wrap(async () => {
  if (id.startsWith('diaper-')) throw new Error('Windel-Einträge sind hier nur lesbar');
  const payload = validatedPayload(input);
  const { data, error } = await supabase
    .from('baby_health_entries')
    .update(payload)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  const mapped = mapHealthEntryRow(data);
  if (!mapped) throw new Error('Ungültige Antwort');
  return mapped;
});

export const deleteHealthEntry = (id: string) => wrap(async () => {
  if (id.startsWith('diaper-')) throw new Error('Windel-Einträge sind hier nur lesbar');
  const { error } = await supabase.from('baby_health_entries').delete().eq('id', id);
  if (error) throw error;
  return true;
});

// ---------------------------------------------------------------------------
// U-Untersuchungen
// ---------------------------------------------------------------------------

export const getCheckups = (babyId: string) => wrap(async () => {
  if (!babyId) return [] as CheckupRecord[];
  const { data, error } = await supabase.from('baby_checkups').select('*').eq('baby_id', babyId);
  if (error) throw error;
  return (data ?? []).map(mapCheckupRow).filter((row): row is CheckupRecord => !!row);
});

/**
 * Speichert Datum/Notizen einer U. Ohne Datum und Notiz wird der Eintrag
 * entfernt (= nicht mehr abgehakt).
 */
export const saveCheckup = (
  babyId: string,
  key: CheckupKey,
  input: { completedOn: string | null; notes?: string | null },
) => wrap(async () => {
  const completedOn = input.completedOn && /^\d{4}-\d{2}-\d{2}$/.test(input.completedOn) ? input.completedOn : null;
  const notes = normalizeText(input.notes);
  if (!completedOn && !notes) {
    const { error } = await supabase.from('baby_checkups').delete().eq('baby_id', babyId).eq('checkup_key', key);
    if (error) throw error;
    return null;
  }

  const { data: existing, error: existingError } = await supabase
    .from('baby_checkups')
    .select('id')
    .eq('baby_id', babyId)
    .eq('checkup_key', key)
    .maybeSingle();
  if (existingError) throw existingError;

  if (existing?.id) {
    const { data, error } = await supabase
      .from('baby_checkups')
      .update({ completed_on: completedOn, notes })
      .eq('id', existing.id)
      .select()
      .single();
    if (error) throw error;
    return mapCheckupRow(data);
  }

  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('baby_checkups')
    .insert({ baby_id: babyId, user_id: userId, checkup_key: key, completed_on: completedOn, notes })
    .select()
    .single();
  if (error) throw error;
  return mapCheckupRow(data);
});
