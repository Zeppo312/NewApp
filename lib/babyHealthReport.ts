/**
 * Kinderarzt-Übergabe: HTML-Zusammenfassung einer Krankheits-Episode und
 * PDF-Export/Teilen (gleiches Muster wie lib/geburtsplan-utils.ts).
 */
import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import {
  collectSymptoms,
  getFeverStats,
  sortEntriesDesc,
  temperatureReadings,
  type HealthEntry,
  type IllnessEpisode,
} from './babyHealth';
import { buildFeverChartGeometry } from './babyHealthChart';
import {
  categoryLabel,
  formatDateShort,
  formatDateTime,
  formatDose,
  formatTemperature,
  medicationDisplayName,
  siteLabel,
  symptomLabel,
  type BabyHealthTranslator,
} from './babyHealthTranslations';

export type HealthReportInput = {
  babyName: string | null;
  birthDate: string | null;
  episode: IllnessEpisode | null;
  range: { from: Date; to: Date };
  entries: HealthEntry[];
  openQuestions: string[];
  now?: Date;
};

export const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const chartSvg = (entries: HealthEntry[], localeTag: string) => {
  const readings = temperatureReadings(entries);
  if (readings.length === 0) return '';
  const width = 640;
  const height = 200;
  const geometry = buildFeverChartGeometry(readings, { width, height, padding: 24 });
  const grid = geometry.gridLines
    .map((line) => `<line x1="24" x2="${width - 24}" y1="${line.y.toFixed(1)}" y2="${line.y.toFixed(1)}" stroke="#EADFD6" stroke-width="1"/>`
      + `<text x="2" y="${(line.y + 4).toFixed(1)}" font-size="10" fill="#8A6F64">${line.celsius}°</text>`)
    .join('');
  const points = geometry.points
    .map((point) => `<circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="3.5" fill="${point.celsius >= 38 ? '#D9534F' : '#7D5A50'}"/>`)
    .join('');
  const label = escapeHtml(formatTemperature(38, localeTag));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 ${width} ${height}" role="img">${grid}`
    + `<line x1="24" x2="${width - 24}" y1="${geometry.feverLineY.toFixed(1)}" y2="${geometry.feverLineY.toFixed(1)}" stroke="#D9534F" stroke-dasharray="5 4" stroke-width="1"/>`
    + `<text x="${width - 70}" y="${(geometry.feverLineY - 4).toFixed(1)}" font-size="10" fill="#D9534F">${label}</text>`
    + `<path d="${geometry.path}" fill="none" stroke="#7D5A50" stroke-width="2"/>${points}</svg>`;
};

/** Reines HTML (ohne Gerätezugriffe), damit es testbar bleibt. */
export const buildHealthReportHtml = (input: HealthReportInput, t: BabyHealthTranslator, localeTag: string): string => {
  const now = input.now ?? new Date();
  const entries = sortEntriesDesc(input.entries);
  const temps = entries.filter((entry) => entry.type === 'temperature');
  const meds = entries.filter((entry) => entry.type === 'medication');
  const symptomEntries = entries.filter((entry) => entry.symptoms.length > 0 || (entry.type === 'symptom' && entry.notes));
  const stats = getFeverStats(entries);
  const none = escapeHtml(t('report.none'));
  const cell = (value: string | null | undefined) => (value ? escapeHtml(value) : none);

  const period = `${formatDateShort(input.range.from, localeTag)} – ${
    input.episode && !input.episode.endedAt ? t('report.ongoing') : formatDateShort(input.range.to, localeTag)}`;

  const tempRows = temps.map((entry) => `<tr><td>${cell(formatDateTime(entry.measuredAt, localeTag))}</td>`
    + `<td class="num${(entry.temperatureC ?? 0) >= 38 ? ' fever' : ''}">${cell(formatTemperature(entry.temperatureC as number, localeTag))}</td>`
    + `<td>${cell(entry.measurementSite ? siteLabel(t, entry.measurementSite) : null)}</td>`
    + `<td>${cell(entry.source === 'diaper' ? t('fever.fromDiaper') : entry.notes)}</td></tr>`).join('');

  const medRows = meds.map((entry) => `<tr><td>${cell(formatDateTime(entry.measuredAt, localeTag))}</td>`
    + `<td>${cell(medicationDisplayName(t, entry))}</td>`
    + `<td class="num">${cell(formatDose(t, entry.doseAmount, entry.doseUnit, localeTag))}</td>`
    + `<td>${cell(entry.notes)}</td></tr>`).join('');

  const symptomRows = symptomEntries.map((entry) => `<tr><td>${cell(formatDateTime(entry.measuredAt, localeTag))}</td>`
    + `<td>${cell(entry.symptoms.map((symptom) => symptomLabel(t, symptom)).join(', '))}</td>`
    + `<td>${cell(entry.type === 'symptom' ? entry.notes : null)}</td></tr>`).join('');

  const allSymptoms = collectSymptoms(entries).map((symptom) => symptomLabel(t, symptom)).join(', ');
  const questions = input.openQuestions.filter((q) => q.trim()).slice(0, 15);

  const table = (head: string[], rows: string) => rows
    ? `<table><thead><tr>${head.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`
    : `<p class="muted">${none}</p>`;

  const child = [input.babyName, input.birthDate ? t('report.born', { date: formatDateShort(input.birthDate, localeTag) }) : null]
    .filter(Boolean).join(', ');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(t('report.title'))}</title><style>
