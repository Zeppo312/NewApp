# A/B-Varianten für den App-Store-Produktseiten-Test · 22. Oktober 2026

Drei neue Screenshot-Serien für Apples Produktseiten-Test (PPO), jeweils in DE, EN-US
und ES und in allen drei Formaten (iPhone 6,9", iPhone 6,5", iPad 13"). Zusammen
189 PNGs. Am 22.10.2026 vollständig hochgeladen: drei eigene Produktseiten und der T1-Test wurden bei Apple eingereicht. Details: [VEROEFFENTLICHUNG.md](VEROEFFENTLICHUNG.md).

Alle Varianten verwenden **unverändert die echten Simulator-Aufnahmen** der Serie
vom 14.10. (`../app-store-neugestaltung-2026-10-14/serie/captures/`, Version 1.0.24,
Build 1.0.51). Neu sind nur Reihenfolge, Texte und bei T4 das Farbthema. Original
für jeden Test ist die aktuelle Serie vom 14.10.

| Variante | Test | Hypothese | Änderung gegenüber dem Original |
| --- | --- | --- | --- |
| `t1-gemeinsam` | T1 | Paare reagieren stärker auf den gemeinsamen Überblick als auf eine Einzelfunktion. | Reihenfolge 02, 01, 06, 03 …; Texte 1–4 erzählen „ihr beide / gemeinsam“ |
| `t4-kraeftig` | T4 | Ein dunkler Hintergrund hebt sich in der Suchliste von hellen Konkurrenzmotiven ab. | Gleiche Texte und Reihenfolge, Hintergrund Aubergine, Akzent Rosé |
| `t6-emotion` | T6 | Eine emotionale Botschaft im ersten Bild überzeugt mehr als eine Funktion. | Texte 1–4 und 6 emotional („Weniger merken. Mehr da sein.“), Schwangerschaft auf Platz 3 |

Pro Test nur **eine** Variante gegen das Original laufen lassen (50/50), siehe
Testplan im Chat vom 22.10. bzw. `../ab-tests/LOG.md`.

## Erzeugen

```sh
export NODE_PATH=/Users/janzeppenfeld/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules
node marketing/app-store-ab-varianten-2026-10-22/render-varianten.cjs            # alle
node marketing/app-store-ab-varianten-2026-10-22/render-varianten.cjs t1-gemeinsam
```

- `varianten.json`: Reihenfolge, Thema, abweichende Texte. Fehlende Texte fallen auf
  die Originalserie zurück.
- `template.html`: Kopie der Serienvorlage mit zusätzlichem Thema `kraeftig`.
- Ausgabe: `export/<variante>/<locale>/<format>/NN-motiv.png`, Prüfbericht
  `export/pruefung.json` (Maße, sRGB, kein Alphakanal, Textüberlauf, Aufnahme-Hash).
  Exit-Code 1 = Layoutproblem, 2 = fehlende Aufnahme.

## Prüfstand

- 189/189 erzeugt, keine Überläufe oder Kollisionen laut Prüfbericht.
- Übersichten aller Varianten in DE sowie T1/T6 in ES und T1 in EN visuell geprüft,
  zusätzlich drei iPad-Motive (darunter T4 und der längste spanische Text).
- Aussagen geprüft: Account-Verknüpfung und gemeinsamer Zugriff auf Baby-Daten sind
  echte Funktionen (siehe auch die SEO-Seiten). „Sofort“ oder Echtzeit wird bewusst
  nicht versprochen.

## Bekannte Grenzen

- Die Aufnahmen selbst zeigen keine zweite Person. Die Partner-Aussage steht in der
  Überschrift, nicht im Bild. Eine eigene Aufnahme der Partner-Verknüpfung wäre
  stärker und braucht einen sauber angemeldeten Release-Build im Simulator.
- Die bekannten Eigenheiten der Originalaufnahmen gelten weiter (z. B. „Stillen 1x“
  in der spanischen Kennzahl, Demo-Person „Ich“ im Planer), siehe
  `../app-store-neugestaltung-2026-10-14/STATUS.md`.
