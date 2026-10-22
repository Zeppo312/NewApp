# Lotti Baby – Werbespots und schnelle Store-Vorschauen · 22. Oktober 2026

Elf Videos aus echten Simulator-Aufnahmen (Version 1.0.24, Build 1.0.51) und den
echten Store-Aufnahmen vom 14.10. Nichts hochgeladen oder geschaltet. Welches Video
auf welche Produktseite gehört: [`../SEITENPLAN-APP-STORE.md`](../SEITENPLAN-APP-STORE.md).

## Werbespots (Reels, TikTok, Stories, Shorts)

1080 × 1920, 30 fps, H.264 High, AAC 192 kbit/s, Ton auf −16 LUFS. Schnell geschnitten:
Hook in Sekunde 0, alle 1–2 s ein Wechsel, Endkarte mit CTA und Hinweis
„Anmeldung erforderlich / Funktionen je nach Abo“. **Nicht als App-Store-Vorschau
verwenden**: Diese Spots enthalten Textflächen ohne App, Standbilder und leichten Zoom.

| Datei | Länge | Idee | Ziel-Produktseite |
| --- | ---: | --- | --- |
| `lotti-baby-nachts-de.mp4` | 9,3 s | „Mitten in der Nacht. Wann war das letzte Fläschchen?“ → Mahlzeiten → Wickeln speichern | Stillen |
| `lotti-baby-gemeinsam-de.mp4` | 9,5 s | „Hast du gewickelt?“ – „Ich dachte, du?“ → Unser Tag → Accounts verknüpfen | Gemeinsam |
| `lotti-baby-alles-in-einer-app-{de,en,es}.mp4` | 11,7 s | „Babyalltag? Eine App.“ → 7 Funktionen in 8 s | Kräftig |
| `lotti-baby-schwangerschaft-{de,en,es}.mp4` | 8,5 s | „Noch 98 Tage bis zur Geburt?“ → Countdown → Wehen-Timer, Geburtsplan, Klinik-Checkliste | Schwangerschaft |
| `lotti-baby-schlaf-de.mp4` | 6,3 s | Bumper: „Endlich eingeschlafen?“ → echter Tipp auf Schlaf starten | Schlaf |

## Store-Vorschauen (App Preview)

886 × 1920, 30 fps, H.264 High 4.0, ~10,4 Mbit/s CBR, AAC 256 kbit/s / 48 kHz, −20 LUFS.
Nur echte Bildschirmaufnahmen, App ab Bild 1, kein Zoom, keine Textflächen ohne App.

| Datei | Länge | Inhalt | Produktseite |
| --- | ---: | --- | --- |
| `lotti-baby-store-schnell-de.mp4` | 15,4 s | Fläschchen → Wickeln speichern → Unser Tag → Schlaf starten → Accounts verknüpfen | Stillen, Kräftig, Videotest Standardseite |
| `lotti-baby-store-schlaf-de.mp4` | 15,1 s | Schlaf starten → läuft → gespeichert → Schlaffenster → Unser Tag → Gemeinsam | Schlaf |

Posterzeit für App Store Connect: `00:00:01:00` (Überschrift vollständig sichtbar).

## Erzeugen

```sh
werkzeuge/alle-rendern.sh              # alle Spots und Sprachen aus spots.json
werkzeuge/rendern.sh nachts de-DE      # einzeln
python3 werkzeuge/kontaktbogen.py export/<datei>.mp4 export/arbeit/kontakt-<name>.png
```

- `spots.json`: Szenen, Texte je Sprache, Aufnahme und Zeitpunkt in der Aufnahme.
  Neue Spots oder Sprachen nur hier ergänzen.
- `werkzeuge/bauen.mjs` schreibt `projekt/index.html` (HyperFrames 0.8.159, GSAP),
  `werkzeuge/musik.mjs` erzeugt die Musik synthetisch (keine Samples, Rechte beim Projekt),
  `werkzeuge/rendern.sh` rendert und exportiert.
- Kontaktbögen und Master liegen unter `export/arbeit/`.

## Prüfung

- HyperFrames-Check: 0 Laufzeitfehler, 0 Layoutprobleme, alle Texte bestehen WCAG AA.
- Alle 11 Videos vollständig dekodiert, Formate wie oben.
- Kontaktbögen aller Spots visuell geprüft. Korrigiert: zu kleiner spanischer Hook,
  „Zuletzt um 11:40“ passte nicht zu „Mitten in der Nacht“, Schlaf-Szene zeigte zunächst
  noch den laufenden Timer.
- Aussagen nur zu vorhandenen Funktionen; keine Preise, kein „kostenlos“, keine Echtzeit.

## Grenzen

- Videoaufnahmen gibt es nur mit deutscher Oberfläche. EN/ES-Spots nutzen deshalb die
  lokalisierten Store-Standbilder; für EN/ES-Store-Vorschauen fehlen Aufnahmen.
- Keine Aufnahmen von Wehen-Timer, Geburtsplan, Frag Lotti oder Sprach-Logging.
  Diese Funktionen erscheinen nur als Text.
