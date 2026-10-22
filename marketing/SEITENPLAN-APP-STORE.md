# Seitenplan App Store · Stand 22. Oktober 2026

Welche Bilder, welches Video, welches Keyword, welche Anzeige und welche Website-Seite
immer zusammen auf **eine** Produktseite gehören.

## Grundregel: eine Seite = ein Thema = eine Botschaft

Wer auf eine Anzeige oder einen Link tippt, muss auf der Produktseite sofort dasselbe
wiedererkennen. Der Hook der Anzeige ist die Überschrift von Screenshot 1, und das
Vorschauvideo beginnt mit derselben Szene. Mischen verwässert die Conversion und macht
die Messung pro Seite wertlos.

```
Anzeige / Website / Keyword  ──ppid──▶  Produktseite: Screenshot 1 + Video + Rest
         gleicher Hook                    gleiche Botschaft
```

## Die sieben Seiten

| # | Seite | Für wen | Screenshots | Vorschauvideo (DE) | Keyword-Zuordnung | Anzeigen-Spot | Website / Links | Stand |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | **Standard** | alle, organische Suche und Stöbern | Serie 14.10. (bis ein PPO-Sieger feststeht) | Motion 15.10. | Haupt-Keywords | – | Startseite, `/app`, Links-Seite | live (1.0.25) |
| 2 | **Gemeinsam** (T1-Seite) | Paare, zweites Elternteil | `t1-gemeinsam` | Gemeinsam 22.10. | – | `gemeinsam-de` | Partner-Einladung aus der App, künftige Partner-Landingpage | bei Apple eingereicht |
| 3 | **Schwangerschaft** („Schwangere“) | Schwangere | vorhandene 9 Schwangerschaftsbilder | **fehlt** – Aufnahme Countdown + Wehen-Timer nötig | `schwangerschaft` (zugeordnet); Kandidaten `wehen`, `ssw` | `schwangerschaft-de/en/es` | `/wehen-timer/` | live |
| 4 | **Stillen** | Neugeborene, Stillende, Fläschchen | `p-stillen` (neu) | Store schnell 22.10. | `stilltracker` (sobald Phase-2-Keywords live) | `nachts-de` | `/stillprotokoll/` | bei Apple eingereicht, DE-Video zugeordnet |
| 5 | **Schlaf** | Eltern mit Schlaffragen | `p-schlaf` (neu) | Store Schlaf 22.10. | `babyschlaf` (en-GB-Feld, Phase 2) | `schlaf-de` | `/babyschlaf/` | bei Apple eingereicht, DE-Video zugeordnet |
| 6 | **Kräftig** (T4-Seite) | breite Zielgruppen, kalter Traffic | `t4-kraeftig` | Store schnell 22.10. | – | `alles-in-einer-app-de/en/es` | – | bei Apple eingereicht, DE-Video zugeordnet |
| 7 | **Emotion** (T6-Seite) | Erstlingseltern, Kooperationen | `t6-emotion` | Motion 15.10. | – | Influencer-/Hebammen-Kooperationen, organische Instagram-Posts | Prints-Shop-QR-Karte, `/ueber-uns` | bei Apple eingereicht, DE-Video zugeordnet |

Die vorhandene Seite „Lotti Baby Version 1“ ist in diesem Plan nicht vorgesehen. Prüfen,
ob noch Traffic darauf zeigt, und sie sonst stilllegen, damit die Zahlen sauber bleiben.

## Dateien je Seite

| Seite | Screenshots (DE/EN/ES × 3 Formate) | Video |
| --- | --- | --- |
| Gemeinsam | `app-store-ab-varianten-2026-10-22/export/t1-gemeinsam/` | `app-store-video-gemeinsam-2026-10-22/export/lotti-baby-vorschau-gemeinsam-de.mp4` |
| Stillen | `app-store-ab-varianten-2026-10-22/export/p-stillen/` | `werbespots-2026-10-22/export/lotti-baby-store-schnell-de.mp4` |
| Schlaf | `app-store-ab-varianten-2026-10-22/export/p-schlaf/` | `werbespots-2026-10-22/export/lotti-baby-store-schlaf-de.mp4` |
| Kräftig | `app-store-ab-varianten-2026-10-22/export/t4-kraeftig/` | `werbespots-2026-10-22/export/lotti-baby-store-schnell-de.mp4` |
| Emotion | `app-store-ab-varianten-2026-10-22/export/t6-emotion/` | `app-store-video-motion-2026-10-15/export/lotti-baby-vorschau-motion-de.mp4` |

