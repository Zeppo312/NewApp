# Performanceprüfung vom 23. Oktober 2026

Mehrere konkrete Ursachen für unnötige Arbeit und springende Anzeigen wurden lokal behoben. Die Änderungen sind durch Quellcodeprüfung, Regressionstests und lokale Produktionsbundles abgesichert. Eine Zusage vollständiger Ruckelfreiheit auf iPhone oder Android lässt sich daraus noch nicht ableiten: Es liegt keine Messung der Bildraten mit dem geänderten Release auf einem echten Gerät vor.

Ausgangscommit: `8ba85c548bff76dd8c945dcdecf0f600390d489a`. App und Runtime bleiben bei `1.0.27`, Build `84`. Kein OTA, Store-Upload oder Backend-Rollout wurde durchgeführt.

## Befunde und Korrekturen

| Bereich | Befund vorher | Änderung |
| --- | --- | --- |
| Home | Ein bedingungsloser Sekundentimer aktualisierte die gesamte Seite, einschließlich Tagesauswertung und Kachelbaum, auch ohne laufenden Timer. | Sekundentakt in die jeweilige Timerkarte verlagert. Home aktualisiert zeitabhängige Tageswerte minutengenau. Schlafsumme und Ernährungsauswertung sind memoisiert. |
| Anzeigeuhren | Home, Schlaftracker und „Unser Tag“ aktualisierten Anzeigen auch auf ausgeblendeten Tabs. Die inaktive Schlafuhr zeigte nur Stunden und Minuten, renderte aber jede Sekunde. | Gemeinsamer Hook `useVisibleNow`: Pausiert bei Fokusverlust und inaktiver App, aktualisiert bei Rückkehr aus der tatsächlichen Uhrzeit und richtet Ticks an Sekunden-/Minutengrenzen aus. Laufende Timer behalten ihren Startzeitpunkt und springen nach Rückkehr auf die korrekte Dauer. |
| Wochenfortschritt | Mount und Fokus lösten mehrfach dieselben Abrufe aus; Wochenring und Wochenkarte fragten dieselbe Woche jeweils separat ab. | Nur laufende Abfragen werden zusammengeführt. Im Test mit zwei Wochenverbrauchern und einer Stufenanzeige sinkt die Abfragezahl von **12 auf 4**. Kein Cache abgeschlossener Ergebnisse. Schlüssel enthalten Backend, Konto, Baby, Zeitraum und Gesundheitsdaten-Generation. |
| Fortschrittsfehler | Alte Antworten konnten nach einem Baby-/Kontowechsel oder einem neueren Refresh die aktuelle Anzeige überschreiben. Ein Refreshfehler setzte bestätigte Fortschritte auf null. | Veraltete Ergebnisse werden verworfen; beim Identitätswechsel wird der Zustand zurückgesetzt. Ein fehlgeschlagener Refresh behält bestätigte Werte. Auch eine verspätete Level-up-Speicherantwort wird verworfen. |
| Hängende Abrufe | Fortschrittsabrufe hatten keine eigene Zeitgrenze. | Gemeinsamer Abruf endet nach zehn Sekunden mit Fehler und bricht beide HTTP-Abfragen per `AbortSignal` ab. Wiederholung bleibt möglich; verspätete Resultate werden ignoriert. |
| Fortschrittsringe | SVG-Eigenschaften wurden über Core Animated mit `useNativeDriver: false` aktualisiert. | Schwangerschaftsring und Wochenring verwenden Reanimated Shared Values und `useAnimatedProps`. SVG-Animationen benötigen damit keine JavaScript-Aktualisierung pro Bild. Laufende Animationen werden beim Aufräumen abgebrochen; reduzierte Bewegung wird berücksichtigt. |
| Dekoration und Karussells | Premium-Dekoration, Home-Timeranimationen und mehrere automatische Karussells liefen auf nicht sichtbaren Seiten weiter. | Fokus und App-Zustand begrenzen diese Arbeit. Der Premium-Test bestätigt Start und Stopp aller neun Schleifen bei drei Features. Wochenring-Puls und Timerdekoration pausieren ebenfalls. |
| Schlaftracker-Wischen | Die Statusseiten meldeten ihren Seitenindex während jedes Scrollereignisses an den übergeordneten Bildschirm. | Indexwechsel erfolgt nach Ende des Wischens über `onMomentumScrollEnd`. |
| Aktivitätskarte | Die reine Drehung des Aufklapppfeils verwendete den JavaScript-Treiber. | Die bestehende Transformanimation verwendet den nativen Treiber und hält keine Interaktionssperre. |
| Testlauf | Der normale Jest-Lauf nahm alte Testkopien und Fehlerreproduktionen unter `output/` mit auf und scheiterte dadurch unter anderem an archivierten Abhängigkeiten. | Generierte und archivierte Ergebnisse unter `output/` sind jetzt ausgeschlossen. Der normale Befehl `npm test -- --runInBand` besteht. |