@page{size:A4;margin:1.4cm}body{font-family:Arial,Helvetica,sans-serif;color:#3E2C25;font-size:10pt;line-height:1.45;margin:0}
h1{font-size:18pt;margin:0 0 2px;color:#7D5A50}h2{font-size:12pt;color:#7D5A50;border-bottom:1px solid #EADFD6;padding-bottom:3px;margin:16px 0 6px}
.meta{color:#8A6F64;font-size:9pt}.grid{display:flex;gap:12px;margin-top:10px}.box{flex:1;border:1px solid #EADFD6;border-radius:8px;padding:8px}
.k{font-size:8pt;color:#8A6F64;text-transform:uppercase;letter-spacing:.04em}.v{font-size:12pt;font-weight:700}
table{width:100%;border-collapse:collapse;margin-top:4px}th,td{text-align:left;padding:4px 6px;border-bottom:1px solid #F1E8E1;vertical-align:top}
th{font-size:8.5pt;color:#8A6F64;font-weight:600}.num{white-space:nowrap}.fever{color:#C9302C;font-weight:700}.muted{color:#8A6F64}
ul{margin:4px 0 0 18px;padding:0}.footer{margin-top:18px;border-top:1px solid #EADFD6;padding-top:8px;font-size:8.5pt;color:#8A6F64}
</style></head><body>
<h1>${escapeHtml(t('report.title'))}</h1>
<div class="meta">${escapeHtml(t('report.created', { date: formatDateTime(now, localeTag) }))}</div>
<div class="grid">
<div class="box"><div class="k">${escapeHtml(t('report.child'))}</div><div class="v">${cell(child)}</div></div>
<div class="box"><div class="k">${escapeHtml(t('report.episode'))}</div><div class="v">${cell(input.episode
    ? `${input.episode.title} (${categoryLabel(t, input.episode.category)})` : t('episode.last7days'))}</div></div>
<div class="box"><div class="k">${escapeHtml(t('report.period'))}</div><div class="v">${escapeHtml(period)}</div></div>
</div>
<div class="grid">
<div class="box"><div class="k">${escapeHtml(t('fever.max'))}</div><div class="v">${cell(stats.max ? formatTemperature(stats.max.temperatureC as number, localeTag) : null)}</div></div>
<div class="box"><div class="k">${escapeHtml(t('fever.latest'))}</div><div class="v">${cell(stats.latest
    ? `${formatTemperature(stats.latest.temperatureC as number, localeTag)} · ${formatDateTime(stats.latest.measuredAt, localeTag)}` : null)}</div></div>
<div class="box"><div class="k">${escapeHtml(t('report.symptoms'))}</div><div class="v">${cell(allSymptoms)}</div></div>
</div>
${input.episode?.notes ? `<h2>${escapeHtml(t('report.notes'))}</h2><p>${escapeHtml(input.episode.notes)}</p>` : ''}
<h2>${escapeHtml(t('report.fever'))}</h2>
${chartSvg(entries, localeTag)}
${table([t('report.time'), t('report.value'), t('report.site'), t('report.note')], tempRows)}
<h2>${escapeHtml(t('report.medication'))}</h2>
${table([t('report.time'), t('entry.field.medication'), t('report.dose'), t('report.note')], medRows)}
<h2>${escapeHtml(t('report.symptoms'))}</h2>
${table([t('report.time'), t('report.symptoms'), t('report.note')], symptomRows)}
<h2>${escapeHtml(t('report.openQuestions'))}</h2>
${questions.length ? `<ul>${questions.map((q) => `<li>${escapeHtml(q)}</li>`).join('')}</ul>` : `<p class="muted">${none}</p>`}
<div class="footer">${escapeHtml(t('report.footer'))}<br/>${escapeHtml(t('disclaimer.body'))}</div>
</body></html>`;
};

export type ShareReportOutcome = 'shared' | 'printed' | 'unavailable';

export const shareHealthReportPdf = async (html: string, t: BabyHealthTranslator): Promise<ShareReportOutcome> => {
  // Android: Druckdialog bietet "Als PDF speichern" direkt an (wie Geburtsplan).
  if (Platform.OS === 'android' || Platform.OS === 'web') {
    await Print.printAsync({ html });
    return 'printed';
  }
  const pdf = await Print.printToFileAsync({ html, base64: false });
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';
  await Sharing.shareAsync(pdf.uri, { mimeType: 'application/pdf', dialogTitle: t('report.dialogTitle'), UTI: 'com.adobe.pdf' });
  return 'shared';
};

/** Vorbelegter Text für /doctor-questions (draft-Parameter, max. 1000 Zeichen). */
export const buildEpisodeDoctorDraft = (
  t: BabyHealthTranslator,
  localeTag: string,
  episode: IllnessEpisode | null,
  entries: HealthEntry[],
): string => {
  const parts: string[] = [];
  const stats = getFeverStats(entries);
  if (episode) {
    parts.push(t('doctorDraft.episode', {
      title: episode.title,
      date: formatDateShort(episode.startedAt, localeTag),
      max: stats.max ? formatTemperature(stats.max.temperatureC as number, localeTag) : t('report.none'),
    }));
  }
  const symptoms = collectSymptoms(entries).map((symptom) => symptomLabel(t, symptom));
  if (symptoms.length) parts.push(t('doctorDraft.symptoms', { symptoms: symptoms.join(', ') }));
  parts.push(t('doctorDraft.question'));
  return parts.join('').slice(0, 1000);
};
