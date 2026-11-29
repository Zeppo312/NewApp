# SEO-Paket für lottibaby.de · 17. Oktober 2026

Am 22. Oktober 2026 über den Hostinger-Dateimanager veröffentlicht.
`/stillprotokoll/`, `/babyschlaf/` und `/wehen-timer/` liefern HTTP 200,
ebenso das Stylesheet und die drei App-Bilder.

Die Download-Buttons enthalten die thematischen Produktseiten-IDs:

- Wehen-Timer / Schwangerschaft: `98163514-3af2-4af7-8837-7a1fa34232d6`
- Stillprotokoll: `ccd7505d-eee8-4330-bbf0-1a7a087ce143`
- Babyschlaf: `0085163d-7c11-4e2e-9443-bc59211d8b47`

Die öffentliche Freigabe der Apple-Produktseiten wurde dabei nicht bestätigt:
App Store Connect fordert eine erneute Anmeldung (`authResult=FAILED`).
Version 1.0.25 wurde nicht aktiviert und der T1-Test nicht gestartet.

Auf Startseite und `/app` wurden die Store-URLs einschließlich JSON-LD in den
Hostinger-Dateien `default.php` und `app.php` sprachabhängig korrigiert:
DE → `/de/`, EN → `/us/`, ES → `/es/`. Alle drei Sprachziele wurden live geprüft.
Die bestehende Sitemap enthält jetzt die drei neuen Seiten zusätzlich zu ihren
29 bisherigen URLs; keine bestehende URL wurde entfernt.

Originaldateien und veröffentlichte Änderungen liegen lokal unter
`output/website-live-20261022/backups/` und `output/website-live-20261022/upload/`.
Die PHP-Dateien wurden vor dem Upload mit `php -l` geprüft. Das Transport-ZIP
wurde nach dem Entpacken aus dem öffentlichen Website-Verzeichnis entfernt.
Noch am selben Tag wurde die Gestaltung an die Hauptseite angeglichen:
Playfair Display/Inter über `/assets/fonts.css`, Farb- und Schatten-Tokens,
schwebende Navbar, Rosé-Buttons, Eyebrow-Badges und Footer stammen aus
`app.php`/`default.php`. Warenkorb, Suche und Sprachumschalter fehlen bewusst,
weil sie PHP-Includes bzw. Shop-JavaScript brauchen. Desktop (1280 px) und
iPhone (390 px) wurden live per Screenshot geprüft, ohne horizontalen Überlauf.

Ein geprüftes Upload-ZIP der elf öffentlichen Dateien liegt zusätzlich unter
`output/aso-20261017/lottibaby-seo-upload.zip`. Es enthält ausschließlich die drei
neuen Seitenordner, deren Assets und die zusätzliche Sitemap. Hauptseiten-
Templates und bestehende Sitemap werden dadurch nicht ersetzt. Für die aktuelle
Veröffentlichung wurde das neu erzeugte Paket unter
`output/website-live-20261022/lottibaby-seo.zip` verwendet.

## Interne Verlinkung (22. Oktober 2026)

Damit die Seiten erreichbar sind und intern verlinkt werden, gibt es jetzt:

- **Übersichtsseite `/funktionen/`** (vom Generator erzeugt, `CollectionPage`-
  Strukturdaten) mit Karten zu allen drei Funktionsseiten.
- **Menüpunkt „Funktionen“** nach „App“ in den Navigationen von `default.php`,
  `app.php`, `social.php`, `prints.php`, `produkt.php` und `ueber-uns.php`.
  Nur für Deutsch (`lb_language() === 'de'`), weil die Seiten nur deutsch sind;
  Crawler ohne `Accept-Language` bekommen Deutsch.
- **Footer der Startseite** (Spalte Informationen): Alle Funktionen,
  Wehen-Timer, Stillprotokoll, Babyschlaf-Tracker (nur DE).
- **Abschnitt „Funktionen im Detail“ auf `/app`** mit drei verlinkten Karten
  (nur DE), plus „Funktionen“ in den Textlinks unten auf `/app` und `/ueber-uns`.
- Auf den Funktionsseiten: Brotkrumen (inkl. `BreadcrumbList`), Menüpunkt,
  Footer-Spalte „Funktionen“ und Button „Alle Funktionen ansehen“.
