# Lotti Baby: Kopfzeile und Suchergebnisse

Stand: 19. Oktober 2026, 10:20 Uhr (Europe/Berlin).

Die vier neuen Kreativ-Inhalte sind in der Inhalts-Mediathek von App Store
Connect hochgeladen, vollständig verarbeitet und separat zur Apple-Prüfung
eingereicht. Alle vier Inhalte und die Einreichung meldeten bei der Kontrolle
`WAITING_FOR_REVIEW`. Sie sind noch nicht als Kopfzeile/Suchmotiv zugeordnet
oder öffentlich sichtbar. Apple muss sie zunächst genehmigen.

Einreichung: `afa87924-1573-4fa1-9ab7-817102109d93`.
Die serverseitigen Asset-IDs, Spezifikationen, Bildmaße, Prüfsummen und der
Prüfstatus stehen in `apple-status.json`. Die App-Version 1.0.25 blieb auf
`PENDING_DEVELOPER_RELEASE` mit manueller Veröffentlichung.

## Inhalte

| Platzierung | Datei unter `export/` | Format |
| --- | --- | --- |
| Kopfzeile, sprachneutral | `lotti-baby-kopfzeile-3840x1646.png` | 3840 × 1646 |
| Suche, Deutsch | `lotti-baby-suchergebnisse-de-DE-3840x2560.png` | 3840 × 2560 |
| Suche, Englisch | `lotti-baby-suchergebnisse-en-US-3840x2560.png` | 3840 × 2560 |
| Suche, Spanisch | `lotti-baby-suchergebnisse-es-ES-3840x2560.png` | 3840 × 2560 |

Die Kopfzeile verwendet eine mit dem eingebauten Imagegen-Werkzeug erstellte
Illustration, die das Baby aus dem bestehenden Logo aufgreift. Die ausgewählte
Quelle und beide verwendeten Prompts liegen in `quelle/`. Die Suchmotive
verwenden die bereits vorhandenen echten und sprachlich passenden
App-Aufnahmen aus der Store-Serie vom 14. Oktober; die Bildschirmaufnahmen
wurden nicht retuschiert. Gestaltung und Texte stehen in `build.cjs`.

## Prüfung

- Alle vier Uploads wurden den richtigen Apple-Spezifikationen zugeordnet;
  verarbeitete Bildmaße stimmen mit den Exporten überein.
- Alle Exporte sind sRGB-PNGs mit drei Farbkanälen ohne Transparenz.
- Texte wurden auf Breite geprüft. Die vollständigen Vorschauen und die
  zentralen Sicherheitsbereiche wurden für alle drei Suchsprachen sowie die
  Kopfzeile visuell kontrolliert. Die Vorschaubilder sind mit `vorschau-`
  beziehungsweise `sicherer-ausschnitt-` benannt.
- Die lokale Kontrolle ersetzt nicht Apples Geräte-Vorschau nach der
  Zuordnung. Diese konnte wegen eines nicht reagierenden Safari-Upload-Dialogs
  nicht durchgeführt werden. Upload und Prüfstatus wurden über die offizielle
  App Store Connect API verifiziert.
- App-Code, vorhandene Store-Texte, Screenshots und Versionsfreigabe wurden
  nicht geändert. Änderungen liegen ausschließlich in diesem neuen Ordner.

## Nächster Schritt nach Apples Freigabe

In [App Store Connect](https://appstoreconnect.apple.com/apps/6745569710/distribution/ios/version/inflight)
unter „Kopfzeile und Suchergebnisse“ die Inhalte über „Inhalte durchsuchen“
auswählen. Für jede der drei Sprachen dieselbe sprachneutrale Kopfzeile und
das zur Sprache passende Suchmotiv auswählen. Vor dem Sichern die
Geräte-Vorschau für iPhone und iPad prüfen. Die App-Version muss dafür nicht
vorzeitig veröffentlicht oder ihre Freigabe abgebrochen werden.

Es wurden keine Plätze für noch nicht genehmigte Inhalte angelegt. Für die
genehmigte Version bietet die Oberfläche ausschließlich bereits genehmigte
Inhalte an. Die separate Einreichung enthält nur diese vier neuen Bilder.

## Reproduzierbarer Export

```sh
NODE_PATH=/Users/janzeppenfeld/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules node marketing/app-store-kopfzeile-2026-10-19/build.cjs
```

Der Export ist lokal; er lädt nichts hoch. `pruefung.json` enthält Bild- und
Quellprüfsummen. Zugangsdaten sind weder in diesem Ordner noch in den
Upload-Nachweisen gespeichert.

## Apple-Quellen

- [Kreativ-Inhalte: Formate](https://developer.apple.com/help/app-store-connect/reference/app-information/creative-assets-specifications)
- [Inhalte verwalten und genehmigte Inhalte zuordnen](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-your-app-store-assets)
- [Inhalte separat zur Prüfung einreichen](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-assets-from-asset-library)
- [Gestaltung und Bildausschnitte](https://developer.apple.com/app-store/asset-best-practices/)

## Erneuter Einfügeversuch

Am 19.10.2026, 10:31:37 (Europe/Berlin) waren alle vier Inhalte weiterhin auf
`WAITING_FOR_REVIEW`. Der Auswahl-Dialog der Version 1.0.25 ist auf
„Status: Bestätigt“ beschränkt und zeigte „Keine Inhalte verfügbar“;
„Weiter“ war deaktiviert. Daher wurde noch keine Zuordnung gespeichert.
Die sechs vorgesehenen Zuordnungen für DE/EN/ES stehen in
`zuordnung-vorbereitet.json`.