Die Werbespots (`werbespots-2026-10-22/export/lotti-baby-{nachts,gemeinsam,alles-in-einer-app,schwangerschaft,schlaf}-*.mp4`)
gehören **nie** auf eine Produktseite. Sie laufen nur als Anzeigen und verlinken auf die Seite.

## Regeln für jeden Link

1. Jede Anzeige, jeder Website-Button und jeder In-App-Teilen-Link nutzt den Store-Link
   **mit `ppid` der passenden Seite** und für Deutschland `apps.apple.com/de/` (nicht `/us/`).
2. Zusätzlich Kampagnen-Parameter `pt`/`ct` setzen (z. B. `ct=meta-nachts`), damit App Store
   Connect Downloads pro Quelle zeigt.
3. Apple Search Ads: Anzeigenvarianten pro Anzeigengruppe auf die passende Seite legen
   (Keyword „stillen“ → Stillen, „wehen“ → Schwangerschaft, „baby schlaf“ → Schlaf,
   Marke → Standard). Search Ads zeigen die Bilder und das Video **der Seite**,
   deshalb brauchen die Seiten ein Store-taugliches Video.
4. Sprache: EN/ES-Anzeigen nur auf Seiten mit EN/ES-Screenshots (alle sieben haben sie).
   Videos gibt es bisher nur auf Deutsch; EN/ES-Seiten laufen ohne Video.

## Zusammenspiel mit den A/B-Tests

- **Standardseite:** Hier laufen Apples PPO-Tests (zurzeit T1 eingereicht). Gewinnt eine
  Variante, wird sie zur neuen Standardseite. Die Themenseiten bleiben bestehen.
- **Seiten 2, 6, 7 als Vortest:** Dieselbe Anzeige (z. B. `alles-in-einer-app`) abwechselnd
  auf Kräftig, Emotion und Gemeinsam lenken und die Conversion pro Seite vergleichen. Das ist
  der schnelle Vortest; der Sieger geht danach in einen PPO-Test der Standardseite.
- **Videotest:** `store-schnell` (15 s) gegen Motion (27,5 s) als eigener PPO-Test der
  Standardseite, sobald T1 abgeschlossen ist.
- Jede neue Zuordnung von Video, Keyword oder Anzeige mit Datum in `ab-tests/LOG.md` eintragen.

## Reihenfolge

1. Apple-Freigabe der vervollständigten Einreichung (T1/T4/T6, Stillen, Schlaf und T1-Test) abwarten, dann T1-Test starten.
2. Erledigt: Store-schnell auf Kräftig, Motion auf Emotion zugeordnet und geprüft.
3. Erledigt: Stillen und Schlaf mit je 63 Bildern und passendem DE-Video hochgeladen und eingereicht.
4. SEO-Seiten live stellen und ihre App-Store-Buttons auf die `ppid` der Themenseite umstellen.
5. Anzeigen starten: zuerst `gemeinsam` und `nachts` (DE), danach Schwangerschaft DE/EN/ES.
6. Fehlende Aufnahmen machen (Release-Build, Demo-Konto): Wehen-Timer und Geburtsplan
   für ein Schwangerschafts-Video, EN/ES-Oberfläche für lokalisierte Videos.

## Ergänzung 22.10.2026

Die ursprüngliche Sammel-Einreichung wurde für die Video-Ergänzungen zurückgezogen und durch `a1642781-c6d0-424b-8e8a-815058dbfd0e` ersetzt (`WAITING_FOR_REVIEW`). [Nachweise und Seitenlinks](app-store-seiten-2026-10-22/README.md).
