/**
 * Gesundheit & Krankheits-Modus: Typen, Mapper und reine Logik.
 *
 * Keine Supabase-Zugriffe hier (siehe babyHealthData.ts), damit alles ohne
 * Netzwerk testbar bleibt. Alle Hinweise sind Orientierung, keine Diagnose
 * und keine Dosierempfehlung.
 */

export const EPISODE_CATEGORIES = ['fever', 'infection', 'cold', 'gastro', 'other'] as const;
export type EpisodeCategory = (typeof EPISODE_CATEGORIES)[number];

export const HEALTH_SYMPTOMS = [
  'cough', 'runny_nose', 'sore_throat', 'ear_pain', 'rash', 'vomiting',
  'diarrhea', 'no_appetite', 'lethargic', 'breathing', 'teething',
] as const;
export type HealthSymptom = (typeof HEALTH_SYMPTOMS)[number];

export const MEDICATION_KINDS = ['paracetamol', 'ibuprofen', 'nasal_drops', 'other'] as const;
export type MedicationKind = (typeof MEDICATION_KINDS)[number];

export const DOSE_UNITS = ['mg', 'ml', 'drops', 'puffs', 'pieces'] as const;
export type DoseUnit = (typeof DOSE_UNITS)[number];

export const MEASUREMENT_SITES = ['rectal', 'ear', 'oral', 'axillary', 'forehead'] as const;
export type MeasurementSite = (typeof MEASUREMENT_SITES)[number];

export type HealthEntryType = 'temperature' | 'medication' | 'symptom';

export const TEMPERATURE_MIN_C = 34;
export const TEMPERATURE_MAX_C = 43.5;
export const NOTES_MAX_LENGTH = 2000;
export const TITLE_MAX_LENGTH = 80;

export type IllnessEpisode = {
  id: string;
  babyId: string;
  userId: string;
  title: string;
  category: EpisodeCategory;
  startedAt: string;
  endedAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type HealthEntrySource = 'health' | 'diaper';

export type HealthEntry = {
  id: string;
  babyId: string;
  userId: string | null;
  type: HealthEntryType;
  measuredAt: string;
  temperatureC: number | null;
  measurementSite: MeasurementSite | null;
  medicationKind: MedicationKind | null;
  medicationName: string | null;
  doseAmount: number | null;
  doseUnit: DoseUnit | null;
  symptoms: HealthSymptom[];
  notes: string | null;
  /** 'diaper' = nur lesbar, stammt aus baby_care_entries (Windel-Modal). */
  source: HealthEntrySource;
};

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (list as readonly string[]).includes(value);

const toNumberOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
};

export const normalizeText = (value: unknown, maxLength = NOTES_MAX_LENGTH): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
};

export const normalizeSymptoms = (value: unknown): HealthSymptom[] => {
  if (!Array.isArray(value)) return [];
  const result: HealthSymptom[] = [];
  for (const raw of value) {
    if (isOneOf(HEALTH_SYMPTOMS, raw) && !result.includes(raw)) result.push(raw);
  }
  return result;
};

/** Parst Eingaben wie "38,5" oder "38.5"; null bei ungültigem Wert/Bereich. */
export const parseTemperatureInput = (value: string): number | null => {
  const parsed = toNumberOrNull(value.trim());
  if (parsed === null) return null;
  const rounded = Math.round(parsed * 10) / 10;
  return rounded >= TEMPERATURE_MIN_C && rounded <= TEMPERATURE_MAX_C ? rounded : null;
};

export const parseDoseInput = (value: string): number | null => {
  const parsed = toNumberOrNull(value.trim());
  if (parsed === null || parsed <= 0 || parsed >= 100000) return null;
  return Math.round(parsed * 100) / 100;
};

// ---------------------------------------------------------------------------
// Mapper DB-Zeile -> App-Modell
// ---------------------------------------------------------------------------

