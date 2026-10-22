import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'website/seo');
// SEO_OUT=../lottibaby-website schreibt direkt ins Website-Repo (Deploy per Push).
const out = process.env.SEO_OUT ? path.resolve(process.env.SEO_OUT) : path.join(source, 'public');
const pages = JSON.parse(fs.readFileSync(path.join(source, 'features.json'), 'utf8'));
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const jsonLd = data => `<script type="application/ld+json">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>`;
// Zweiter Satz der Überschrift im Rosé-Akzent – wie im Hero der Startseite.
const headline = text => {
  const [first, ...rest] = text.split(/(?<=[.?!])\s+/);
  return rest.length ? `${escape(first)}<span>${escape(rest.join(' '))}</span>` : escape(text);
};
const productPages = {
  'wehen-timer': '98163514-3af2-4af7-8837-7a1fa34232d6',
  stillprotokoll: 'ccd7505d-eee8-4330-bbf0-1a7a087ce143',
  babyschlaf: '0085163d-7c11-4e2e-9443-bc59211d8b47',
};
const storeBase = 'https://apps.apple.com/de/app/lotti-baby/id6745569710';
const hub = {
  slug: 'funktionen',
  name: 'Funktionen',
  title: 'Funktionen der Baby-App: Wehen-Timer, Stillprotokoll & Schlaf | Lotti Baby',
  description: 'Alle Funktionen von Lotti Baby im Überblick: Wehen-Timer für die Schwangerschaft, Stillprotokoll für Mahlzeiten und Schlaf-Tracker für euer Baby.',
};
const pageUrl = slug => `https://lottibaby.de/${slug}/`;
const breadcrumbData = trail => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [{ name: 'Startseite', url: 'https://lottibaby.de/' }, ...trail].map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, item: item.url })),
});

const head = ({ title, description, url, image, imageAlt, structured }) => `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escape(title)}</title>
  <meta name="description" content="${escape(description)}">
  <meta name="apple-itunes-app" content="app-id=6745569710">
  <meta name="theme-color" content="#faf8f5">
  <link rel="canonical" href="${url}">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="de_DE">
  <meta property="og:title" content="${escape(title)}">
  <meta property="og:description" content="${escape(description)}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="https://lottibaby.de/assets/seo/${image}">
  <meta property="og:image:alt" content="${escape(imageAlt)}">
  <link rel="icon" type="image/png" href="/icon.PNG">
  <link rel="apple-touch-icon" href="/icon.PNG">
  <link rel="stylesheet" href="/assets/fonts.css?v=20260707">
  <link rel="stylesheet" href="../assets/seo/features.css?v=20261022-2">
  ${structured.map(jsonLd).join('\n  ')}
</head>
<body>
  <a class="skip" href="#inhalt">Zum Inhalt</a>
  <div class="page">`;

const navbar = ({ store, current }) => `
    <nav class="navbar" aria-label="Hauptnavigation">
      <button class="navbar-toggle" type="button" aria-label="Menü öffnen" aria-expanded="false" aria-controls="nav-links" onclick="var o=document.getElementById('nav-links').classList.toggle('is-open');this.setAttribute('aria-expanded',o)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg></button>
      <a class="navbar-brand" href="/"><img src="/icon-transparent.png" alt="Lotti Baby" width="52" height="52"><span aria-hidden="true">Lotti Baby</span></a>
      <ul class="navbar-links" id="nav-links">
        <li><a href="/app">App</a></li>
        <li><a href="/funktionen/"${current ? ' class="is-current" aria-current="page"' : ''}>Funktionen</a></li>
        <li><a href="/prints">Shop</a></li>
        <li><a href="/ueber-uns">Über uns</a></li>
        <li><a href="/social">Social Media</a></li>
        <li><a href="/ugc">UGC</a></li>
        <li><a class="navbar-cta" href="${store}">App laden</a></li>
      </ul>
    </nav>`;

const breadcrumbs = trail => `
      <nav class="breadcrumbs" aria-label="Brotkrumen"><ol><li><a href="/">Startseite</a></li>${trail.map((item, index) => index === trail.length - 1 ? `<li><span aria-current="page">${escape(item.name)}</span></li>` : `<li><a href="${item.url}">${escape(item.name)}</a></li>`).join('')}</ol></nav>`;

