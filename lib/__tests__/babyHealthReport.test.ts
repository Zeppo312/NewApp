import type { HealthEntry, IllnessEpisode } from '../babyHealth';
import { buildEpisodeDoctorDraft, buildHealthReportHtml, escapeHtml } from '../babyHealthReport';
import { createBabyHealthTranslator } from '../babyHealthTranslations';

jest.mock('expo-print', () => ({ printAsync: jest.fn(), printToFileAsync: jest.fn() }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));

const t = createBabyHealthTranslator('de');
const NOW = new Date('2026-12-10T12:00:00.000Z');

const base: Omit<HealthEntry, 'id' | 'type' | 'measuredAt'> = {
  babyId: 'b', userId: 'u', temperatureC: null, measurementSite: null, medicationKind: null, medicationName: null,
  doseAmount: null, doseUnit: null, symptoms: [], notes: null, source: 'health',
};

const entries: HealthEntry[] = [
  { ...base, id: '1', type: 'temperature', measuredAt: '2026-12-09T20:00:00.000Z', temperatureC: 39.2, measurementSite: 'rectal' },
  { ...base, id: '2', type: 'temperature', measuredAt: '2026-12-10T06:00:00.000Z', temperatureC: 38.1, source: 'diaper' },
  { ...base, id: '3', type: 'medication', measuredAt: '2026-12-09T20:15:00.000Z', medicationKind: 'paracetamol', doseAmount: 125, doseUnit: 'mg' },
  { ...base, id: '4', type: 'symptom', measuredAt: '2026-12-10T07:00:00.000Z', symptoms: ['cough', 'ear_pain'], notes: '<b>trinkt wenig</b>' },
];

const episode: IllnessEpisode = {
  id: 'e', babyId: 'b', userId: 'u', title: 'Fieber & Husten', category: 'infection',
  startedAt: '2026-12-09T18:00:00.000Z', endedAt: null, notes: 'Kita-Infekt', createdAt: '', updatedAt: '',
};

describe('buildHealthReportHtml', () => {
  const html = buildHealthReportHtml({
    babyName: 'Lotti <3',
    birthDate: '2026-03-01',
    episode,
    range: { from: new Date(episode.startedAt), to: NOW },
    entries,
    openQuestions: ['Ab wann wieder in die Kita?', '  '],
    now: NOW,
  }, t, 'de-DE');

  it('contains all handover sections in German', () => {
    for (const heading of ['Kinderarzt-Übergabe', 'Temperaturverlauf', 'Medikamentengaben', 'Symptome', 'Offene Fragen an den Kinderarzt']) {
      expect(html).toContain(heading);
    }
    expect(html).toContain('39,2 °C');
    expect(html).toContain('Po (rektal)');
    expect(html).toContain('aus Windel-Eintrag');
    expect(html).toContain('Paracetamol');
    expect(html).toContain('125 mg');
    expect(html).toContain('Husten, Ohrenschmerzen');
    expect(html).toContain('Ab wann wieder in die Kita?');
    expect(html).toContain('laufend');
    expect(html).toContain('<svg');
  });

  it('escapes user-provided text', () => {
    expect(html).toContain('Lotti &lt;3');
    expect(html).toContain('&lt;b&gt;trinkt wenig&lt;/b&gt;');
    expect(html).not.toContain('<b>trinkt wenig</b>');
    expect(html).toContain('Fieber &amp; Husten');
  });

  it('keeps the medical disclaimer in the footer', () => {
    expect(html).toContain('Keine ärztliche Dokumentation');
    expect(html).toContain('116 117');
  });

  it('renders placeholders without data', () => {
    const empty = buildHealthReportHtml({
      babyName: null, birthDate: null, episode: null, range: { from: new Date('2026-12-03'), to: NOW }, entries: [], openQuestions: [], now: NOW,
    }, t, 'de-DE');
    expect(empty).toContain('Letzte 7 Tage');
    expect(empty).not.toContain('<svg');
  });
});

describe('escapeHtml', () => {
  it('escapes all HTML-relevant characters', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });
});

describe('buildEpisodeDoctorDraft', () => {
  it('summarizes episode, max temperature and symptoms and ends with a question prompt', () => {
    const draft = buildEpisodeDoctorDraft(t, 'de-DE', episode, entries);
    expect(draft).toContain('„Fieber & Husten“');
    expect(draft).toContain('39,2 °C');
    expect(draft).toContain('Husten, Ohrenschmerzen');
    expect(draft.endsWith('Frage: ')).toBe(true);
  });

  it('stays within the 1000 character draft limit', () => {
    const long = { ...episode, title: 'x'.repeat(2000) };
    expect(buildEpisodeDoctorDraft(t, 'de-DE', long, entries).length).toBeLessThanOrEqual(1000);
    expect(buildEpisodeDoctorDraft(t, 'de-DE', null, [])).toBe('Frage: ');
  });
});
