# Werbematerial auf GitHub

Bilder, Videos, Originalaufnahmen und Master sind im privaten Repository [Zeppo312/Werbematerial](https://github.com/Zeppo312/Werbematerial) gesichert.

[Archiv und elf aktuelle MP4s herunterladen](https://github.com/Zeppo312/Werbematerial/releases/tag/archiv-2026-10-22). Dort liegen auch Prüfsummen, Dateiinventar, Quellen und Vorschauen. Die SHA-256-Prüfsummen und Größen des Archivs und der elf einzelnen Videos wurden mit den von GitHub serverseitig berechneten Werten verglichen; alle stimmen überein.

631 Mediendateien wurden anschließend lokal entfernt. Die 64 von `store.config.json` direkt verwendeten Dateien bleiben erhalten; damit kann die bestehende Store-Konfiguration weiterhin verwendet werden. Das App-Projekt und sein Git-Index wurden nicht committed oder gepusht. Die entfernten bisher getrackten Medien erscheinen im App-Checkout als nicht gestagte Löschungen.

Vor erneutem Rendern die benötigten Originaldateien aus dem Archiv wiederherstellen. Das Archiv enthält die ursprünglichen `marketing/...`-Pfade. Einzelne Dateien lassen sich gezielt zurückholen:

```bash
gh release download archiv-2026-10-22 --repo Zeppo312/Werbematerial --pattern lottibaby-werbematerial-2026-10-22.tar.gz --pattern SHA256SUMS
shasum -a 256 -c SHA256SUMS
# Aus dem LottiBaby-Projektordner, nur die benötigte Serie entpacken:
tar -xzf lottibaby-werbematerial-2026-10-22.tar.gz marketing/werbespots-2026-10-22
```

Details der lokalen Bereinigung: `ARCHIV-2026-10-22.json`. Abhängigkeiten und der eingebettete Sites-Checkout wurden bei dieser Bereinigung nicht entfernt.

## Sicherung vom 27.11.2026

[Archiv und 25 fertige MP4s herunterladen](https://github.com/Zeppo312/Werbematerial/releases/tag/archiv-2026-11-27). Enthalten sind `marketing/funktionsvideos-2026-11-06/` (9 Funktionsvideos), `marketing/premium-spots-2026-11-06/` (8 Premium-Spots) und `marketing/werbespots-motion-2026-10-26/` (8 Motion-Spots), insgesamt 255 Dateien mit Quellen, Mastern und Arbeitsständen.

Das Archiv wurde vor dem Upload probeweise entpackt; alle 255 Dateien stimmten bitgenau mit dem Original überein. Nach dem Upload stimmten die Prüfsummen und Größen aller 28 Release-Dateien mit den von GitHub serverseitig berechneten Werten überein. Die drei Ordner wurden danach lokal in den Papierkorb verschoben. Diese Ordner waren nie im App-Repository getrackt.

```bash
gh release download archiv-2026-11-27 --repo Zeppo312/Werbematerial --pattern lottibaby-werbematerial-2026-11-27.tar.gz --pattern SHA256SUMS
shasum -a 256 -c SHA256SUMS --ignore-missing
tar -xzf lottibaby-werbematerial-2026-11-27.tar.gz marketing/premium-spots-2026-11-06
```