const footer = `
    <footer class="site-footer">
      <div class="site-footer__grid">
        <div class="site-footer__about"><a class="site-footer__brand" href="/"><img src="/icon.PNG" alt="" width="50" height="50"><span>Lotti Baby</span></a><p class="site-footer__claim">Liebevolle App, Prints und kleine Begleiter für Schwangerschaft, Babyalltag und Familie.</p></div>
        <div class="site-footer__col"><p>Funktionen</p><ul><li><a href="/funktionen/">Alle Funktionen</a></li>${pages.map(page => `<li><a href="/${page.slug}/">${escape(page.menuName)}</a></li>`).join('')}</ul></div>
        <div class="site-footer__col"><p>Service</p><ul><li><a href="/support">Kontakt</a></li><li><a href="/prints">Shop</a></li><li><a href="/zahlung-versand">Zahlung &amp; Versand</a></li><li><a href="/widerruf">Widerruf</a></li></ul></div>
        <div class="site-footer__col"><p>Informationen</p><ul><li><a href="/app">Lotti Baby App</a></li><li><a href="/ueber-uns">Über uns</a></li><li><a href="/social">Social Media</a></li><li><a href="/ugc">UGC</a></li></ul></div>
        <div class="site-footer__col"><p>Rechtliches</p><ul><li><a href="/agb">AGB</a></li><li><a href="/datenschutz">Datenschutzerklärung</a></li><li><a href="/impressum">Impressum</a></li></ul></div>
      </div>
      <div class="site-footer__bottom"><span>© 2026 Lotti Baby</span></div>
    </footer>
  </div>
</body>
</html>
`;

const writePage = (slug, html) => {
  fs.mkdirSync(path.join(out, slug), { recursive: true });
  fs.writeFileSync(path.join(out, slug, 'index.html'), html);
  // Hostinger's root may use default.php. Override only within each new route.
  fs.writeFileSync(path.join(out, slug, '.htaccess'), 'DirectoryIndex index.html\n');
};

fs.mkdirSync(path.join(out, 'assets/seo'), { recursive: true });
fs.copyFileSync(path.join(source, 'features.css'), path.join(out, 'assets/seo/features.css'));
const imageSize = {};
for (const page of pages) {
  fs.copyFileSync(path.join(root, 'marketing/app-store-neugestaltung-2026-10-14/serie/export/de-DE/APP_IPHONE_67', page.image), path.join(out, 'assets/seo', page.image));
  const png = fs.readFileSync(path.join(out, 'assets/seo', page.image));
  imageSize[page.slug] = `width="${png.readUInt32BE(16)}" height="${png.readUInt32BE(20)}"`;
}

for (const page of pages) {
  const store = `${storeBase}?ppid=${productPages[page.slug]}`;
  const url = pageUrl(page.slug);
  const trail = [{ name: hub.name, url: pageUrl(hub.slug) }, { name: page.menuName, url }];
  const structured = [
    { '@context': 'https://schema.org', '@type': 'WebPage', name: page.title, description: page.description, url, inLanguage: 'de', isPartOf: { '@type': 'WebSite', name: 'Lotti Baby', url: 'https://lottibaby.de/' } },
    breadcrumbData(trail),
  ];
  writePage(page.slug, `${head({ ...page, url, structured })}${navbar({ store })}
    <main id="inhalt">${breadcrumbs(trail)}
      <section class="hero">
        <div class="hero-copy"><span class="eyebrow">${escape(page.eyebrow)}</span><h1>${headline(page.heading)}</h1><p class="intro">${escape(page.intro)}</p><div class="hero-actions"><a class="btn btn-rose" href="${store}">Im App Store laden <span class="chev" aria-hidden="true">›</span></a><a class="btn btn-secondary" href="/app">Mehr zur App <span class="chev" aria-hidden="true">›</span></a></div><p class="terms">Für iPhone und iPad. Anmeldung erforderlich. Der Funktionsumfang hängt vom gewählten Abonnement ab; Preise und Laufzeiten seht ihr vor dem Kauf in der App.</p></div>
        <figure class="hero-phone"><img src="../assets/seo/${page.image}" ${imageSize[page.slug]} alt="${escape(page.imageAlt)}" fetchpriority="high"></figure>
      </section>
      <section class="section" aria-labelledby="schritte"><div class="section-header"><span class="eyebrow">Im Alltag</span><h2 id="schritte">${escape(page.stepsTitle)}</h2></div><ol class="steps">${page.steps.map((step, index) => `<li class="card"><span class="step-number" aria-hidden="true">${index + 1}</span><h3>${escape(step.title)}</h3><p>${escape(step.text)}</p></li>`).join('')}</ol></section>
      <section class="section details" aria-labelledby="mehr"><h2 id="mehr">${escape(page.detailsTitle)}</h2><p>${escape(page.details)}</p><aside>${escape(page.note)}</aside></section>
      <nav class="section related" aria-labelledby="weitere"><div class="section-header"><span class="eyebrow">Noch mehr Lotti Baby</span><h2 id="weitere">Weitere Funktionen</h2></div><div class="related-grid">${pages.filter(other => other.slug !== page.slug).map(other => `<a class="card related-card" href="../${other.slug}/"><span class="related-card__label">${escape(other.eyebrow)}</span><span class="related-card__title">${escape(other.heading)}</span><span class="related-card__more">Entdecken <span class="chev" aria-hidden="true">›</span></span></a>`).join('')}</div><p class="related-all"><a class="btn btn-secondary" href="/funktionen/">Alle Funktionen ansehen <span class="chev" aria-hidden="true">›</span></a></p></nav>
    </main>${footer}`);
}