- Sitemap: `/funktionen/` ergänzt (jetzt 33 URLs).

Originale aller Live-PHP-Dateien vor der Änderung:
`output/website-live-20261022/backups-nav/`, hochgeladene Fassung:
`output/website-live-20261022/nav-upload/`. Alle PHP-Dateien mit `php -l`
geprüft; alle betroffenen Routen liefern live HTTP 200.

## Deploy per GitHub (ab 22. Oktober 2026)

Die Website liegt jetzt im privaten Repo `Zeppo312/lottibaby-website`
(lokal `~/Developer/lottibaby-website`). Ein Push auf `main` deployt per
GitHub Actions + rsync/SSH. Die SEO-Seiten direkt dorthin erzeugen:
`SEO_OUT=../lottibaby-website node scripts/build-seo-pages.mjs`, dann dort
committen und pushen. Einrichtung (SSH, Secrets) steht in dessen README.

## Erzeugen und prüfen

`node scripts/build-seo-pages.mjs` erzeugt unter `public/` drei eigenständige,
responsive Seiten: `/wehen-timer/`, `/stillprotokoll/` und `/babyschlaf/`,
dazu die Übersicht `/funktionen/`.
Texte: `features.json`. Gestaltung: `features.css` (Tokens und Komponenten aus `app.php` der Hauptseite). Die drei echten App-Bilder
stammen aus der vorhandenen deutschen Store-Serie vom 14. Oktober.

Jede Seite hat einen eigenen Titel, eine Meta-Beschreibung, Canonical-Link,
Open-Graph-Metadaten, WebPage-Strukturdaten, einen Smart App Banner, deutsche
Store-Links und Links auf die beiden anderen Funktionsseiten. Es werden keine
externen Fonts oder Tracking-Skripte geladen. Preise und Testphasen werden nicht
pauschal versprochen; die Abo-Abhängigkeit ist sichtbar.

Lokale Vorschau: `python3 -m http.server 8767 --directory website/seo/public`,
dann `http://localhost:8767/stillprotokoll/` öffnen.

## Einbau auf Hostinger

1. Die drei Seitenordner und `assets/seo/` aus `public/` in das bestehende
   `public_html/` übernehmen. Die `.htaccess` liegt jeweils nur im neuen
   Seitenordner und setzt dort `DirectoryIndex index.html`. Keine Root-
   `.htaccess`, PHP-Dateien oder vorhandenen Assets ersetzen.
2. `homepage-integration.html` als Vorlage für die vorhandenen deutschen
   PHP-Templates nutzen. Das Fragment selbst nicht als Startseite hochladen.
   Vorhandene Meta-Tags ersetzen, statt doppelte Tags hinzuzufügen. Banner
   zusätzlich im gemeinsamen Head der App-Seite einbauen. EN/ES-Lokalisierungen
   und Shop-Links erhalten.
3. In gemeinsamen deutschen Headern, Footern, Download-Buttons und JSON-LD-
   `installUrl` die `/us/`-Store-URL durch `/de/` ersetzen. Die Links-Seite im
   Repo nutzte bereits `/de/`; ihr Generator enthält jetzt zusätzlich den Banner.
4. Die drei neuen `<url>`-Einträge aus `public/seo-sitemap.xml` in die bestehende
   `sitemap.xml` aufnehmen. Die vorhandene Sitemap enthält auch Shop-Inhalte:
   **nicht durch diese Teilliste ersetzen**. Alternativ die zusätzliche Sitemap
   separat einreichen.
5. Live alle drei Seiten auf HTTP 200, Bilder, mobile Darstellung und Store-Ziel
   prüfen; deutsche Startseite auf genau einen Titel/H1 und Banner prüfen.

Die öffentliche Startseite wurde am 17. Oktober gelesen. Sie enthält bereits
Schwangerschafts-/Baby-Tracker-Begriffe in Keywords und Open Graph. Die
Verbesserung betrifft vor allem sichtbaren H1, Browser-Titel und gezielte Seiten;
die pauschale Aussage „keine Suchbegriffe“ aus der Ausgangsanalyse war zu weitgehend.
