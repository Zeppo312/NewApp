# Kampagnenlinks & Apple-Search-Ads-Plan · Oktober 2026

Lotti Baby · App-ID `6745569710` · Stand 22.10.2026 · Grundlage: [`../SEITENPLAN-APP-STORE.md`](../SEITENPLAN-APP-STORE.md)

Jede Anzeige und jeder Link führt per `ppid` auf die thematisch passende Produktseite und ist per
`ct` in App Store Connect (App Analytics → Quellen → Kampagnen) messbar.

| Datei | Zweck |
| --- | --- |
| `links.json` | Quelle: Seiten mit ppid, Kanäle, jede einzelne Link-Zeile mit `ct` und Rolle |
| `erzeuge-links.cjs` | baut daraus die fertigen Links und QR-Codes (SVG + PNG), lokal mit dem Paket `qrcode` (1.5.4, liegt als Abhängigkeit von `react-native-qrcode-svg` in `node_modules`, steht nicht direkt in `package.json`) |
| `out/` | Ergebnis (wird bei jedem Lauf neu erzeugt): `links.csv`, `links.resolved.json`, `qr/`, `qr-entwurf/` |

```bash
node marketing/kampagnen-links-2026-10/erzeuge-links.cjs
```

Mit Provider-Token (sobald bekannt; alternativ `providerToken.pt` in `links.json` eintragen oder `LOTTI_PT` setzen):

```bash
node marketing/kampagnen-links-2026-10/erzeuge-links.cjs --pt <Provider-Token>
```

Das Skript prüft `ct` (nur `a-z0-9-`, höchstens 40 Zeichen, eindeutig), schreibt die Tabelle unten neu
und legt QR-Codes mit Platzhaltern nur in `out/qr-entwurf/` mit Präfix `ENTWURF-` ab. **Diese nie drucken
oder verschicken.**

## 1. Offene Punkte vor dem ersten Einsatz

| Punkt | Stand | Folge |
| --- | --- | --- |
| **Provider-Token `pt`** | in keiner Repo-Datei vorhanden → Platzhalter `PT_FEHLT` | Ohne `pt` ordnet App Analytics den `ct` keiner Kampagne zu. In App Store Connect über App Analytics → Kampagnenlink erstellen ablesen, eintragen, Skript erneut laufen lassen. |
| **ppid Stillen** | Seite lokal fertig, nicht hochgeladen → `PPID_STILLEN_FEHLT` | Nach Upload die ID in `links.json` → `pages[stillen].ppid` eintragen. |
| **ppid Schlaf** | Seite lokal fertig, nicht hochgeladen → `PPID_SCHLAF_FEHLT` | wie Stillen |
| **Gemeinsam, Kräftig, Emotion** | ppid vorhanden, Seiten `WAITING_FOR_REVIEW` (Einreichung `7f4e2e1e-…`) | Links erst nach Apple-Freigabe ausspielen. Vorher ist die Seite nicht öffentlich und der Link zeigt nicht die gewünschte Seite. |
| **Schwangerschaft** | ppid `98163514-…` laut `app-store-optimierung-2026-10-17/produktseite-schwangerschaft.de-DE.json`; Seite live, Aktualisierung mit 1.0.25 eingereicht | einsatzbereit, sobald `pt` gesetzt ist |
| **SEO-Seiten** | `website/seo/public/*/index.html` verlinken noch ohne ppid auf `apps.apple.com/de/app/lotti-baby/id6745569710` | Buttons auf `web-stillen-de`, `web-schlaf-de`, `web-schwangerschaft-de` umstellen (Seitenplan, Schritt 4). `homepage-integration.html` enthält zusätzlich einen `/us/`-Link. |
| **In-App-Partner-Einladung** | Teilen-Text enthält bisher keinen Store-Link mit ppid | Link `app-gemeinsam-de` in `app/invite.tsx` bzw. `app/(tabs)/account-linking.tsx` einsetzen (eigene Aufgabe, App-Release nötig). Für EN/ES-Nutzer später `us`/`es`-Varianten ergänzen. |
| **Seite „Lotti Baby Version 1“** | nicht im Plan | Kein Link in dieser Matrix zeigt darauf. |

Quellen der ppids: Gemeinsam, Kräftig, Emotion aus `../app-store-ab-varianten-2026-10-22/apple-product-pages-status.json`
(Feld `pages[].id`, identisch mit den Store-Links in `VEROEFFENTLICHUNG.md`). Die IDs in den App-Store-Connect-Links
(`a4e0bce6-…` usw.) sind Versions-IDs und gehören **nicht** in `ppid`.

## 2. Link-Aufbau

```
https://apps.apple.com/{land}/app/id6745569710?ppid={Seite}&pt={Provider-Token}&ct={kanal}-{seite}[-{spot}]-{land}&mt=8
```

- **Land:** `de` für alle deutschen Kanäle (nie `/us/`). `us`/`es` nur für Anzeigen mit EN/ES-Spot
  (`alles-in-einer-app`, `schwangerschaft`). `at`/`ch` sind in `links.json` vorbereitet, aber inaktiv.
- **Standardseite:** kein `ppid`.
- **`ct`-Kürzel:** Kanäle `meta`, `tiktok`, `pin`, `web`, `app`, `print`, `infl`, `heb`; Spot nur bei Anzeigen
  und nur, wenn er vom Seitennamen abweicht (`nachts`, `alles`). Beispiel: `meta-stillen-nachts-de`.
