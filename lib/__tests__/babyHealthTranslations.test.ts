import { DOSE_UNITS, EPISODE_CATEGORIES, HEALTH_SYMPTOMS, MEASUREMENT_SITES, MEDICATION_KINDS } from '../babyHealth';
import {
  BABY_HEALTH_TRANSLATIONS,
  categoryLabel,
  checkupStatusLabel,
  createBabyHealthTranslator,
  doseUnitLabel,
  formatDose,
  formatElapsed,
  formatTemperature,
  medicationDisplayName,
  medicationKindLabel,
  siteLabel,
  symptomLabel,
  translateBabyHealth,
  type BabyHealthLocale,
} from '../babyHealthTranslations';

const LOCALES: BabyHealthLocale[] = ['de', 'en', 'es'];
const placeholders = (value: string) => (value.match(/\{\{\w+\}\}/g) ?? []).sort();

describe('baby health translations', () => {
  it('keeps all three catalogs in sync, non-empty and with the same placeholders', () => {
    const germanKeys = Object.keys(BABY_HEALTH_TRANSLATIONS.de).sort();
    for (const locale of LOCALES) {
      const catalog = BABY_HEALTH_TRANSLATIONS[locale];
      expect(Object.keys(catalog).sort()).toEqual(germanKeys);
      for (const key of germanKeys) {
        const value = catalog[key as keyof typeof catalog];
        expect(value.trim()).not.toBe('');
        expect(placeholders(value)).toEqual(placeholders(BABY_HEALTH_TRANSLATIONS.de[key as keyof typeof catalog]));
      }
    }
  });

  it('has a label for every enum value in every locale', () => {
    for (const locale of LOCALES) {
      const t = createBabyHealthTranslator(locale);
      for (const symptom of HEALTH_SYMPTOMS) expect(symptomLabel(t, symptom)).not.toMatch(/^symptom\./);
      for (const kind of MEDICATION_KINDS) expect(medicationKindLabel(t, kind)).not.toMatch(/^med\./);
      for (const unit of DOSE_UNITS) expect(doseUnitLabel(t, unit)).not.toMatch(/^unit\./);
      for (const site of MEASUREMENT_SITES) expect(siteLabel(t, site)).not.toMatch(/^site\./);
      for (const category of EPISODE_CATEGORIES) expect(categoryLabel(t, category)).not.toMatch(/^episode\./);
      for (const status of ['done', 'due', 'upcoming', 'overdue', 'missed'] as const) {
        expect(checkupStatusLabel(t, status)).not.toMatch(/^status\./);
      }
    }
  });

  it('interpolates parameters and keeps unknown placeholders', () => {
    expect(translateBabyHealth('de', 'med.lastGiven', { elapsed: '3 Std.' })).toBe('Vor 3 Std. gegeben');
    expect(translateBabyHealth('en', 'med.lastGiven', { elapsed: '3 h' })).toBe('Given 3 h ago');
    expect(translateBabyHealth('es', 'med.doses24h', { count: 2 })).toBe('2× en 24 h');
    expect(translateBabyHealth('de', 'med.doses24h')).toBe('{{count}}× in 24 Std.');
  });

  it('always keeps the non-dosing disclaimer in the medication hint', () => {
    expect(translateBabyHealth('de', 'med.hint')).toMatch(/keine Dosierempfehlung/);
    expect(translateBabyHealth('en', 'med.hint')).toMatch(/does not give dosing advice/);
    expect(translateBabyHealth('es', 'med.hint')).toMatch(/no da recomendaciones de dosis/);
  });
});

describe('formatters', () => {
  const de = createBabyHealthTranslator('de');
  const en = createBabyHealthTranslator('en');

  it('formats elapsed time', () => {
    expect(formatElapsed(de, 0)).toBe('gerade eben');
    expect(formatElapsed(de, 45)).toBe('45 Min.');
    expect(formatElapsed(de, 120)).toBe('2 Std.');
    expect(formatElapsed(de, 200)).toBe('3 Std. 20 Min.');
    expect(formatElapsed(en, 200)).toBe('3 h 20 min');
    expect(formatElapsed(de, 60 * 50)).toBe('2 Tg.');
  });

  it('formats temperatures and doses with locale decimals', () => {
    expect(formatTemperature(38.5, 'de-DE')).toBe('38,5 °C');
    expect(formatTemperature(38, 'en-US')).toBe('38.0 °C');
    expect(formatDose(de, 2.5, 'ml', 'de-DE')).toBe('2,5 ml');
    expect(formatDose(de, 3, 'drops', 'de-DE')).toBe('3 Tropfen');
    expect(formatDose(de, null, 'mg', 'de-DE')).toBeNull();
  });

  it('builds readable medication names', () => {
    expect(medicationDisplayName(de, { medicationKind: 'ibuprofen', medicationName: null })).toBe('Ibuprofen');
    expect(medicationDisplayName(de, { medicationKind: 'paracetamol', medicationName: 'Saft' })).toBe('Paracetamol (Saft)');
    expect(medicationDisplayName(de, { medicationKind: 'other', medicationName: 'Salbe' })).toBe('Salbe');
    expect(medicationDisplayName(de, { medicationKind: 'other', medicationName: null, source: 'diaper' })).toBe('Zäpfchen (aus Windel-Eintrag)');
  });
});
