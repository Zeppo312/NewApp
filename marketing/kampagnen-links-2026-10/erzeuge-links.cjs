#!/usr/bin/env node
// Erzeugt aus links.json die fertigen App-Store-Kampagnenlinks und QR-Codes (SVG + PNG).
// Nur lokal: nutzt das Paket `qrcode` aus node_modules des Repos, kein Online-Dienst.
//
//   node marketing/kampagnen-links-2026-10/erzeuge-links.cjs [--pt 123456] [--no-readme]
//
// Ausgabe in out/: links.csv, links.resolved.json, qr/<ct>.{svg,png}.
// Links mit Platzhaltern (fehlender pt oder ppid) landen in qr-entwurf/ und dürfen nicht gedruckt werden.

const fs = require('fs');
const path = require('path');

let QRCode;
try {
  QRCode = require('qrcode');
} catch {
  console.error('Paket "qrcode" nicht gefunden. Im Repo-Wurzelordner `npm install` ausführen (oder `npm i --no-save qrcode`).');
  process.exit(1);
}

const dir = __dirname;
const args = process.argv.slice(2);
const argValue = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const data = JSON.parse(fs.readFileSync(path.join(dir, 'links.json'), 'utf8'));
const pt = argValue('--pt') || process.env.LOTTI_PT || data.providerToken.pt;
if (pt && !/^\d+$/.test(String(pt))) {
  console.error(`pt "${pt}" ist keine Ziffernfolge.`);
  process.exit(1);
}

const pages = Object.fromEntries(data.pages.map((p) => [p.key, p]));
const channels = Object.fromEntries(data.channels.map((c) => [c.key, c]));
const ctPattern = new RegExp(data.ctRules.pattern);

const errors = [];
const seen = new Set();
const resolved = data.links.map((link) => {
  const page = pages[link.page];
  if (!page) errors.push(`${link.id}: unbekannte Seite ${link.page}`);
  if (!channels[link.channel]) errors.push(`${link.id}: unbekannter Kanal ${link.channel}`);
  if (link.ct.length > data.ctRules.maxLength) errors.push(`${link.id}: ct länger als ${data.ctRules.maxLength} Zeichen`);
  if (!ctPattern.test(link.ct)) errors.push(`${link.id}: ct verletzt ${data.ctRules.pattern}`);
  if (seen.has(link.ct)) errors.push(`${link.id}: ct doppelt`);
  seen.add(link.ct);

  const missing = [];
  const params = new URLSearchParams();
  if (page && page.key !== 'standard') {
    if (page.ppid) params.set('ppid', page.ppid);
    else {
      params.set('ppid', page.ppidPlaceholder);
      missing.push('ppid');
    }
  }
  if (pt) params.set('pt', String(pt));
  else {
    params.set('pt', data.providerToken.placeholder);
    missing.push('pt');
  }
  params.set('ct', link.ct);
  params.set('mt', '8');

  const base = data.app.urlTemplate.replace('{country}', link.country);
  return { ...link, url: `${base}?${params.toString()}`, missing, ready: missing.length === 0 };
});

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}

const outDir = path.join(dir, 'out');
fs.rmSync(outDir, { recursive: true, force: true });
for (const sub of ['qr', 'qr-entwurf']) fs.mkdirSync(path.join(outDir, sub), { recursive: true });

const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const header = ['ct', 'kanal', 'seite', 'land', 'rolle', 'spot', 'platzierung', 'fertig', 'fehlt', 'url'];
const rows = resolved.map((l) => [l.ct, l.channel, l.page, l.country, l.role, l.spot, l.placement, l.ready ? 'ja' : 'nein', l.missing.join('+'), l.url]);
fs.writeFileSync(path.join(outDir, 'links.csv'), [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n') + '\n');
fs.writeFileSync(path.join(outDir, 'links.resolved.json'), JSON.stringify({ generatedFrom: 'links.json', pt: pt || null, links: resolved }, null, 2) + '\n');

async function writeQrCodes() {
  const opts = { errorCorrectionLevel: 'M', margin: 4, color: { dark: '#000000', light: '#ffffff' } };
  for (const l of resolved.filter((x) => x.qr)) {
    const target = path.join(outDir, l.ready ? 'qr' : 'qr-entwurf', l.ready ? l.ct : `ENTWURF-${l.ct}`);
    fs.writeFileSync(`${target}.svg`, await QRCode.toString(l.url, { ...opts, type: 'svg' }));
    await QRCode.toFile(`${target}.png`, l.url, { ...opts, type: 'png', width: 1024 });
  }
}

function updateReadme() {
  const readmePath = path.join(dir, 'README.md');
  if (!fs.existsSync(readmePath)) return;
  const readme = fs.readFileSync(readmePath, 'utf8');
  const start = '<!-- LINKS:START -->';
  const end = '<!-- LINKS:END -->';
  const a = readme.indexOf(start);
  const b = readme.indexOf(end);
  if (a < 0 || b < a) return;
  const lines = [
    start,
    '',
    `_Automatisch erzeugt von \`erzeuge-links.cjs\`. pt: ${pt ? `\`${pt}\`` : '**fehlt (Platzhalter `PT_FEHLT`)**'}._`,
    '',
  ];
  for (const ch of data.channels) {
    const own = resolved.filter((l) => l.channel === ch.key);
    lines.push(`#### ${ch.name}`, '', '| Seite | Land | Rolle | ct | Store-Link |', '| --- | --- | --- | --- | --- |');
    for (const l of own) {
      const flag = l.ready ? '' : ` ⚠ fehlt: ${l.missing.join(', ')}`;
      lines.push(`| ${pages[l.page].name} | ${l.country} | ${l.role} | \`${l.ct}\` | \`${l.url}\`${flag} |`);
    }
    lines.push('');
  }
  lines.push(end);
  fs.writeFileSync(readmePath, readme.slice(0, a) + lines.join('\n') + readme.slice(b + end.length));
}

writeQrCodes()
  .then(() => {
    if (!args.includes('--no-readme')) updateReadme();
    const ready = resolved.filter((l) => l.ready).length;
    console.log(`${resolved.length} Links erzeugt (${ready} fertig, ${resolved.length - ready} mit Platzhaltern).`);
    console.log(`QR-Codes: out/qr/ (${ready}), out/qr-entwurf/ (${resolved.length - ready}); Tabelle: out/links.csv`);
    if (!pt) console.log('Hinweis: pt fehlt. Mit --pt <Provider-Token> oder in links.json setzen und erneut ausführen.');
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