- **Einzelne Partner** (Influencer, Hebammenpraxis): eigene Zeile in `links.json` mit eigenem `ct` anlegen,
  z. B. `infl-emotion-<kuerzel>-de`. Keine Klarnamen in `ct`, nur Kürzel.

### Rollen

| Rolle | Bedeutung |
| --- | --- |
| primär | so im Seitenplan vorgesehen, ausspielen |
| vortest | Seitenplan-Vortest: Spot `alles-in-einer-app` abwechselnd auf Kräftig, Emotion und Gemeinsam |
| ergänzend | thematisch passend, steht aber nicht im Seitenplan. Vor Nutzung entscheiden. |
| nicht-vorgesehen | nur der Vollständigkeit halber erzeugt. Nicht ausspielen, sonst verwässert die Messung pro Seite. |

### Übersicht DE (Rolle je Kanal × Seite)

| Kanal | Standard | Gemeinsam | Schwangerschaft | Stillen | Schlaf | Kräftig | Emotion |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Meta | – | primär + vortest | primär | primär (`nachts`) | primär | primär (`alles`) | vortest |
| TikTok | – | primär + vortest | primär | primär (`nachts`) | primär | primär (`alles`) | vortest |
| Pinterest | – | ergänzend | ergänzend | ergänzend | ergänzend | ergänzend | ergänzend |
| Website-SEO | primär (Start, `/app`) | primär (Partner-Landingpage) | primär (`/wehen-timer/`) | primär (`/stillprotokoll/`) | primär (`/babyschlaf/`) | – | primär (`/ueber-uns`) |
| In-App-Partner-Einladung | – | primär | – | – | – | – | – |
| Prints-Shop-QR | – | – | – | – | – | – | primär |
| Influencer | – | ergänzend | ergänzend | ergänzend | ergänzend | – | primär |
| Hebammen | – | – | ergänzend | ergänzend | – | – | primär |

### Alle Links

<!-- LINKS:START -->

_Automatisch erzeugt von `erzeuge-links.cjs`. pt: **fehlt (Platzhalter `PT_FEHLT`)**._

#### Meta (Instagram/Facebook)

| Seite | Land | Rolle | ct | Store-Link |
| --- | --- | --- | --- | --- |
| Standard | de | nicht-vorgesehen | `meta-standard-de` | `https://apps.apple.com/de/app/id6745569710?pt=PT_FEHLT&ct=meta-standard-de&mt=8` ⚠ fehlt: pt |
| Gemeinsam (T1-Seite) | de | primär | `meta-gemeinsam-de` | `https://apps.apple.com/de/app/id6745569710?ppid=2cc489c9-282c-4ed0-a233-c38e108340e5&pt=PT_FEHLT&ct=meta-gemeinsam-de&mt=8` ⚠ fehlt: pt |
| Schwangerschaft („Schwangere“) | de | primär | `meta-schwangerschaft-de` | `https://apps.apple.com/de/app/id6745569710?ppid=98163514-3af2-4af7-8837-7a1fa34232d6&pt=PT_FEHLT&ct=meta-schwangerschaft-de&mt=8` ⚠ fehlt: pt |
| Stillen | de | primär | `meta-stillen-nachts-de` | `https://apps.apple.com/de/app/id6745569710?ppid=PPID_STILLEN_FEHLT&pt=PT_FEHLT&ct=meta-stillen-nachts-de&mt=8` ⚠ fehlt: ppid, pt |
| Schlaf | de | primär | `meta-schlaf-de` | `https://apps.apple.com/de/app/id6745569710?ppid=PPID_SCHLAF_FEHLT&pt=PT_FEHLT&ct=meta-schlaf-de&mt=8` ⚠ fehlt: ppid, pt |
| Kräftig (T4-Seite) | de | primär | `meta-kraeftig-alles-de` | `https://apps.apple.com/de/app/id6745569710?ppid=1346058a-9012-413e-b77d-df32c2964ca1&pt=PT_FEHLT&ct=meta-kraeftig-alles-de&mt=8` ⚠ fehlt: pt |
| Emotion (T6-Seite) | de | vortest | `meta-emotion-alles-de` | `https://apps.apple.com/de/app/id6745569710?ppid=4dc6a094-913a-40ee-8050-cfa766453889&pt=PT_FEHLT&ct=meta-emotion-alles-de&mt=8` ⚠ fehlt: pt |
| Gemeinsam (T1-Seite) | de | vortest | `meta-gemeinsam-alles-de` | `https://apps.apple.com/de/app/id6745569710?ppid=2cc489c9-282c-4ed0-a233-c38e108340e5&pt=PT_FEHLT&ct=meta-gemeinsam-alles-de&mt=8` ⚠ fehlt: pt |
| Schwangerschaft („Schwangere“) | us | primär | `meta-schwangerschaft-us` | `https://apps.apple.com/us/app/id6745569710?ppid=98163514-3af2-4af7-8837-7a1fa34232d6&pt=PT_FEHLT&ct=meta-schwangerschaft-us&mt=8` ⚠ fehlt: pt |
| Kräftig (T4-Seite) | us | primär | `meta-kraeftig-alles-us` | `https://apps.apple.com/us/app/id6745569710?ppid=1346058a-9012-413e-b77d-df32c2964ca1&pt=PT_FEHLT&ct=meta-kraeftig-alles-us&mt=8` ⚠ fehlt: pt |
| Schwangerschaft („Schwangere“) | es | primär | `meta-schwangerschaft-es` | `https://apps.apple.com/es/app/id6745569710?ppid=98163514-3af2-4af7-8837-7a1fa34232d6&pt=PT_FEHLT&ct=meta-schwangerschaft-es&mt=8` ⚠ fehlt: pt |
| Kräftig (T4-Seite) | es | primär | `meta-kraeftig-alles-es` | `https://apps.apple.com/es/app/id6745569710?ppid=1346058a-9012-413e-b77d-df32c2964ca1&pt=PT_FEHLT&ct=meta-kraeftig-alles-es&mt=8` ⚠ fehlt: pt |