export const mapEpisodeRow = (row: any): IllnessEpisode => ({
  id: String(row.id),
  babyId: String(row.baby_id),
  userId: String(row.user_id),
  title: typeof row.title === 'string' ? row.title : '',
  category: isOneOf(EPISODE_CATEGORIES, row.category) ? row.category : 'other',
  startedAt: row.started_at,
  endedAt: row.ended_at ?? null,
  notes: row.notes ?? null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export const mapHealthEntryRow = (row: any): HealthEntry | null => {
  const type: HealthEntryType | null =
    row.entry_type === 'temperature' || row.entry_type === 'medication' || row.entry_type === 'symptom'
      ? row.entry_type
      : null;
  if (!type || !row.measured_at) return null;
  return {
    id: String(row.id),
    babyId: String(row.baby_id),
    userId: row.user_id ?? null,
    type,
    measuredAt: row.measured_at,
    temperatureC: toNumberOrNull(row.temperature_c),
    measurementSite: isOneOf(MEASUREMENT_SITES, row.measurement_site) ? row.measurement_site : null,
    medicationKind: isOneOf(MEDICATION_KINDS, row.medication_kind) ? row.medication_kind : null,
    medicationName: row.medication_name ?? null,
    doseAmount: toNumberOrNull(row.dose_amount),
    doseUnit: isOneOf(DOSE_UNITS, row.dose_unit) ? row.dose_unit : null,
    symptoms: normalizeSymptoms(row.symptoms),
    notes: row.notes ?? null,
    source: 'health',
  };
};

/**
 * Abwärtskompatibilität: Fieber/Zäpfchen aus dem Windel-Modal
 * (baby_care_entries.diaper_*) als lesbare Einträge darstellen.
 */
export const mapLegacyCareRow = (row: any): HealthEntry[] => {
  const result: HealthEntry[] = [];
  const measuredAt = row?.start_time;
  if (!measuredAt) return result;
  const base = {
    babyId: String(row.baby_id ?? ''),
    userId: row.user_id ?? null,
    measuredAt,
    measurementSite: null,
    medicationName: null,
    symptoms: [] as HealthSymptom[],
    notes: null,
    source: 'diaper' as const,
  };
  const temperature = toNumberOrNull(row.diaper_temperature_c);
  if (row.diaper_fever_measured && temperature !== null) {
    result.push({
      ...base,
      id: `diaper-temp:${row.id}`,
      type: 'temperature',
      temperatureC: temperature,
      medicationKind: null,
      doseAmount: null,
      doseUnit: null,
    });
  }
  const dose = toNumberOrNull(row.diaper_suppository_dose_mg);
  if (row.diaper_suppository_given) {
    result.push({
      ...base,
      id: `diaper-supp:${row.id}`,
      type: 'medication',
      temperatureC: null,
      // Wirkstoff ist im Windel-Modal nicht erfasst.
      medicationKind: 'other',
      medicationName: null,
      doseAmount: dose,
      doseUnit: dose !== null ? 'mg' : null,
    });
  }
  return result;
};

export const sortEntriesDesc = (entries: HealthEntry[]) =>
  [...entries].sort((a, b) => Date.parse(b.measuredAt) - Date.parse(a.measuredAt));

// ---------------------------------------------------------------------------
// Eingaben -> DB-Payload (validiert)
// ---------------------------------------------------------------------------

export type HealthEntryInput = {
  type: HealthEntryType;
  measuredAt: Date;
  temperatureC?: number | null;
  measurementSite?: MeasurementSite | null;
  medicationKind?: MedicationKind | null;
  medicationName?: string | null;
  doseAmount?: number | null;
  doseUnit?: DoseUnit | null;
  symptoms?: HealthSymptom[];
  notes?: string | null;
};

export type HealthValidationError =
  | 'invalidTime'
  | 'futureTime'
  | 'invalidTemperature'
  | 'missingMedication'
  | 'missingMedicationName'
  | 'invalidDose'
  | 'missingSymptoms';

export type HealthEntryPayload = {
  entry_type: HealthEntryType;
  measured_at: string;
  temperature_c: number | null;
  measurement_site: MeasurementSite | null;
  medication_kind: MedicationKind | null;
  medication_name: string | null;
  dose_amount: number | null;
  dose_unit: DoseUnit | null;
  symptoms: HealthSymptom[];
  notes: string | null;
};

/** Spiegelt die CHECK-Regeln der Tabelle baby_health_entries. */
export const buildHealthEntryPayload = (
  input: HealthEntryInput,
  now: Date = new Date(),
): { payload: HealthEntryPayload; error: null } | { payload: null; error: HealthValidationError } => {
  const time = input.measuredAt?.getTime?.();
  if (!Number.isFinite(time)) return { payload: null, error: 'invalidTime' };
  // Kleine Toleranz für abweichende Geräteuhren.
  if (time > now.getTime() + 5 * 60_000) return { payload: null, error: 'futureTime' };

  const notes = normalizeText(input.notes);
  const empty: HealthEntryPayload = {
    entry_type: input.type,
    measured_at: new Date(time).toISOString(),
    temperature_c: null,
    measurement_site: null,
    medication_kind: null,
    medication_name: null,
    dose_amount: null,
    dose_unit: null,
    symptoms: normalizeSymptoms(input.symptoms),
    notes,
  };

  if (input.type === 'temperature') {
    const value = input.temperatureC;
    if (typeof value !== 'number' || !Number.isFinite(value)
      || value < TEMPERATURE_MIN_C || value > TEMPERATURE_MAX_C) {
      return { payload: null, error: 'invalidTemperature' };
    }
    return {
      payload: {
        ...empty,
        temperature_c: Math.round(value * 10) / 10,
        measurement_site: isOneOf(MEASUREMENT_SITES, input.measurementSite) ? input.measurementSite : null,
      },
      error: null,
    };
  }

  if (input.type === 'medication') {
    if (!isOneOf(MEDICATION_KINDS, input.medicationKind)) return { payload: null, error: 'missingMedication' };
    const name = normalizeText(input.medicationName, TITLE_MAX_LENGTH);
    if (input.medicationKind === 'other' && !name) return { payload: null, error: 'missingMedicationName' };
    const hasAmount = input.doseAmount !== null && input.doseAmount !== undefined;
    if (hasAmount && (!Number.isFinite(input.doseAmount) || (input.doseAmount as number) <= 0
      || (input.doseAmount as number) >= 100000 || !isOneOf(DOSE_UNITS, input.doseUnit))) {
      return { payload: null, error: 'invalidDose' };
    }
    return {
      payload: {
        ...empty,
        medication_kind: input.medicationKind,
        medication_name: name,
        dose_amount: hasAmount ? Math.round((input.doseAmount as number) * 100) / 100 : null,
        dose_unit: hasAmount ? (input.doseUnit as DoseUnit) : null,
      },
      error: null,
    };
  }

  if (empty.symptoms.length === 0 && !notes) return { payload: null, error: 'missingSymptoms' };
  return { payload: empty, error: null };
};

// ---------------------------------------------------------------------------
// Fieber
// ---------------------------------------------------------------------------

export type TemperatureLevel = 'normal' | 'elevated' | 'fever' | 'high';

/**
 * Grobe Einordnung zur Darstellung (nicht diagnostisch). Orientierung an gängigen
 * Elterninformationen: ab 37,6 °C erhöht, ab 38,0 °C Fieber, ab 39,0 °C hohes Fieber.
 */
export const classifyTemperature = (celsius: number): TemperatureLevel => {
  if (celsius >= 39) return 'high';
  if (celsius >= 38) return 'fever';
  if (celsius >= 37.6) return 'elevated';
  return 'normal';
};

export const temperatureReadings = (entries: HealthEntry[]) =>
  entries
    .filter((entry) => entry.type === 'temperature' && entry.temperatureC !== null)
    .sort((a, b) => Date.parse(a.measuredAt) - Date.parse(b.measuredAt));

export type FeverStats = {
  count: number;
  latest: HealthEntry | null;
  max: HealthEntry | null;
  feverReadings: number;
};

export const getFeverStats = (entries: HealthEntry[]): FeverStats => {
  const readings = temperatureReadings(entries);
  let max: HealthEntry | null = null;
  for (const reading of readings) {
    if (!max || (reading.temperatureC as number) > (max.temperatureC as number)) max = reading;
  }
  return {
    count: readings.length,
    latest: readings.length ? readings[readings.length - 1] : null,
    max,
    feverReadings: readings.filter((reading) => (reading.temperatureC as number) >= 38).length,
  };
};

const DAY_MS = 24 * 60 * 60 * 1000;

const parseDateOnlyLocal = (value: string | null | undefined): Date | null => {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0, 0);
};

/** Alter in vollen Tagen (Geburtstag = Tag 0); null ohne Geburtsdatum. */
export const ageInDays = (birthDate: string | null | undefined, now: Date): number | null => {
  const birth = parseDateOnlyLocal(birthDate);
  if (!birth) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0);
  return Math.round((today.getTime() - birth.getTime()) / DAY_MS);
};

