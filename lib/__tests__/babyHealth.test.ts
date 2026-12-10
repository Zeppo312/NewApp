import {
  ageInDays,
  buildHealthEntryPayload,
  classifyTemperature,
  collectSymptoms,
  defaultRange,
  entriesInRange,
  episodeDurationDays,
  episodeRange,
  findActiveEpisode,
  getFeverStats,
  getHealthWarnings,
  mapEpisodeRow,
  mapHealthEntryRow,
  mapLegacyCareRow,
  normalizeSymptoms,
  parseDoseInput,
  parseTemperatureInput,
  summarizeMedications,
  type HealthEntry,
  type IllnessEpisode,
} from '../babyHealth';
import { buildFeverChartGeometry } from '../babyHealthChart';

const NOW = new Date('2026-12-10T12:00:00.000Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

const entry = (overrides: Partial<HealthEntry>): HealthEntry => ({
  id: overrides.id ?? Math.random().toString(36).slice(2),
  babyId: 'baby-1',
  userId: 'user-1',
  type: 'temperature',
  measuredAt: hoursAgo(1),
  temperatureC: null,
  measurementSite: null,
  medicationKind: null,
  medicationName: null,
  doseAmount: null,
  doseUnit: null,
  symptoms: [],
  notes: null,
  source: 'health',
  ...overrides,
});

const temp = (celsius: number, h: number, extra: Partial<HealthEntry> = {}) =>
  entry({ type: 'temperature', temperatureC: celsius, measuredAt: hoursAgo(h), ...extra });

const med = (kind: HealthEntry['medicationKind'], h: number, extra: Partial<HealthEntry> = {}) =>
  entry({ type: 'medication', medicationKind: kind, measuredAt: hoursAgo(h), ...extra });

describe('input parsing', () => {
  it('accepts comma and dot decimals and rounds to one decimal', () => {
    expect(parseTemperatureInput('38,45')).toBe(38.5);
    expect(parseTemperatureInput(' 37.2 ')).toBe(37.2);
  });

  it('rejects implausible temperatures and garbage', () => {
    expect(parseTemperatureInput('33.9')).toBeNull();
    expect(parseTemperatureInput('43.6')).toBeNull();
    expect(parseTemperatureInput('abc')).toBeNull();
    expect(parseTemperatureInput('')).toBeNull();
  });

  it('parses doses within the DB range', () => {
    expect(parseDoseInput('2,5')).toBe(2.5);
    expect(parseDoseInput('0')).toBeNull();
    expect(parseDoseInput('-1')).toBeNull();
    expect(parseDoseInput('100000')).toBeNull();
  });

  it('deduplicates and filters unknown symptoms', () => {
    expect(normalizeSymptoms(['cough', 'cough', 'nope', 'rash'])).toEqual(['cough', 'rash']);
    expect(normalizeSymptoms(null)).toEqual([]);
  });
});

describe('buildHealthEntryPayload', () => {
  const at = new Date(NOW.getTime() - 60_000);

  it('builds a temperature payload and clears unrelated fields', () => {
    const result = buildHealthEntryPayload({
      type: 'temperature', measuredAt: at, temperatureC: 38.46, measurementSite: 'ear',
      medicationKind: 'ibuprofen', doseAmount: 5, doseUnit: 'ml', notes: '  nachts  ',
    }, NOW);
    expect(result.error).toBeNull();
    expect(result.payload).toMatchObject({
      entry_type: 'temperature', temperature_c: 38.5, measurement_site: 'ear',
      medication_kind: null, dose_amount: null, dose_unit: null, notes: 'nachts',
    });
  });

  it('rejects future times beyond a small clock tolerance', () => {
    const future = new Date(NOW.getTime() + 10 * 60_000);
    expect(buildHealthEntryPayload({ type: 'temperature', measuredAt: future, temperatureC: 38 }, NOW).error).toBe('futureTime');
    const slightlyAhead = new Date(NOW.getTime() + 60_000);
    expect(buildHealthEntryPayload({ type: 'temperature', measuredAt: slightlyAhead, temperatureC: 38 }, NOW).error).toBeNull();
  });

  it('rejects invalid dates and temperatures', () => {
    expect(buildHealthEntryPayload({ type: 'temperature', measuredAt: new Date('x'), temperatureC: 38 }, NOW).error).toBe('invalidTime');
    expect(buildHealthEntryPayload({ type: 'temperature', measuredAt: at, temperatureC: null }, NOW).error).toBe('invalidTemperature');
    expect(buildHealthEntryPayload({ type: 'temperature', measuredAt: at, temperatureC: 50 }, NOW).error).toBe('invalidTemperature');
  });

  it('validates medication kind, name for "other" and dose/unit pairing', () => {
    expect(buildHealthEntryPayload({ type: 'medication', measuredAt: at }, NOW).error).toBe('missingMedication');
    expect(buildHealthEntryPayload({ type: 'medication', measuredAt: at, medicationKind: 'other', medicationName: '  ' }, NOW).error)
      .toBe('missingMedicationName');
    expect(buildHealthEntryPayload({ type: 'medication', measuredAt: at, medicationKind: 'paracetamol', doseAmount: 125, doseUnit: null }, NOW).error)
      .toBe('invalidDose');
    const ok = buildHealthEntryPayload({
      type: 'medication', measuredAt: at, medicationKind: 'paracetamol', doseAmount: 125, doseUnit: 'mg', temperatureC: 39,
    }, NOW);
    expect(ok.payload).toMatchObject({ medication_kind: 'paracetamol', dose_amount: 125, dose_unit: 'mg', temperature_c: null });
    const withoutDose = buildHealthEntryPayload({ type: 'medication', measuredAt: at, medicationKind: 'nasal_drops', doseUnit: 'drops' }, NOW);
    expect(withoutDose.payload).toMatchObject({ dose_amount: null, dose_unit: null });
  });

  it('requires symptoms or a note for symptom entries', () => {
    expect(buildHealthEntryPayload({ type: 'symptom', measuredAt: at }, NOW).error).toBe('missingSymptoms');
    expect(buildHealthEntryPayload({ type: 'symptom', measuredAt: at, notes: 'quengelig' }, NOW).payload?.notes).toBe('quengelig');
    expect(buildHealthEntryPayload({ type: 'symptom', measuredAt: at, symptoms: ['cough'] }, NOW).payload?.symptoms).toEqual(['cough']);
  });
});

describe('mappers', () => {
  it('maps episode rows with a safe category fallback', () => {
    const episode = mapEpisodeRow({
      id: 'e1', baby_id: 'b', user_id: 'u', title: 'Infekt', category: 'weird', started_at: hoursAgo(5),
      ended_at: null, notes: null, created_at: hoursAgo(5), updated_at: hoursAgo(5),
    });
    expect(episode).toMatchObject({ id: 'e1', category: 'other', endedAt: null });
  });

  it('maps health rows and parses numeric strings', () => {
    const mapped = mapHealthEntryRow({
      id: 'h1', baby_id: 'b', user_id: 'u', entry_type: 'temperature', measured_at: hoursAgo(1),
      temperature_c: '38.7', measurement_site: 'rectal', symptoms: ['cough', 'x'], dose_amount: null,
    });
    expect(mapped).toMatchObject({ temperatureC: 38.7, measurementSite: 'rectal', symptoms: ['cough'], source: 'health' });
    expect(mapHealthEntryRow({ id: 'x', entry_type: 'unknown', measured_at: hoursAgo(1) })).toBeNull();
  });

  it('maps legacy diaper fever and suppository values as read-only entries', () => {
    const rows = mapLegacyCareRow({
      id: 'c1', baby_id: 'b', user_id: 'u', start_time: hoursAgo(2), diaper_fever_measured: true,
      diaper_temperature_c: 38.9, diaper_suppository_given: true, diaper_suppository_dose_mg: 125,
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ id: 'diaper-temp:c1', type: 'temperature', temperatureC: 38.9, source: 'diaper' });
    expect(rows[1]).toMatchObject({ id: 'diaper-supp:c1', type: 'medication', doseAmount: 125, doseUnit: 'mg', source: 'diaper' });
    expect(mapLegacyCareRow({ id: 'c2', start_time: hoursAgo(1), diaper_fever_measured: false, diaper_temperature_c: 39 })).toEqual([]);
  });
});

describe('fever logic', () => {
  it('classifies temperatures at the documented boundaries', () => {
    expect(classifyTemperature(37.5)).toBe('normal');
    expect(classifyTemperature(37.6)).toBe('elevated');
    expect(classifyTemperature(38)).toBe('fever');
    expect(classifyTemperature(39)).toBe('high');
  });

  it('computes latest, max and fever count', () => {
    const stats = getFeverStats([temp(38.2, 5), temp(39.4, 3), temp(37.4, 1), med('ibuprofen', 2)]);
    expect(stats.count).toBe(3);
    expect(stats.latest?.temperatureC).toBe(37.4);
    expect(stats.max?.temperatureC).toBe(39.4);
    expect(stats.feverReadings).toBe(2);
  });

  it('warns for infants under three months with fever in the last 24 hours', () => {
    expect(getHealthWarnings([temp(38.0, 2)], '2026-10-01', NOW)).toEqual(['infantFever']);
    expect(getHealthWarnings([temp(38.0, 30)], '2026-10-01', NOW)).toEqual([]);
    expect(getHealthWarnings([temp(38.5, 2)], '2026-01-01', NOW)).toEqual([]);
    expect(getHealthWarnings([temp(40.1, 2)], '2026-01-01', NOW)).toEqual(['veryHighFever']);
    expect(getHealthWarnings([temp(40.1, 2)], null, NOW)).toEqual(['veryHighFever']);
  });

  it('computes age in days from a date-only birth date', () => {
    expect(ageInDays('2026-12-10', NOW)).toBe(0);
    expect(ageInDays('2026-09-11', NOW)).toBe(90);
    expect(ageInDays(null, NOW)).toBeNull();
  });
});

describe('summarizeMedications', () => {
  it('groups by medication, reports time since last dose and doses in 24h', () => {
    const summary = summarizeMedications([
      med('paracetamol', 7, { doseAmount: 125, doseUnit: 'mg' }),
      med('paracetamol', 2.5, { doseAmount: 125, doseUnit: 'mg' }),
      med('paracetamol', 30),
      med('ibuprofen', 5),
      med('other', 1, { medicationName: 'Salbe' }),
      med('other', 3, { medicationName: 'salbe ' }),
      temp(39, 1),
    ], NOW);
    expect(summary.map((s) => s.key)).toEqual(['other:salbe', 'paracetamol', 'ibuprofen']);
    const para = summary.find((s) => s.key === 'paracetamol')!;
    expect(para.minutesSinceLast).toBe(150);
    expect(para.dosesLast24h).toBe(2);
    expect(para.lastDoseAmount).toBe(125);
    expect(summary.find((s) => s.key === 'other:salbe')!.dosesLast24h).toBe(2);
  });

  it('keeps legacy suppositories separate and ignores future doses', () => {
    const summary = summarizeMedications([
      med('other', 1, { source: 'diaper', doseAmount: 125, doseUnit: 'mg' }),
      med('ibuprofen', -2),
    ], NOW);
    expect(summary).toHaveLength(1);
    expect(summary[0]).toMatchObject({ key: 'diaper_suppository', fromDiaper: true });
  });
});

describe('episodes and ranges', () => {
  const episode = (overrides: Partial<IllnessEpisode>): IllnessEpisode => ({
    id: 'e', babyId: 'b', userId: 'u', title: 'Infekt', category: 'infection', startedAt: hoursAgo(50),
    endedAt: null, notes: null, createdAt: hoursAgo(50), updatedAt: hoursAgo(50), ...overrides,
  });

  it('finds the active episode and derives ranges', () => {
    const active = episode({ id: 'a' });
    expect(findActiveEpisode([episode({ id: 'old', endedAt: hoursAgo(100) }), active])?.id).toBe('a');
    expect(episodeRange(active, NOW).to).toBe(NOW);
    expect(episodeDurationDays(active, NOW)).toBe(3);
    expect(defaultRange(NOW).from.toISOString()).toBe('2026-12-03T12:00:00.000Z');
  });

  it('filters entries to the range and collects symptoms newest first', () => {
    const entries = [
      entry({ type: 'symptom', symptoms: ['cough'], measuredAt: hoursAgo(10) }),
      entry({ type: 'symptom', symptoms: ['rash', 'cough'], measuredAt: hoursAgo(2) }),
      entry({ type: 'symptom', symptoms: ['vomiting'], measuredAt: hoursAgo(80) }),
    ];
    const inRange = entriesInRange(entries, { from: new Date(hoursAgo(24)), to: NOW });
    expect(inRange).toHaveLength(2);
    expect(collectSymptoms(inRange)).toEqual(['rash', 'cough']);
  });
});

describe('buildFeverChartGeometry', () => {
  it('scales time on x and keeps at least 36–40 °C on y', () => {
    const geometry = buildFeverChartGeometry([temp(38, 4), temp(39, 2), temp(37, 0)], { width: 220, height: 120, padding: 10 });
    expect(geometry.minC).toBe(36);
    expect(geometry.maxC).toBe(40);
    expect(geometry.points.map((p) => Math.round(p.x))).toEqual([10, 110, 210]);
    expect(geometry.points[1].y).toBeLessThan(geometry.points[0].y);
    expect(geometry.feverLineY).toBeCloseTo(60);
    expect(geometry.path.startsWith('M10.0,')).toBe(true);
  });

  it('extends the axis for extreme values and centers a single reading', () => {
    const geometry = buildFeverChartGeometry([temp(41.2, 1)], { width: 120, height: 100, padding: 10 });
    expect(geometry.maxC).toBe(42);
    expect(geometry.points[0].x).toBe(60);
  });
});