#### TikTok

| Seite | Land | Rolle | ct | Store-Link |
| --- | --- | --- | --- | --- |
| Standard | de | nicht-vorgesehen | `tiktok-standard-de` | `https://apps.apple.com/de/app/id6745569710?pt=PT_FEHLT&ct=tiktok-standard-de&mt=8` ⚠ fehlt: pt |
| Gemeinsam (T1-Seite) | de | primär | `tiktok-gemeinsam-de` | `https://apps.apple.com/de/app/id6745569710?ppid=2cc489c9-282c-4ed0-a233-c38e108340e5&pt=PT_FEHLT&ct=tiktok-gemeinsam-de&mt=8` ⚠ fehlt: pt |
| Schwangerschaft („Schwangere“) | de | primär | `tiktok-schwangerschaft-de` | `https://apps.apple.com/de/app/id6745569710?ppid=98163514-3af2-4af7-8837-7a1fa34232d6&pt=PT_FEHLT&ct=tiktok-schwangerschaft-de&mt=8` ⚠ fehlt: pt |
| Stillen | de | primär | `tiktok-stillen-nachts-de` | `https://apps.apple.com/de/app/id6745569710?ppid=PPID_STILLEN_FEHLT&pt=PT_FEHLT&ct=tiktok-stillen-nachts-de&mt=8` ⚠ fehlt: ppid, pt |
| Schlaf | de | primär | `tiktok-schlaf-de` | `https://apps.apple.com/de/app/id6745569710?ppid=PPID_SCHLAF_FEHLT&pt=PT_FEHLT&ct=tiktok-schlaf-de&mt=8` ⚠ fehlt: ppid, pt |
| Kräftig (T4-Seite) | de | primär | `tiktok-kraeftig-alles-de` | `https://apps.apple.com/de/app/id6745569710?ppid=1346058a-9012-413e-b77d-df32c2964ca1&pt=PT_FEHLT&ct=tiktok-kraeftig-alles-de&mt=8` ⚠ fehlt: pt |
| Emotion (T6-Seite) | de | vortest | `tiktok-emotion-alles-de` | `https://apps.apple.com/de/app/id6745569710?ppid=4dc6a094-913a-40ee-8050-cfa766453889&pt=PT_FEHLT&ct=tiktok-emotion-alles-de&mt=8` ⚠ fehlt: pt |
| Gemeinsam (T1-Seite) | de | vortest | `tiktok-gemeinsam-alles-de` | `https://apps.apple.com/de/app/id6745569710?ppid=2cc489c9-282c-4ed0-a233-c38e108340e5&pt=PT_FEHLT&ct=tiktok-gemeinsam-alles-de&mt=8` ⚠ fehlt: pt |
| Schwangerschaft („Schwangere“) | us | primär | `tiktok-schwangerschaft-us` | `https://apps.apple.com/us/app/id6745569710?ppid=98163514-3af2-4af7-8837-7a1fa34232d6&pt=PT_FEHLT&ct=tiktok-schwangerschaft-us&mt=8` ⚠ fehlt: pt |
| Kräftig (T4-Seite) | us | primär | `tiktok-kraeftig-alles-us` | `https://apps.apple.com/us/app/id6745569710?ppid=1346058a-9012-413e-b77d-df32c2964ca1&pt=PT_FEHLT&ct=tiktok-kraeftig-alles-us&mt=8` ⚠ fehlt: pt |
| Schwangerschaft („Schwangere“) | es | primär | `tiktok-schwangerschaft-es` | `https://apps.apple.com/es/app/id6745569710?ppid=98163514-3af2-4af7-8837-7a1fa34232d6&pt=PT_FEHLT&ct=tiktok-schwangerschaft-es&mt=8` ⚠ fehlt: pt |
| Kräftig (T4-Seite) | es | primär | `tiktok-kraeftig-alles-es` | `https://apps.apple.com/es/app/id6745569710?ppid=1346058a-9012-413e-b77d-df32c2964ca1&pt=PT_FEHLT&ct=tiktok-kraeftig-alles-es&mt=8` ⚠ fehlt: pt |

#### Pinterest

