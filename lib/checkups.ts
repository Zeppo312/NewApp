/**
 * U-Untersuchungen (Kinder-Richtlinie des G-BA, Gelbes Heft) als Orientierung.
 *
 * Zeitfenster und Toleranzgrenzen werden aus dem Geburtsdatum berechnet.
 * Maßgeblich bleiben das Gelbe Heft und die Kinderarztpraxis.
 */

export const CHECKUP_KEYS = ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u7a', 'u8', 'u9', 'j1'] as const;
export type CheckupKey = (typeof CHECKUP_KEYS)[number];

type Offset = { days?: number; months?: number };

export type CheckupDefinition = {
  key: CheckupKey;
  label: string;
  /** Empfohlenes Zeitfenster (inklusive). */
  start: Offset;
  end: Offset;
  /** Toleranzgrenzen (inklusive); danach gilt die U als verpasst. */
  toleranceStart: Offset;
  toleranceEnd: Offset;
  optional?: boolean;
};

export const CHECKUP_DEFINITIONS: readonly CheckupDefinition[] = [
  { key: 'u1', label: 'U1', start: { days: 0 }, end: { days: 0 }, toleranceStart: { days: 0 }, toleranceEnd: { days: 1 } },
  { key: 'u2', label: 'U2', start: { days: 3 }, end: { days: 10 }, toleranceStart: { days: 3 }, toleranceEnd: { days: 14 } },
  { key: 'u3', label: 'U3', start: { days: 28 }, end: { days: 35 }, toleranceStart: { days: 21 }, toleranceEnd: { days: 56 } },
  { key: 'u4', label: 'U4', start: { months: 3 }, end: { months: 4 }, toleranceStart: { months: 2 }, toleranceEnd: { months: 4, days: 15 } },
  { key: 'u5', label: 'U5', start: { months: 6 }, end: { months: 7 }, toleranceStart: { months: 5 }, toleranceEnd: { months: 8 } },
  { key: 'u6', label: 'U6', start: { months: 10 }, end: { months: 12 }, toleranceStart: { months: 9 }, toleranceEnd: { months: 14 } },
  { key: 'u7', label: 'U7', start: { months: 21 }, end: { months: 24 }, toleranceStart: { months: 20 }, toleranceEnd: { months: 27 } },
  { key: 'u7a', label: 'U7a', start: { months: 34 }, end: { months: 36 }, toleranceStart: { months: 33 }, toleranceEnd: { months: 38 } },
  { key: 'u8', label: 'U8', start: { months: 46 }, end: { months: 48 }, toleranceStart: { months: 43 }, toleranceEnd: { months: 50 } },
  { key: 'u9', label: 'U9', start: { months: 60 }, end: { months: 64 }, toleranceStart: { months: 58 }, toleranceEnd: { months: 66 } },
  { key: 'j1', label: 'J1', start: { months: 144 }, end: { months: 168 }, toleranceStart: { months: 132 }, toleranceEnd: { months: 180 }, optional: true },
];

export const isCheckupKey = (value: unknown): value is CheckupKey =>
  typeof value === 'string' && (CHECKUP_KEYS as readonly string[]).includes(value);

export type CheckupStatus = 'done' | 'due' | 'upcoming' | 'overdue' | 'missed';

export type CheckupRecord = {
  id: string;
  babyId: string;
  key: CheckupKey;
  completedOn: string | null;
  notes: string | null;
  updatedAt?: string;
};

export type CheckupScheduleItem = {
  definition: CheckupDefinition;
  /** YYYY-MM-DD, lokale Kalenderdaten. */
  windowStart: string;
  windowEnd: string;
  toleranceStart: string;
  toleranceEnd: string;
  status: CheckupStatus;
  record: CheckupRecord | null;
};

export const mapCheckupRow = (row: any): CheckupRecord | null => {
  if (!isCheckupKey(row?.checkup_key)) return null;
  return {
    id: String(row.id),
    babyId: String(row.baby_id),
    key: row.checkup_key,
    completedOn: typeof row.completed_on === 'string' ? row.completed_on.slice(0, 10) : null,
    notes: row.notes ?? null,
    updatedAt: row.updated_at,
  };
};

const pad = (value: number) => String(value).padStart(2, '0');

export const toDateOnly = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const parseDateOnly = (value: string | null | undefined): Date | null => {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0, 0);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** Kalendermonate addieren; Monatsende wird geklemmt (31.01. + 1 Monat = 28./29.02.). */
export const addOffset = (base: Date, offset: Offset): Date => {
  const months = offset.months ?? 0;
  const targetMonthIndex = base.getMonth() + months;
  const year = base.getFullYear() + Math.floor(targetMonthIndex / 12);
  const month = ((targetMonthIndex % 12) + 12) % 12;
  const lastDay = new Date(year, month + 1, 0).getDate();
  const result = new Date(year, month, Math.min(base.getDate(), lastDay), 12, 0, 0, 0);
  if (offset.days) result.setDate(result.getDate() + offset.days);
  return result;
};

export const getCheckupStatus = (
  item: Pick<CheckupScheduleItem, 'windowStart' | 'windowEnd' | 'toleranceEnd'>,
  record: CheckupRecord | null,
  today: string,
): CheckupStatus => {
  if (record?.completedOn) return 'done';
  if (today < item.windowStart) return 'upcoming';
  if (today <= item.windowEnd) return 'due';
  if (today <= item.toleranceEnd) return 'overdue';
  return 'missed';
};

export const computeCheckupSchedule = (
  birthDate: string | null | undefined,
  records: CheckupRecord[],
  now: Date = new Date(),
  options: { includeOptional?: boolean } = {},
): CheckupScheduleItem[] => {
  const birth = parseDateOnly(birthDate);
  if (!birth) return [];
  const today = toDateOnly(now);
  const byKey = new Map(records.map((record) => [record.key, record]));
  return CHECKUP_DEFINITIONS
    .filter((definition) => options.includeOptional || !definition.optional)
    .map((definition) => {
      const windowStart = toDateOnly(addOffset(birth, definition.start));
      const windowEnd = toDateOnly(addOffset(birth, definition.end));
      const toleranceStart = toDateOnly(addOffset(birth, definition.toleranceStart));
      const toleranceEnd = toDateOnly(addOffset(birth, definition.toleranceEnd));
      const record = byKey.get(definition.key) ?? null;
      return {
        definition,
        windowStart,
        windowEnd,
        toleranceStart,
        toleranceEnd,
        record,
        status: getCheckupStatus({ windowStart, windowEnd, toleranceEnd }, record, today),
      };
    });
};

/** Die nächste relevante U (fällig/überfällig vor anstehend). */
export const getNextCheckup = (schedule: CheckupScheduleItem[]): CheckupScheduleItem | null =>
  schedule.find((item) => item.status === 'overdue' || item.status === 'due')
  ?? schedule.find((item) => item.status === 'upcoming')
  ?? null;

/**
 * Vorschlag für einen Planer-Termin: Start des Zeitfensters (10:00 Uhr), bei
 * bereits laufendem Fenster der nächste Werktag.
 */
export const suggestCheckupAppointment = (item: CheckupScheduleItem, now: Date = new Date()): Date => {
  const windowStart = parseDateOnly(item.windowStart) ?? now;
  const candidate = new Date(Math.max(windowStart.getTime(), now.getTime()));
  if (candidate.getTime() !== windowStart.getTime()) candidate.setDate(candidate.getDate() + 1);
  while (candidate.getDay() === 0 || candidate.getDay() === 6) candidate.setDate(candidate.getDate() + 1);
  candidate.setHours(10, 0, 0, 0);
  return candidate;
};