export type HealthWarning = 'infantFever' | 'veryHighFever';

/**
 * Warnhinweise auf Basis der Messungen der letzten 24 Stunden:
 * - Säuglinge unter 3 Monaten mit ≥ 38,0 °C: sofort ärztlich abklären.
 * - ≥ 40,0 °C: ärztlichen Rat einholen.
 */
export const getHealthWarnings = (
  entries: HealthEntry[],
  birthDate: string | null | undefined,
  now: Date = new Date(),
): HealthWarning[] => {
  const since = now.getTime() - DAY_MS;
  const recent = temperatureReadings(entries).filter((entry) => Date.parse(entry.measuredAt) >= since);
  const warnings: HealthWarning[] = [];
  const days = ageInDays(birthDate, now);
  if (days !== null && days >= 0 && days < 91 && recent.some((entry) => (entry.temperatureC as number) >= 38)) {
    warnings.push('infantFever');
  }
  if (recent.some((entry) => (entry.temperatureC as number) >= 40)) warnings.push('veryHighFever');
  return warnings;
};

// ---------------------------------------------------------------------------
// Medikamente
// ---------------------------------------------------------------------------

export type MedicationSummary = {
  /** Schlüssel: Art, bei "other" zusätzlich der Name (case-insensitiv). */
  key: string;
  kind: MedicationKind;
  name: string | null;
  lastGivenAt: string;
  lastDoseAmount: number | null;
  lastDoseUnit: DoseUnit | null;
  minutesSinceLast: number;
  dosesLast24h: number;
  fromDiaper: boolean;
};

