# App-Store-Testlog

Ein Eintrag pro Test. Während eines laufenden Produktseiten-Tests keine neue
App-Version veröffentlichen. Parallele Änderungen (Keywords, Search Ads, Website,
Bewertungsabfrage) immer mit Datum eintragen.

## Vorlage

```
### Txx · Kurzname
- Hypothese:
- Element: Screenshots | Video | Icon
- Original / Variante: (Ordner)
- Verteilung: 50/50 · Sprachen: DE, EN-US, ES
- Start / Ende:
- Parallele Änderungen:
- Ergebnis laut Apple: Verbesserung … % · Zuverlässigkeit … % · schlüssig ja/nein
- Entscheidung:
```

## Abgeschlossen

### T0 · „AB Test“ (vor diesem Log)
- Zeitraum: 4.5.–2.8.2026, Version 1.0.16, Original + 2 Varianten
- Ergebnis: A +1,82 % (0,4 %), B +5,78 % (2,6 %), beide nicht schlüssig
- Lehre: zu kleiner Effekt, Traffic auf drei Gruppen verteilt. Künftig eine Variante,
  großer Unterschied. Quelle: `../app-store-optimierung-2026-09-07/BASELINE-2026-09-07.md`

## Vorbereitet

| Test | Variante | Ordner | Status |
| --- | --- | --- | --- |
| T1 | Partner-Story (Screenshots) | `../app-store-ab-varianten-2026-10-22/export/t1-gemeinsam/` | als 50/50-PPO-Test bei Apple eingereicht, noch nicht gestartet |
| T1b | Partner-Story (Video, DE) | `../app-store-video-gemeinsam-2026-10-22/export/` | auf eigener T1-Produktseite bei Apple eingereicht; nicht im Screenshot-Test |
| T2 | Icon ohne Schriftzug | `../app-store-neugestaltung-2026-10-14/icon-pruefung/` | braucht alternative Icons im nächsten Binary |
| T3 | Ohne Video | – | jederzeit möglich |
| T4 | Kräftiger Hintergrund | `../app-store-ab-varianten-2026-10-22/export/t4-kraeftig/` | als eigene Produktseite bei Apple eingereicht; kein PPO-Test gestartet |
| T6 | Emotionaler Einstieg | `../app-store-ab-varianten-2026-10-22/export/t6-emotion/` | als eigene Produktseite bei Apple eingereicht; kein PPO-Test gestartet |

## Einreichung vom 22.10.2026

- App 1.0.25 ist bereits bereit für Vertrieb.
- Drei eigene Produktseiten (T1/T4/T6), 189 Screenshots in DE/EN-US/ES; alle COMPLETE und mit lokaler Reihenfolge/Prüfsumme abgeglichen.
- Neues DE-Video auf der T1-Produktseite COMPLETE.
- Separater T1-Screenshot-Test: Original/Variante 50/50, 63 Bilder, bisheriges Video beibehalten.
- Gemeinsame Apple-Einreichung `7f4e2e1e-af95-4100-a468-79f757331347`: `WAITING_FOR_REVIEW`. Noch kein Teststart und keine öffentliche Freigabe bestätigt.
- [Details und Seitenlinks](../app-store-ab-varianten-2026-10-22/VEROEFFENTLICHUNG.md).

## Neu vorbereitet am 22.10.2026 (lokal, nicht hochgeladen)

| Element | Ordner | Zweck |
| --- | --- | --- |
| Produktseite Stillen (`p-stillen`) | `../app-store-ab-varianten-2026-10-22/export/p-stillen/` | Themenseite, siehe `../SEITENPLAN-APP-STORE.md` |
| Produktseite Schlaf (`p-schlaf`) | `../app-store-ab-varianten-2026-10-22/export/p-schlaf/` | Themenseite |
| Store-Video „schnell“ (15,4 s) | `../werbespots-2026-10-22/export/lotti-baby-store-schnell-de.mp4` | Videotest Standardseite (gegen Motion), Seiten Stillen/Kräftig |
| Store-Video „Schlaf“ (15,1 s) | `../werbespots-2026-10-22/export/lotti-baby-store-schlaf-de.mp4` | Seite Schlaf |
| 9 Werbespots (DE/EN/ES) | `../werbespots-2026-10-22/export/` | Anzeigen-Vortests, nur mit `ppid` auf die passende Seite |

## Vervollständigte Einreichung 22.10.2026

- Stillen und Schlaf: je 63 Bilder (DE/EN-US/ES, drei Geräteformate), passende DE-Videos.
- Kräftig → Store schnell; Emotion → Motion. Alle 4 Videos COMPLETE und Prüfsummen bestätigt.
- Alte Einreichung `7f4e2e1e-af95-4100-a468-79f757331347` zur Bearbeitung zurückgezogen; alle bisherigen 4 Elemente mit den 2 neuen Seiten erneut eingereicht.
- Neue Einreichung `a1642781-c6d0-424b-8e8a-815058dbfd0e`: `WAITING_FOR_REVIEW`, insgesamt 6 Elemente. T1 noch nicht gestartet.
- [Details](../app-store-seiten-2026-10-22/README.md).