| Seite | Land | Rolle | ct | Store-Link |
| --- | --- | --- | --- | --- |
| Standard | de | nicht-vorgesehen | `pin-standard-de` | `https://apps.apple.com/de/app/id6745569710?pt=PT_FEHLT&ct=pin-standard-de&mt=8` ⚠ fehlt: pt |
| Gemeinsam (T1-Seite) | de | ergänzend | `pin-gemeinsam-de` | `https://apps.apple.com/de/app/id6745569710?ppid=2cc489c9-282c-4ed0-a233-c38e108340e5&pt=PT_FEHLT&ct=pin-gemeinsam-de&mt=8` ⚠ fehlt: pt |
| Schwangerschaft („Schwangere“) | de | ergänzend | `pin-schwangerschaft-de` | `https://apps.apple.com/de/app/id6745569710?ppid=98163514-3af2-4af7-8837-7a1fa34232d6&pt=PT_FEHLT&ct=pin-schwangerschaft-de&mt=8` ⚠ fehlt: pt |
| Stillen | de | ergänzend | `pin-stillen-nachts-de` | `https://apps.apple.com/de/app/id6745569710?ppid=PPID_STILLEN_FEHLT&pt=PT_FEHLT&ct=pin-stillen-nachts-de&mt=8` ⚠ fehlt: ppid, pt |
| Schlaf | de | ergänzend | `pin-schlaf-de` | `https://apps.apple.com/de/app/id6745569710?ppid=PPID_SCHLAF_FEHLT&pt=PT_FEHLT&ct=pin-schlaf-de&mt=8` ⚠ fehlt: ppid, pt |
| Kräftig (T4-Seite) | de | ergänzend | `pin-kraeftig-alles-de` | `https://apps.apple.com/de/app/id6745569710?ppid=1346058a-9012-413e-b77d-df32c2964ca1&pt=PT_FEHLT&ct=pin-kraeftig-alles-de&mt=8` ⚠ fehlt: pt |
| Emotion (T6-Seite) | de | ergänzend | `pin-emotion-de` | `https://apps.apple.com/de/app/id6745569710?ppid=4dc6a094-913a-40ee-8050-cfa766453889&pt=PT_FEHLT&ct=pin-emotion-de&mt=8` ⚠ fehlt: pt |
| Schwangerschaft („Schwangere“) | us | ergänzend | `pin-schwangerschaft-us` | `https://apps.apple.com/us/app/id6745569710?ppid=98163514-3af2-4af7-8837-7a1fa34232d6&pt=PT_FEHLT&ct=pin-schwangerschaft-us&mt=8` ⚠ fehlt: pt |
| Kräftig (T4-Seite) | us | ergänzend | `pin-kraeftig-alles-us` | `https://apps.apple.com/us/app/id6745569710?ppid=1346058a-9012-413e-b77d-df32c2964ca1&pt=PT_FEHLT&ct=pin-kraeftig-alles-us&mt=8` ⚠ fehlt: pt |
| Schwangerschaft („Schwangere“) | es | ergänzend | `pin-schwangerschaft-es` | `https://apps.apple.com/es/app/id6745569710?ppid=98163514-3af2-4af7-8837-7a1fa34232d6&pt=PT_FEHLT&ct=pin-schwangerschaft-es&mt=8` ⚠ fehlt: pt |
| Kräftig (T4-Seite) | es | ergänzend | `pin-kraeftig-alles-es` | `https://apps.apple.com/es/app/id6745569710?ppid=1346058a-9012-413e-b77d-df32c2964ca1&pt=PT_FEHLT&ct=pin-kraeftig-alles-es&mt=8` ⚠ fehlt: pt |

#### Website-SEO-Seiten

| Seite | Land | Rolle | ct | Store-Link |
| --- | --- | --- | --- | --- |
| Standard | de | primär | `web-standard-de` | `https://apps.apple.com/de/app/id6745569710?pt=PT_FEHLT&ct=web-standard-de&mt=8` ⚠ fehlt: pt |
| Gemeinsam (T1-Seite) | de | primär | `web-gemeinsam-de` | `https://apps.apple.com/de/app/id6745569710?ppid=2cc489c9-282c-4ed0-a233-c38e108340e5&pt=PT_FEHLT&ct=web-gemeinsam-de&mt=8` ⚠ fehlt: pt |
| Schwangerschaft („Schwangere“) | de | primär | `web-schwangerschaft-de` | `https://apps.apple.com/de/app/id6745569710?ppid=98163514-3af2-4af7-8837-7a1fa34232d6&pt=PT_FEHLT&ct=web-schwangerschaft-de&mt=8` ⚠ fehlt: pt |
| Stillen | de | primär | `web-stillen-de` | `https://apps.apple.com/de/app/id6745569710?ppid=PPID_STILLEN_FEHLT&pt=PT_FEHLT&ct=web-stillen-de&mt=8` ⚠ fehlt: ppid, pt |
| Schlaf | de | primär | `web-schlaf-de` | `https://apps.apple.com/de/app/id6745569710?ppid=PPID_SCHLAF_FEHLT&pt=PT_FEHLT&ct=web-schlaf-de&mt=8` ⚠ fehlt: ppid, pt |
| Kräftig (T4-Seite) | de | nicht-vorgesehen | `web-kraeftig-de` | `https://apps.apple.com/de/app/id6745569710?ppid=1346058a-9012-413e-b77d-df32c2964ca1&pt=PT_FEHLT&ct=web-kraeftig-de&mt=8` ⚠ fehlt: pt |
| Emotion (T6-Seite) | de | primär | `web-emotion-de` | `https://apps.apple.com/de/app/id6745569710?ppid=4dc6a094-913a-40ee-8050-cfa766453889&pt=PT_FEHLT&ct=web-emotion-de&mt=8` ⚠ fehlt: pt |