## Nachweise

- Ausgangsstand des aktuellen Quellcodes: **207 Testsuiten, 1.981 Tests bestanden**. Für diese Messung wurden archivierte Ausgaben per CLI ausgeschlossen.
- Endstand mit normalem Testbefehl: **211 Testsuiten, 2.012 Tests bestanden**; davon **31 neue Regressionstests** in vier Dateien.
- `npm run typecheck`: erfolgreich, einschließlich der Testquellen.
- ESLint für alle geänderten TypeScript-/TSX-Dateien mit `--quiet`: keine Fehler. Bestehende Warnungen sind damit nicht als beseitigt ausgewiesen.
- `git diff --check`: erfolgreich.
- Lokaler Produktions-Export einschließlich Hermes-Bytecode: iOS und Android erfolgreich. Das prüft JavaScript, Assets und Worklet-Transformation; es ist kein nativer Gerätebuild und keine Laufzeitabnahme.

Die Abfragevervielfachung wurde zusätzlich gegen die ursprünglichen Hooks aus dem Ausgangscommit reproduziert: Derselbe Test erwartet vier Abfragen und erhält im alten Code zwölf. Sein erwarteter Fehler ist ein Vorher-Nachweis, kein fehlgeschlagener Test des Endstands.

Die Regressionstests prüfen unter anderem:

- Keine sekündlichen Eltern-Renderings durch eine isolierte Timeranzeige.
- Keine Anzeige-Ticks bei Tabwechsel, Hintergrund oder inaktiver App; korrekte Dauer nach Rückkehr.
- Minutengrenze unmittelbar nach dem Mounten, einschließlich eines Tageswechsels.
- Zusammenführen paralleler Abrufe, frische Daten nach Rückkehr und expliziter Refresh während einer laufenden Anfrage.
- Baby-/Kontowechsel, ausstehende Auswahl, abgemeldetes Konto, lokale Datenbereinigung und verspätete Speicherantworten.
- Abruf-Timeout, HTTP-Abbruch, Wiederholung und Verwerfen verspäteter Ergebnisse.
- Fortschrittsgeometrie, ungültige Prozentwerte, benutzerdefinierte Ringbreite und reduzierte Bewegung.
- Start/Stopp der Dekoration, ohne Bedienelemente zu entfernen.

Automatisierte Render- und Abrufprüfungen verwenden kontrollierte I/O- und Animations-Mocks. Sie belegen Zustandsübergänge und Arbeitsumfang, keine Geräte-FPS oder reale Netzwerklaufzeiten.

Ergebnisdateien: [`output/performance-pruefung-20261023/`](../output/performance-pruefung-20261023/). Enthalten sind Prüfzusammenfassungen, Exportprotokolle, der Vorher-Nachweis und Quellhashes. Die vollständigen lokalen Exportdateien liegen unter `/tmp/lottibaby-performance-20261023/ios` und `/tmp/lottibaby-performance-20261023/android`.

## Noch erforderliche Geräteprüfung

`adb devices -l` meldete kein verbundenes Android-Ziel. Auf iOS wurde kein aktueller LottiBaby-Release mit den Änderungen profiliert. Es wurden deshalb keine gemessenen Werte für ausgelassene Bilder, Framezeiten, CPU oder Speicher erhoben.

Für die Abnahme mit einem echten Release sind Home-Scrollen mit und ohne laufenden Timer, Wechsel zwischen Home/Schlaftracker/Unser Tag, die Schwangerschaftsansichten und Rückkehr aus dem Hintergrund zu messen. Auch eine große Eintragshistorie gehört dazu: Die Stufenberechnung verarbeitet weiterhin bis zu 10.000 Pflege- und 10.000 Schlafzeilen clientseitig; der Aufwand eines einzelnen solchen Abrufs ist auf einem Gerät noch nicht vermessen. Die Reduktion mehrfacher Abfragen ist keine Messung dieses Einzelaufwands.

Die Änderungen liegen lokal zur Prüfung bereit. Vorhandene Änderungen im Marketingbereich wurden nicht verändert.
