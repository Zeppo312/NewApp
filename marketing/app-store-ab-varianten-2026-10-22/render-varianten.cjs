// Export der A/B-Varianten für Apples Produktseiten-Test.
// Aufruf (siehe README): node render-varianten.cjs [varianten-id ...]
// Liest varianten.json + template.html, Layouts/Formate/Originaltexte aus der Serie vom 14.10.
// und die unveränderten echten Aufnahmen aus deren captures/<locale>/<device>/<motiv>.png.
// Schreibt export/<variante>/<locale>/<format>/<NN-motiv>.png sowie export/pruefung.json.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const sharp = require('sharp');

const root = __dirname;
const seriesRoot = path.join(root, '..', 'app-store-neugestaltung-2026-10-14', 'serie');
const series = JSON.parse(fs.readFileSync(path.join(seriesRoot, 'series.json'), 'utf8'));
const { variants } = JSON.parse(fs.readFileSync(path.join(root, 'varianten.json'), 'utf8'));
const wanted = process.argv.slice(2);
const locales = ['de-DE', 'en-US', 'es-ES'];
const brand = 'Lotti Baby';
const motifs = Object.fromEntries(series.motifs.map((m) => [m.id, m]));

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const report = { generated: new Date().toISOString(), files: [], missingCaptures: [], problems: [] };
  for (const variant of variants.filter((v) => !wanted.length || wanted.includes(v.id))) {
    for (const id of variant.order) if (!motifs[id]) report.problems.push({ variant: variant.id, problem: 'Unbekanntes Motiv', motif: id });
    for (const locale of locales) {
      for (const format of series.formats) {
        const page = await browser.newPage({ viewport: { width: format.w, height: format.h }, deviceScaleFactor: 1 });
        await page.goto(pathToFileURL(path.join(root, 'template.html')).href);
        const outDir = path.join(root, 'export', variant.id, locale, format.id);
        fs.rmSync(outDir, { recursive: true, force: true });
        fs.mkdirSync(outDir, { recursive: true });
        for (const [index, id] of variant.order.entries()) {
          const motif = motifs[id];
          if (!motif) continue;
          const capture = path.join(seriesRoot, 'captures', locale, format.device, id + '.png');
          if (!fs.existsSync(capture)) {
            report.missingCaptures.push({ variant: variant.id, locale, format: format.id, motif: id });
            continue;
          }
          const text = (variant.text[id] && variant.text[id][locale]) || motif.text[locale];
          await page.evaluate((spec) => window.renderSpec(spec), {
            w: format.w, h: format.h, device: format.device, layout: series.layouts[format.device],
            title: text.title, support: text.support, brand, lang: locale, theme: variant.theme,
            image: pathToFileURL(capture).href,
          });
          await page.evaluate(() => document.fonts.ready);
          const m = await page.evaluate(() => window.measure());
          const where = { variant: variant.id, locale, format: format.id, motif: id };
          for (const line of m.lines) {
            if (line.left < m.copyLeft - 1 || line.right > m.copyRight + 1) {
              report.problems.push({ ...where, problem: 'Text läuft über den Satzspiegel', text: line.text });
            }
          }
          if (m.copyBottom > m.deviceTop - 24) report.problems.push({ ...where, problem: 'Text kollidiert mit Geräterahmen' });
          const raw = await page.screenshot({ type: 'png', omitBackground: false });
          const out = path.join(outDir, String(index + 1).padStart(2, '0') + '-' + id.replace(/^\d+-/, '') + '.png');
          // Ohne Alphakanal, sRGB, verlustfrei.
          await sharp(raw).removeAlpha().toColorspace('srgb').png({ compressionLevel: 9 }).toFile(out);
          const meta = await sharp(out).metadata();
          const entry = {
            file: path.relative(root, out), width: meta.width, height: meta.height, hasAlpha: meta.hasAlpha,
            space: meta.space, bytes: fs.statSync(out).size, capture: path.relative(root, capture),
            captureSha256: crypto.createHash('sha256').update(fs.readFileSync(capture)).digest('hex'),
          };
          if (meta.width !== format.w || meta.height !== format.h) report.problems.push({ file: entry.file, problem: 'Falsche Abmessungen' });
          if (meta.hasAlpha) report.problems.push({ file: entry.file, problem: 'Alphakanal vorhanden' });
          report.files.push(entry);
        }
        await page.close();
      }
      console.log('ok', variant.id, locale);
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(root, 'export', 'pruefung.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ rendered: report.files.length, missing: report.missingCaptures.length, problems: report.problems }, null, 2));
  if (report.problems.length) process.exitCode = 1;
  else if (report.missingCaptures.length) process.exitCode = 2;
})();