// Übersichtsseite: Ziel des Menüpunkts „Funktionen“ und Sammelpunkt der internen Links.
{
  const url = pageUrl(hub.slug);
  const trail = [{ name: hub.name, url }];
  const structured = [
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: hub.title, description: hub.description, url, inLanguage: 'de', isPartOf: { '@type': 'WebSite', name: 'Lotti Baby', url: 'https://lottibaby.de/' }, hasPart: pages.map(page => ({ '@type': 'WebPage', name: page.menuName, url: pageUrl(page.slug) })) },
    breadcrumbData(trail),
  ];
  writePage(hub.slug, `${head({ ...hub, url, image: pages[0].image, imageAlt: pages[0].imageAlt, structured })}${navbar({ store: storeBase, current: true })}
    <main id="inhalt">${breadcrumbs(trail)}
      <section class="hub-hero"><span class="eyebrow">Funktionen</span><h1>${headline('Alles für euren Familienalltag. Von der Schwangerschaft an.')}</h1><p class="intro">Lotti Baby begleitet euch vom ersten Wehen-Timer bis zum Babyschlaf. Hier findet ihr die wichtigsten Bereiche der App im Detail.</p></section>
      <section class="hub-grid" aria-label="Funktionen im Überblick">${pages.map(page => `<a class="card hub-card" href="../${page.slug}/"><span class="hub-card__media"><img src="../assets/seo/${page.image}" ${imageSize[page.slug]} alt="" loading="lazy"></span><span class="hub-card__body"><span class="related-card__label">${escape(page.eyebrow)}</span><span class="hub-card__title">${escape(page.menuName)}</span><span class="hub-card__text">${escape(page.description)}</span><span class="related-card__more">Mehr erfahren <span class="chev" aria-hidden="true">›</span></span></span></a>`).join('')}</section>
      <section class="section details hub-cta" aria-labelledby="app-laden"><h2 id="app-laden">Alles in einer App</h2><p>Lotti Baby gibt es für iPhone und iPad. Der Funktionsumfang hängt vom gewählten Abonnement ab; Preise und Laufzeiten seht ihr vor dem Kauf in der App.</p><div class="hero-actions"><a class="btn btn-rose" href="${storeBase}">Im App Store laden <span class="chev" aria-hidden="true">›</span></a><a class="btn btn-secondary" href="/app">Mehr zur App <span class="chev" aria-hidden="true">›</span></a></div></section>
    </main>${footer}`);
}

const sitemapSlugs = [hub.slug, ...pages.map(page => page.slug)];
fs.writeFileSync(path.join(out, 'seo-sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapSlugs.map(slug => `  <url><loc>${pageUrl(slug)}</loc></url>`).join('\n')}\n</urlset>\n`);
console.log(`Generated ${pages.length} feature pages and /${hub.slug}/ in ${path.relative(root, out) || '.'}`);