#### In-App-Partner-Einladung

| Seite | Land | Rolle | ct | Store-Link |
| --- | --- | --- | --- | --- |
| Standard | de | nicht-vorgesehen | `app-standard-de` | `https://apps.apple.com/de/app/id6745569710?pt=PT_FEHLT&ct=app-standard-de&mt=8` ⚠ fehlt: pt |
| Gemeinsam (T1-Seite) | de | primär | `app-gemeinsam-de` | `https://apps.apple.com/de/app/id6745569710?ppid=2cc489c9-282c-4ed0-a233-c38e108340e5&pt=PT_FEHLT&ct=app-gemeinsam-de&mt=8` ⚠ fehlt: pt |
| Schwangerschaft („Schwangere“) | de | nicht-vorgesehen | `app-schwangerschaft-de` | `https://apps.apple.com/de/app/id6745569710?ppid=98163514-3af2-4af7-8837-7a1fa34232d6&pt=PT_FEHLT&ct=app-schwangerschaft-de&mt=8` ⚠ fehlt: pt |
| Stillen | de | nicht-vorgesehen | `app-stillen-de` | `https://apps.apple.com/de/app/id6745569710?ppid=PPID_STILLEN_FEHLT&pt=PT_FEHLT&ct=app-stillen-de&mt=8` ⚠ fehlt: ppid, pt |
| Schlaf | de | nicht-vorgesehen | `app-schlaf-de` | `https://apps.apple.com/de/app/id6745569710?ppid=PPID_SCHLAF_FEHLT&pt=PT_FEHLT&ct=app-schlaf-de&mt=8` ⚠ fehlt: ppid, pt |
| Kräftig (T4-Seite) | de | nicht-vorgesehen | `app-kraeftig-de` | `https://apps.apple.com/de/app/id6745569710?ppid=1346058a-9012-413e-b77d-df32c2964ca1&pt=PT_FEHLT&ct=app-kraeftig-de&mt=8` ⚠ fehlt: pt |
| Emotion (T6-Seite) | de | nicht-vorgesehen | `app-emotion-de` | `https://apps.apple.com/de/app/id6745569710?ppid=4dc6a094-913a-40ee-8050-cfa766453889&pt=PT_FEHLT&ct=app-emotion-de&mt=8` ⚠ fehlt: pt |

#### Prints-Shop-QR-Karte

| Seite | Land | Rolle | ct | Store-Link |
| --- | --- | --- | --- | --- |
| Standard | de | nicht-vorgesehen | `print-standard-de` | `https://apps.apple.com/de/app/id6745569710?pt=PT_FEHLT&ct=print-standard-de&mt=8` ⚠ fehlt: pt |
| Gemeinsam (T1-Seite) | de | nicht-vorgesehen | `print-gemeinsam-de` | `https://apps.apple.com/de/app/id6745569710?ppid=2cc489c9-282c-4ed0-a233-c38e108340e5&pt=PT_FEHLT&ct=print-gemeinsam-de&mt=8` ⚠ fehlt: pt |
| Schwangerschaft („Schwangere“) | de | nicht-vorgesehen | `print-schwangerschaft-de` | `https://apps.apple.com/de/app/id6745569710?ppid=98163514-3af2-4af7-8837-7a1fa34232d6&pt=PT_FEHLT&ct=print-schwangerschaft-de&mt=8` ⚠ fehlt: pt |
| Stillen | de | nicht-vorgesehen | `print-stillen-de` | `https://apps.apple.com/de/app/id6745569710?ppid=PPID_STILLEN_FEHLT&pt=PT_FEHLT&ct=print-stillen-de&mt=8` ⚠ fehlt: ppid, pt |
| Schlaf | de | nicht-vorgesehen | `print-schlaf-de` | `https://apps.apple.com/de/app/id6745569710?ppid=PPID_SCHLAF_FEHLT&pt=PT_FEHLT&ct=print-schlaf-de&mt=8` ⚠ fehlt: ppid, pt |
| Kräftig (T4-Seite) | de | nicht-vorgesehen | `print-kraeftig-de` | `https://apps.apple.com/de/app/id6745569710?ppid=1346058a-9012-413e-b77d-df32c2964ca1&pt=PT_FEHLT&ct=print-kraeftig-de&mt=8` ⚠ fehlt: pt |
| Emotion (T6-Seite) | de | primär | `print-emotion-de` | `https://apps.apple.com/de/app/id6745569710?ppid=4dc6a094-913a-40ee-8050-cfa766453889&pt=PT_FEHLT&ct=print-emotion-de&mt=8` ⚠ fehlt: pt |

#### Influencer