export const medicationKey = (entry: Pick<HealthEntry, 'medicationKind' | 'medicationName' | 'source'>) => {
  if (entry.source === 'diaper') return 'diaper_suppository';
  const kind = entry.medicationKind ?? 'other';
  return kind === 'other' ? `other:${(entry.medicationName ?? '').trim().toLowerCase()}` : kind;
};

/**
 * Letzte Gabe pro Medikament, Abstand dazu und Anzahl der Gaben in 24 h.
 * Bewusst ohne Mindestabstände oder Höchstmengen: die gelten nur laut Arzt bzw.
 * Packungsbeilage und hängen von Gewicht, Alter und Präparat ab.
 */
export const summarizeMedications = (entries: HealthEntry[], now: Date = new Date()): MedicationSummary[] => {
  const nowMs = now.getTime();
  const groups = new Map<string, HealthEntry[]>();
  for (const entry of entries) {
    if (entry.type !== 'medication') continue;
    const at = Date.parse(entry.measuredAt);
    if (!Number.isFinite(at) || at > nowMs + 5 * 60_000) continue;
    const key = medicationKey(entry);
    const bucket = groups.get(key) ?? [];
    bucket.push(entry);
    groups.set(key, bucket);
  }
  const summaries: MedicationSummary[] = [];
  for (const [key, group] of groups) {
    group.sort((a, b) => Date.parse(b.measuredAt) - Date.parse(a.measuredAt));
    const last = group[0];
    const lastMs = Date.parse(last.measuredAt);
    summaries.push({
      key,
      kind: last.medicationKind ?? 'other',
      name: last.medicationName,
      lastGivenAt: last.measuredAt,
      lastDoseAmount: last.doseAmount,
      lastDoseUnit: last.doseUnit,
      minutesSinceLast: Math.max(0, Math.floor((nowMs - lastMs) / 60_000)),
      dosesLast24h: group.filter((entry) => Date.parse(entry.measuredAt) > nowMs - DAY_MS).length,
      fromDiaper: last.source === 'diaper',
    });
  }
  return summaries.sort((a, b) => a.minutesSinceLast - b.minutesSinceLast);
};

// ---------------------------------------------------------------------------
// Episoden
// ---------------------------------------------------------------------------

export const findActiveEpisode = (episodes: IllnessEpisode[]) =>
  episodes.find((episode) => episode.endedAt === null) ?? null;

/** Zeitraum, dessen Einträge zu einer Episode gezählt werden. */
export const episodeRange = (episode: IllnessEpisode, now: Date = new Date()) => ({
  from: new Date(episode.startedAt),
  to: episode.endedAt ? new Date(episode.endedAt) : now,
});

/** Ohne Episode: die letzten 7 Tage. */
export const defaultRange = (now: Date = new Date()) => ({
  from: new Date(now.getTime() - 7 * DAY_MS),
  to: now,
});

export const entriesInRange = (entries: HealthEntry[], range: { from: Date; to: Date }) => {
  const from = range.from.getTime();
  // Einträge bis kurz nach "jetzt" mitnehmen (Geräteuhren).
  const to = range.to.getTime() + 5 * 60_000;
  return entries.filter((entry) => {
    const at = Date.parse(entry.measuredAt);
    return at >= from && at <= to;
  });
};

export const episodeDurationDays = (episode: IllnessEpisode, now: Date = new Date()) => {
  const range = episodeRange(episode, now);
  return Math.max(1, Math.ceil((range.to.getTime() - range.from.getTime()) / DAY_MS));
};

export const collectSymptoms = (entries: HealthEntry[]): HealthSymptom[] => {
  const seen: HealthSymptom[] = [];
  for (const entry of sortEntriesDesc(entries)) {
    for (const symptom of entry.symptoms) if (!seen.includes(symptom)) seen.push(symptom);
  }
  return seen;
};
