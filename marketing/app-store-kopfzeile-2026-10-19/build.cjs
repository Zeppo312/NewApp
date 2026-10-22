// NODE_PATH=<bundled node_modules> node marketing/app-store-kopfzeile-2026-10-19/build.cjs
// Existing app captures are drawn without retouching. Exports are opaque sRGB PNG.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const sharp = require('sharp');

const root = __dirname;
const sourceRoot = path.join(root, '../app-store-neugestaltung-2026-10-14/serie/captures');
const out = path.join(root, 'export');
const copy = {
  'de-DE': {
    title: ['Euer Babyalltag.', 'Gemeinsam im Blick.'],
    support: 'Stillen, Schlaf und Windeln.',
    detail: 'Eintragen. Teilen. Nachsehen.',
  },
  'en-US': {
    title: ['Your baby’s day.', 'Together in view.'],
    support: 'Feeds, sleep and diapers.',
    detail: 'Log. Share. Stay up to date.',
  },
  'es-ES': {
    title: ['El día de tu bebé.', 'Todo a mano.'],
    support: 'Tomas, sueño y pañales.',
    detail: 'Registra. Comparte. Consulta.',
  },
};
const ink = '#33263A';
const accent = '#75489E';
const font = 'Arial';
const report = { generatedAt: new Date().toISOString(), files: [], sources: [], checks: [] };

function text(ctx, value, x, y, size, color, weight = 400, maxWidth) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color;
  const width = ctx.measureText(value).width;
  if (maxWidth && width > maxWidth) throw new Error(`Text too wide: ${value}: ${width}`);
  ctx.fillText(value, x, y);
}

function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

async function save(canvas, file) {
  const dest = path.join(out, file);
  await sharp(canvas.toBuffer('image/png')).flatten({ background: '#FCF7F1' })
    .toColourspace('srgb').removeAlpha().png().toFile(dest);
  const meta = await sharp(dest).metadata();
  if (meta.hasAlpha || meta.space !== 'srgb') throw new Error(`Invalid color/alpha: ${file}`);
  report.files.push({ file, width: meta.width, height: meta.height, channels: meta.channels,
    hasAlpha: meta.hasAlpha, space: meta.space,
    sha256: crypto.createHash('sha256').update(fs.readFileSync(dest)).digest('hex') });
  return dest;
}

async function search(locale) {
  const canvas = createCanvas(3840, 2560);
  const ctx = canvas.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, 3840, 2560);
  bg.addColorStop(0, '#FCF7F1');
  bg.addColorStop(0.54, '#F7EFEA');
  bg.addColorStop(1, '#EEE5F3');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 3840, 2560);
  ctx.fillStyle = '#EEE5F3';
  ctx.beginPath(); ctx.ellipse(2770, 1310, 1000, 1040, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#F0E2DA';
  ctx.beginPath(); ctx.ellipse(300, 2350, 1200, 730, -0.3, 0, Math.PI * 2); ctx.fill();

  // Important copy stays inside Apple's central 2168 x 1030 search safe area.
  const c = copy[locale];
  text(ctx, 'Lotti Baby', 875, 937, 67, accent, 600);
  text(ctx, c.title[0], 867, 1120, 116, ink, 700, 1340);
  text(ctx, c.title[1], 867, 1259, 116, accent, 700, 1340);
  text(ctx, c.support, 875, 1418, 65, '#6A5B70', 400, 1290);
  ctx.fillStyle = '#D8C5E5'; ctx.fillRect(875, 1510, 115, 6);
  text(ctx, c.detail, 875, 1618, 54, '#6A5B70', 400, 1290);

  const source = path.join(sourceRoot, locale, 'iphone/02-gemeinsam.png');
  const capture = await loadImage(source);
  const x = 2300, y = 590, w = 650, h = w * capture.height / capture.width;
  ctx.shadowColor = 'rgba(66, 40, 77, 0.22)';
  ctx.shadowBlur = 85; ctx.shadowOffsetY = 45;
  ctx.fillStyle = '#2B2430'; rounded(ctx, x - 15, y - 15, w + 30, h + 30, 105); ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.save(); rounded(ctx, x, y, w, h, 90); ctx.clip();
  ctx.drawImage(capture, x, y, w, h);
  ctx.restore();
  report.sources.push({ locale, source: path.relative(root, source),
    sha256: crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex') });
  const dest = await save(canvas, `lotti-baby-suchergebnisse-${locale}-3840x2560.png`);
  await sharp(dest).resize({ width: 1152 }).png().toFile(path.join(out, `vorschau-suche-${locale}.png`));
  await sharp(dest).extract({ left: 836, top: 765, width: 2168, height: 1030 })
    .resize({ width: 1084 }).png().toFile(path.join(out, `sicherer-ausschnitt-suche-${locale}.png`));
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  for (const locale of Object.keys(copy)) await search(locale);
  const headerSource = path.join(root, 'quelle/kopfzeile-illustration.png');
  if (fs.existsSync(headerSource)) {
    const header = path.join(out, 'lotti-baby-kopfzeile-3840x1646.png');
    await sharp(headerSource).resize(3840, 1646, { fit: 'fill' })
      .flatten({ background: '#FCF7F1' }).toColourspace('srgb').removeAlpha().png().toFile(header);
    const meta = await sharp(header).metadata();
    report.files.push({ file: path.basename(header), width: meta.width, height: meta.height,
      channels: meta.channels, hasAlpha: meta.hasAlpha, space: meta.space,
      sha256: crypto.createHash('sha256').update(fs.readFileSync(header)).digest('hex') });
    await sharp(header).resize({ width: 1440 }).png().toFile(path.join(out, 'vorschau-kopfzeile.png'));
    await sharp(header).extract({ left: 1097, top: 492, width: 1646, height: 661 })
      .resize({ width: 1234 }).png().toFile(path.join(out, 'sicherer-ausschnitt-kopfzeile.png'));
  }
  report.checks.push('Search copy width checked; real localized captures used; opaque sRGB exports.');
  fs.writeFileSync(path.join(root, 'pruefung.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report.files));
})().catch(error => { console.error(error.message); process.exitCode = 1; });