| Seite | Land | Rolle | ct | Store-Link |
| --- | --- | --- | --- | --- |
| Standard | de | nicht-vorgesehen | `infl-standard-de` | `https://apps.apple.com/de/app/id6745569710?pt=PT_FEHLT&ct=infl-standard-de&mt=8` ⚠ fehlt: pt |
| Gemeinsam (T1-Seite) | de | ergänzend | `infl-gemeinsam-de` | `https://apps.apple.com/de/app/id6745569710?ppid=2cc489c9-282c-4ed0-a233-c38e108340e5&pt=PT_FEHLT&ct=infl-gemeinsam-de&mt=8` ⚠ fehlt: pt |
| Schwangerschaft („Schwangere“) | de | ergänzend | `infl-schwangerschaft-de` | `https://apps.apple.com/de/app/id6745569710?ppid=98163514-3af2-4af7-8837-7a1fa34232d6&pt=PT_FEHLT&ct=infl-schwangerschaft-de&mt=8` ⚠ fehlt: pt |
| Stillen | de | ergänzend | `infl-stillen-de` | `https://apps.apple.com/de/app/id6745569710?ppid=PPID_STILLEN_FEHLT&pt=PT_FEHLT&ct=infl-stillen-de&mt=8` ⚠ fehlt: ppid, pt |
| Schlaf | de | ergänzend | `infl-schlaf-de` | `https://apps.apple.com/de/app/id6745569710?ppid=PPID_SCHLAF_FEHLT&pt=PT_FEHLT&ct=infl-schlaf-de&mt=8` ⚠ fehlt: ppid, pt |
| Kräftig (T4-Seite) | de | nicht-vorgesehen | `infl-kraeftig-de` | `https://apps.apple.com/de/app/id6745569710?ppid=1346058a-9012-413e-b77d-df32c2964ca1&pt=PT_FEHLT&ct=infl-kraeftig-de&mt=8` ⚠ fehlt: pt |
| Emotion (T6-Seite) | de | primär | `infl-emotion-de` | `https://apps.apple.com/de/app/id6745569710?ppid=4dc6a094-913a-40ee-8050-cfa766453889&pt=PT_FEHLT&ct=infl-emotion-de&mt=8` ⚠ fehlt: pt |

#### Hebammen

| Seite | Land | Rolle | ct | Store-Link |
| --- | --- | --- | --- | --- |
| Standard | de | nicht-vorgesehen | `heb-standard-de` | `https://apps.apple.com/de/app/id6745569710?pt=PT_FEHLT&ct=heb-standard-de&mt=8` ⚠ fehlt: pt |
| Gemeinsam (T1-Seite) | de | nicht-vorgesehen | `heb-gemeinsam-de` | `https://apps.apple.com/de/app/id6745569710?ppid=2cc489c9-282c-4ed0-a233-c38e108340e5&pt=PT_FEHLT&ct=heb-gemeinsam-de&mt=8` ⚠ fehlt: pt |
| Schwangerschaft („Schwangere“) | de | ergänzend | `heb-schwangerschaft-de` | `https://apps.apple.com/de/app/id6745569710?ppid=98163514-3af2-4af7-8837-7a1fa34232d6&pt=PT_FEHLT&ct=heb-schwangerschaft-de&mt=8` ⚠ fehlt: pt |
| Stillen | de | ergänzend | `heb-stillen-de` | `https://apps.apple.com/de/app/id6745569710?ppid=PPID_STILLEN_FEHLT&pt=PT_FEHLT&ct=heb-stillen-de&mt=8` ⚠ fehlt: ppid, pt |
| Schlaf | de | nicht-vorgesehen | `heb-schlaf-de` | `https://apps.apple.com/de/app/id6745569710?ppid=PPID_SCHLAF_FEHLT&pt=PT_FEHLT&ct=heb-schlaf-de&mt=8` ⚠ fehlt: ppid, pt |
| Kräftig (T4-Seite) | de | nicht-vorgesehen | `heb-kraeftig-de` | `https://apps.apple.com/de/app/id6745569710?ppid=1346058a-9012-413e-b77d-df32c2964ca1&pt=PT_FEHLT&ct=heb-kraeftig-de&mt=8` ⚠ fehlt: pt |
| Emotion (T6-Seite) | de | primär | `heb-emotion-de` | `https://apps.apple.com/de/app/id6745569710?ppid=4dc6a094-913a-40ee-8050-cfa766453889&pt=PT_FEHLT&ct=heb-emotion-de&mt=8` ⚠ fehlt: pt |

<!-- LINKS:END -->

## 3. Apple-Search-Ads-Plan (Apple Ads, Storefront DE)

> Alle Gebote und Budgets in diesem Abschnitt sind **Annahmen zum Prüfen**, keine gemessenen Werte.
> Es gibt im Repo keine Search-Ads-Daten zu Lotti Baby (laut `produktseite-schwangerschaft.de-DE.json`:
> „Nicht angelegt; kein Budget und keine Gebote festgelegt“). Vor dem Start jedes Gebot mit dem von
> Apple angezeigten Gebotsvorschlag abgleichen.

### 3.1 Voraussetzungen

1. Produktseiten müssen von Apple **freigegeben** sein, bevor sie als Anzeigenvariante wählbar sind.
   Bis Stillen/Schlaf hochgeladen und freigegeben sind, laufen deren Anzeigengruppen mit der Standardseite
   (in `../ab-tests/LOG.md` mit Datum vermerken) oder bleiben pausiert.
