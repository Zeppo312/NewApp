# Lotti Baby – App-Vorschau „Gemeinsam“ (de-DE) · 22. Oktober 2026

Zweite Fassung des Motion-Videos vom 15.10. für den A/B-Test T1 (Partner-Story).
Aufnahmen, Schnitte, Timing, Markierungen, Musik und Schlusshinweis sind identisch
mit `../app-store-video-motion-2026-10-15/` (echte Simulator-Aufnahmen, Version
1.0.24, Build 1.0.51). Geändert wurden nur die Texteinblendungen. Nicht hochgeladen.

| Szene | Motion (Original) | Gemeinsam (neu) |
| --- | --- | --- |
| 1 | Mahlzeiten · Wann war das / letzte Fläschchen? | Gemeinsam · Wer hat zuletzt / gefüttert? · „Um 11:40 Uhr – das seht ihr beide.“ |
| 2 | Gewickelt? / Schnell festgehalten. | Gewickelt? / Einer trägt ein. · „Gespeichert – für euch beide.“ |
| 3 | Euer Tag. / Auf einen Blick. | Euer Tag. / Ein Blick für zwei. |
| 4 | Schlafphasen / einfach festhalten. | Einer startet, / beide sehen es. |
| 5 | Euer Babyalltag an einem Ort. | Gemeinsam durch den Babyalltag. |

## Ergebnis

- `export/lotti-baby-vorschau-gemeinsam-de.mp4`: 27,52 s, 886 × 1920, 30 fps, H.264
  High 4.0, 10,4 Mbit/s, AAC Stereo 256 kbit/s / 48 kHz, vollständig dekodiert.
- `export/lotti-baby-vorschau-gemeinsam-de-ohne-musik.mp4`: gleiches Bild, stumme Spur.
- `export/lotti-baby-vorschau-gemeinsam-de-poster.png`: Poster bei 2,9 s (volle Frage
  sichtbar). In App Store Connect Posterzeit `00:00:02:27` verwenden.
- `export/kontaktbogen.png`: 14 Bilder mit Zeitmarke, visuell geprüft.

## Erzeugen

`./werkzeuge/rendern.sh` (HyperFrames 0.8.159, ffmpeg mit `aac_at`), danach
`python3 werkzeuge/kontaktbogen.py`. Texte stehen in `projekt/index.html`.

## Grenzen

Die Aufnahmen zeigen ein Gerät, keine zweite Person. Die Partner-Aussage steht in
den Einblendungen. Account-Verknüpfung ist eine echte Funktion; Echtzeit wird nicht
versprochen. Für EN/ES fehlen weiterhin Videoaufnahmen mit englischer bzw.
spanischer App-Oberfläche.