2. Search Ads zeigen Bilder und Video **der Seite**. Kräftig und Emotion haben laut Seitenplan noch kein
   Video – vor Start nachtragen (Seitenplan, Schritt 2).
3. **Attribution prüfen:** Im App-Code wurde keine AdServices-Anbindung gefunden. Ohne sie zeigt Apple Ads
   Installationen, aber nicht, welche Installation ein Abo abschließt. Optional über RevenueCat
   (AdServices-Token-Erfassung) nachrüsten – eigene Aufgabe, App-Release nötig.
4. Search-Ads-Start in `../ab-tests/LOG.md` als parallele Änderung eintragen (beeinflusst laufende PPO-Tests).

### 3.2 Kampagnenstruktur

| Kampagne | Zweck | Anzeigengruppen | Keyword-Typ | Search Match |
| --- | --- | --- | --- | --- |
| **LB-DE-Marke** | eigene Markensuchen schützen | Marke | nur Exakt | aus |
| **LB-DE-Kategorie** | Themen-Suchen auf passende Seite lenken | Stillen, Schlaf, Schwangerschaft, Babytracker, Gemeinsam | nur Exakt | aus |
| **LB-DE-Discovery** | neue Suchbegriffe finden | Weitgehend, Search Match | Weitgehend | Gruppe „Search Match“: an, ohne Keywords |
| LB-DE-Konkurrenz | **im 2-Wochen-Test nicht** | – | – | – |

**Warum keine Konkurrenz-Kampagne:** In `../app-store-optimierung-2026-09-07/ASO-RECHERCHE.md` steht als
Lehre, nicht mit fremden Stärken (z. B. Schlafprognosen bei Huckleberry) zu konkurrieren. Wer gezielt nach
einer anderen App sucht, landet auf einer Seite, die diese Erwartung nicht erfüllt. Erst prüfen, wenn die
Kategorie-Kampagne eine Zielkosten-pro-Installation erreicht und Budget übrig ist. Dann eigene Kampagne,
nur Exakt, kleinster Budgetanteil, Seite Kräftig.

Trennung der Kampagnen: Alle Exakt-Keywords aus Marke und Kategorie stehen in Discovery als **negative Exakt-Keywords**,
damit Discovery nicht mit den eigenen Gruppen konkurriert. Marken-Keywords zusätzlich negativ in Kategorie.

### 3.3 Anzeigengruppen, Keywords und Produktseite

Keywords sind Vorschläge nach Produktpassung, **nicht nach gemessenem Suchvolumen**. Apple zeigt beim Anlegen
Popularität an; Begriffe ohne Popularität dürfen raus.

| Anzeigengruppe | Produktseite (Anzeigenvariante) | Exakt (Kategorie bzw. Marke) | Weitgehend (Discovery) |
| --- | --- | --- | --- |
| **Marke** | Standard (keine Variante) | lotti baby, lottibaby, lotti baby app, lotti app | – (nur Exakt) |
| **Stillen** | Stillen (bis Freigabe: Standard) | stillen app, still app, stilltracker, still tracker, stillprotokoll, stillzeiten, stillen protokoll, fläschchen app, flaschen tracker baby, abpumpen app | stillen, fläschchen, stillprotokoll |
| **Schlaf** | Schlaf (bis Freigabe: Standard) | baby schlaf, babyschlaf, baby schlaf app, schlaftracker baby, schlafprotokoll baby, baby schlafenszeiten, wachfenster baby | baby schlaf, babyschlaf |
| **Schwangerschaft** | Schwangerschaft | wehen timer, wehentimer, wehen app, wehen zählen, schwangerschaft app, schwangerschafts app, ssw app, geburtsplan, kliniktasche checkliste | schwangerschaft, wehen, ssw |
| **Babytracker** | Kräftig | baby tracker, babytracker, baby app, baby tagebuch, babytagebuch, windel tracker, windeln app, neugeborenes app, baby protokoll, beikost app | baby tracker, baby tagebuch, neugeborenes |
| **Gemeinsam** | Gemeinsam | baby app für eltern, eltern app baby, baby app partner, familien app baby | eltern app |
| **Search Match** | Standard | – | keine Keywords, Search Match an |

Zuordnung laut Seitenplan, Regel 3: „stillen“ → Stillen, „wehen“ → Schwangerschaft, „baby schlaf“ → Schlaf,
Marke → Standard. Babytracker → Kräftig und Gemeinsam → Gemeinsam sind Ergänzungen, die den Seitenplan-Zielgruppen
folgen (Kräftig: kalter Traffic, Gemeinsam: Paare).

**Vortest Kräftig gegen Emotion (optional, ab Tag 8):** In der Gruppe Babytracker eine zweite Anzeigenvariante mit
der Seite Emotion anlegen. Apple verteilt die Impressionen zwischen den Varianten. Verglichen wird die
Konversionsrate (Installationen ÷ Taps) pro Variante.

**Negative Keywords** (Kampagnen-Ebene, Weitgehend, alle Kampagnen) – Annahmen nach Produktumfang, vor Start
mit der echten Funktionsliste abgleichen:

`spiel`, `spiele`, `game`, `babyphone`, `babynamen`, `vornamen`, `kinderwagen`, `kleidung`, `shop`, `gutschein`,
`gewinnspiel`, `wallpaper`, `hintergrundbild`, `kinderlieder`, `einschlafmusik`, `white noise`, `spieluhr`

Nicht negativ setzen: `kostenlos` (kann trotzdem konvertieren, zuerst beobachten), `zyklus`/`periode`
(die App hat einen Zyklus-Tracker), `tagebuch`/`erinnerungen` (in der App vorhanden).

### 3.4 Startgebote (Annahmen, CPT-Maximum in €)

| Kampagne / Gruppe | Startgebot (Annahme) | Begründung der Annahme |
| --- | --- | --- |
| Marke | 0,50 | eigene Marke, wenig Wettbewerb erwartet |
| Stillen, Schlaf, Babytracker | 1,20 | generische Begriffe, Wettbewerb erwartet |
| Schwangerschaft | 1,00 | |
| Gemeinsam | 0,80 | vermutlich geringe Popularität |
| Discovery Weitgehend | 0,80 | unter Exakt, damit Exakt gewinnt |
| Discovery Search Match | 0,60 | |

Alle Werte sind Schätzungen ohne Datengrundlage. Liegt Apples Gebotsvorschlag deutlich darüber, eher mit
weniger Keywords und dafür Apples Untergrenze starten als das Budget auf viele Begriffe zu verteilen.

### 3.5 Tagesbudget für den 2-Wochen-Test (Annahme)

| Kampagne | Tagesbudget (Annahme) | 14 Tage |
| --- | --- | --- |
| LB-DE-Marke | 3 € | 42 € |
| LB-DE-Kategorie | 15 € | 210 € |
| LB-DE-Discovery | 7 € | 98 € |
| **Summe** | **25 €** | **350 €** |

Das ist ein Vorschlag für eine überschaubare Obergrenze, keine Prognose der Ausgaben oder Installationen.
Ob 14 Tage bei diesem Budget genug Taps für Entscheidungen bringen, zeigt sich erst im Test. Wenn nach 7 Tagen
weniger als etwa die Hälfte der Gruppen die Mindestmengen unten erreicht, Keywords zusammenlegen statt das Budget
zu erhöhen.

### 3.6 Auswertung

**Vorher festlegen – Zielkosten pro Installation (Ziel-CPA):**
`Ziel-CPA = (Abo-Abschlussrate je Installation × Erlös je Abo im ersten Jahr nach Apple-Anteil) × Anteil, den Werbung kosten darf`.
Werte aus App Store Connect / RevenueCat einsetzen; ohne AdServices-Anbindung ist die Abo-Abschlussrate nur der
App-Durchschnitt, nicht die der Search-Ads-Nutzer.

**Kennzahlen je Keyword, Gruppe und Anzeigenvariante:** Impressionen, Taps, Tap-Rate (TTR), Installationen,
Konversionsrate (Installationen ÷ Taps), durchschnittlicher CPT, CPA. Zusätzlich in App Analytics
die Konversion der Produktseite (Seitenaufrufe → Downloads) je ppid.

**Rhythmus:** Tag 3 kurze Sichtprüfung (läuft alles, Ablehnungen?), Tag 7 erste Anpassung, Tag 14 Entscheidung.

### 3.7 Abschalt- und Anpassungsregeln

Die Schwellen sind Entscheidungsregeln für diesen Test, keine Branchenwerte.

| Situation | Mindestmenge vor Entscheidung | Aktion |
| --- | --- | --- |
| Keyword ohne Impressionen | 7 Tage | Gebot einmal auf Apples Vorschlag anheben; danach weiter 0 → pausieren |
| Viele Impressionen, kaum Taps (TTR deutlich unter Gruppenschnitt) | ≥ 200 Impressionen | Keyword passt nicht zur Seite → anderer Gruppe/Seite zuordnen oder pausieren |
| Taps ohne Installation | ≥ 20 Taps | pausieren; Produktseite für dieses Thema prüfen |
| CPA > 2 × Ziel-CPA | ≥ 5 Installationen | Gebot um 20 % senken; nach weiteren 7 Tagen unverändert → pausieren |
| CPA < Ziel-CPA | ≥ 5 Installationen | Gebot um 10–20 % erhöhen, Budget aus schwachen Gruppen umschichten |
| Discovery-Suchbegriff mit Installation | 1 Installation | als Exakt in passende Kategorie-Gruppe übernehmen, in Discovery als negativ Exakt setzen |
| Discovery-Suchbegriff unpassend | sofort | als negativ Exakt bzw. Weitgehend eintragen |
| Anzeigenvariante (Seite) mit klar niedrigerer Konversionsrate | ≥ 50 Taps je Variante | schwächere Variante pausieren; Ergebnis in `../ab-tests/LOG.md` |
| ganze Kampagne nach 14 Tagen ohne Gruppe unter Ziel-CPA | 14 Tage | Kampagne stoppen, Seiten/Keywords überarbeiten, nicht einfach Budget erhöhen |

**Nach 14 Tagen:** Ergebnisse je Gruppe und Seite in `../ab-tests/LOG.md` festhalten, Gewinner-Seiten für den
nächsten PPO-Test der Standardseite vormerken (Seitenplan „Zusammenspiel mit den A/B-Tests“), danach über
Budget, EN/ES-Storefronts (Seiten haben EN/ES-Screenshots, aber kein Video) und eine Konkurrenz-Kampagne entscheiden.
