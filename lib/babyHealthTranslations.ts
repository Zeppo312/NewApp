import type {
  DoseUnit,
  EpisodeCategory,
  HealthSymptom,
  HealthValidationError,
  MeasurementSite,
  MedicationKind,
  TemperatureLevel,
} from './babyHealth';
import type { CheckupStatus } from './checkups';

/** Translation boundary for health, illness mode and U checkups. */
export type BabyHealthLocale = 'de' | 'en' | 'es';

const de = {
  'common.error': 'Fehler', 'common.cancel': 'Abbrechen', 'common.delete': 'Löschen', 'common.save': 'Speichern',
  'common.later': 'Später', 'common.viewPlans': 'Abos ansehen', 'common.edit': 'Bearbeiten',
  'screen.title': 'Gesundheit', 'screen.subtitleActive': 'Krankheits-Modus aktiv', 'screen.previewSubtitle': 'Vorschau-Modus: nur ansehen',
  'tab.illness': 'Krankheit & Fieber', 'tab.checkups': 'U-Untersuchungen',
  'disclaimer.title': 'Wichtiger Hinweis',
  'disclaimer.body': 'Lotti ersetzt keine ärztliche Beratung. Bei Warnzeichen (z. B. Atemnot, Teilnahmslosigkeit, Trinkverweigerung, Krampfanfall, nicht wegdrückbarer Ausschlag) oder Unsicherheit sofort Kinderarzt, ärztlichen Bereitschaftsdienst (116 117) oder Notruf (112) kontaktieren.',
  'warning.infantFever': 'Dein Baby ist jünger als 3 Monate und hatte Fieber ab 38,0 °C. Bitte lass das umgehend ärztlich abklären.',
  'warning.veryHighFever': 'Es wurden 40 °C oder mehr gemessen. Bitte hol dir ärztlichen Rat.',
  'noBaby': 'Bitte wähle zuerst ein Kind aus.',
  'episode.none.title': 'Kein Krankheits-Modus aktiv', 'episode.none.body': 'Starte den Krankheits-Modus, wenn dein Kind krank ist. Fieber, Medikamente und Symptome landen dann gesammelt in einer Episode – ideal für den Kinderarzt.',
  'episode.start': 'Krankheits-Modus starten', 'episode.end': 'Krankheits-Modus beenden', 'episode.activeSince': 'Aktiv seit {{date}} · Tag {{day}}',
  'episode.endedRange': '{{from}} – {{to}}', 'episode.past': 'Frühere Episoden', 'episode.showAll': 'Alle anzeigen', 'episode.viewing': 'Ansicht: {{title}}',
  'episode.backToCurrent': 'Zurück zur aktuellen Ansicht', 'episode.last7days': 'Letzte 7 Tage',
  'episode.sheet.new': 'Krankheits-Modus starten', 'episode.sheet.edit': 'Episode bearbeiten', 'episode.sheet.subtitle': 'Titel, Anlass und Beginn',
  'episode.field.title': 'Titel', 'episode.field.titlePlaceholder': 'z. B. Fieber / Infekt', 'episode.field.category': 'Anlass',
  'episode.field.start': 'Beginn', 'episode.field.end': 'Ende', 'episode.field.notes': 'Notizen', 'episode.field.notesPlaceholder': 'Optional: Verlauf, Kontakt zu Kranken, Kita …',
  'episode.category.fever': 'Fieber', 'episode.category.infection': 'Infekt', 'episode.category.cold': 'Erkältung', 'episode.category.gastro': 'Magen-Darm', 'episode.category.other': 'Sonstiges',
  'episode.endConfirm.title': 'Krankheits-Modus beenden?', 'episode.endConfirm.body': 'Die Episode bleibt gespeichert und kann weiter exportiert werden.',
  'episode.delete.title': 'Episode löschen?', 'episode.delete.body': 'Die Episode wird gelöscht. Messwerte und Medikamente bleiben erhalten.',
  'episode.alreadyActive': 'Für dieses Kind ist bereits ein Krankheits-Modus aktiv.',
  'quick.temperature': 'Fieber messen', 'quick.medication': 'Medikament', 'quick.symptom': 'Symptome',
  'fever.title': 'Fieberkurve', 'fever.empty': 'Noch keine Temperatur in diesem Zeitraum.', 'fever.latest': 'Zuletzt', 'fever.max': 'Höchstwert', 'fever.count': 'Messungen',
  'fever.legend': 'Gestrichelt: 38,0 °C', 'fever.fromDiaper': 'aus Windel-Eintrag',
  'level.normal': 'Normal', 'level.elevated': 'Erhöht', 'level.fever': 'Fieber', 'level.high': 'Hohes Fieber',
  'med.title': 'Medikamente', 'med.empty': 'Keine Gabe in diesem Zeitraum.', 'med.lastGiven': 'Vor {{elapsed}} gegeben', 'med.at': 'um {{time}}',
  'med.doses24h': '{{count}}× in 24 Std.', 'med.hint': 'Nur zur Orientierung: Abstände und Höchstmengen bitte immer laut Kinderarzt bzw. Packungsbeilage beachten. Lotti gibt keine Dosierempfehlung.',
  'med.kind.paracetamol': 'Paracetamol', 'med.kind.ibuprofen': 'Ibuprofen', 'med.kind.nasal_drops': 'Nasentropfen', 'med.kind.other': 'Sonstiges',
  'med.suppository': 'Zäpfchen (aus Windel-Eintrag)',
  'unit.mg': 'mg', 'unit.ml': 'ml', 'unit.drops': 'Tropfen', 'unit.puffs': 'Hübe', 'unit.pieces': 'Stück',
  'symptom.title': 'Symptome & Verlauf', 'symptom.empty': 'Noch keine Symptome notiert.',
  'symptom.cough': 'Husten', 'symptom.runny_nose': 'Schnupfen', 'symptom.sore_throat': 'Halsschmerzen', 'symptom.ear_pain': 'Ohrenschmerzen',
  'symptom.rash': 'Ausschlag', 'symptom.vomiting': 'Erbrechen', 'symptom.diarrhea': 'Durchfall', 'symptom.no_appetite': 'Appetitlos',
  'symptom.lethargic': 'Schlapp', 'symptom.breathing': 'Atembeschwerden', 'symptom.teething': 'Zahnen',
  'timeline.title': 'Verlauf', 'timeline.empty': 'Noch keine Einträge.',
  'site.rectal': 'Po (rektal)', 'site.ear': 'Ohr', 'site.oral': 'Mund', 'site.axillary': 'Achsel', 'site.forehead': 'Stirn',
  'entry.sheet.temperature': 'Temperatur eintragen', 'entry.sheet.medication': 'Medikament eintragen', 'entry.sheet.symptom': 'Symptome eintragen',
  'entry.sheet.edit': 'Eintrag bearbeiten', 'entry.field.time': 'Zeitpunkt', 'entry.field.temperature': 'Temperatur (°C)', 'entry.field.temperaturePlaceholder': 'z. B. 38,4',
  'entry.field.site': 'Messort (optional)', 'entry.field.medication': 'Medikament / Wirkstoff', 'entry.field.medicationName': 'Name', 'entry.field.medicationNamePlaceholder': 'z. B. Präparat oder Wirkstoff',
  'entry.field.dose': 'Dosis (optional)', 'entry.field.dosePlaceholder': 'Menge', 'entry.field.symptoms': 'Symptome',
  'entry.field.notes': 'Notiz', 'entry.field.notesPlaceholder': 'Optional: Beobachtungen, Trinkmenge, Schlaf …',
  'entry.delete.title': 'Eintrag löschen?', 'entry.delete.body': 'Der Eintrag wird für alle Familienmitglieder gelöscht.',
  'entry.readOnlyDiaper': 'Dieser Wert stammt aus einem Windel-Eintrag und kann dort bearbeitet werden.',
  'validation.invalidTime': 'Bitte gib einen gültigen Zeitpunkt an.', 'validation.futureTime': 'Der Zeitpunkt darf nicht in der Zukunft liegen.',
  'validation.invalidTemperature': 'Bitte gib eine Temperatur zwischen 34,0 und 43,5 °C ein.', 'validation.missingMedication': 'Bitte wähle ein Medikament.',
  'validation.missingMedicationName': 'Bitte gib den Namen des Medikaments an.', 'validation.invalidDose': 'Bitte gib eine gültige Dosis mit Einheit an.',
  'validation.missingSymptoms': 'Bitte wähle mindestens ein Symptom oder schreibe eine Notiz.', 'validation.missingTitle': 'Bitte gib einen Titel ein.',
  'validation.endBeforeStart': 'Das Ende darf nicht vor dem Beginn liegen.',
  'action.export': 'Kinderarzt-Übergabe (PDF)', 'action.askDoctor': 'Als Frage für den Kinderarzt merken',
  'doctorDraft.episode': 'Zu „{{title}}“ seit {{date}}: Höchste Temperatur {{max}}. ', 'doctorDraft.symptoms': 'Symptome: {{symptoms}}. ', 'doctorDraft.question': 'Frage: ',
  'doctorDraft.checkup': 'Zur {{label}}: ',
  'alert.loadFailed': 'Die Gesundheitsdaten konnten nicht geladen werden.', 'alert.saveFailed': 'Der Eintrag konnte nicht gespeichert werden.',
  'alert.deleteFailed': 'Der Eintrag konnte nicht gelöscht werden.', 'alert.exportFailed': 'Die Zusammenfassung konnte nicht erstellt werden.',
  'alert.shareUnavailableTitle': 'Teilen nicht verfügbar', 'alert.shareUnavailable': 'Auf diesem Gerät kann die PDF-Datei nicht geteilt werden.',
  'alert.pdfLockedTitle': 'PDF-Export im Abo', 'alert.pdfLocked': 'Die Kinderarzt-Übergabe als PDF ist in Lotti Lite nicht enthalten.',
  'alert.plannerLockedTitle': 'Planer im Abo', 'alert.plannerLocked': 'Der Planer ist in deinem aktuellen Tarif nicht enthalten.',
  'alert.plannerAddedTitle': 'Im Planer eingetragen', 'alert.plannerAdded': '{{label}} wurde für den {{date}} um {{time}} Uhr eingetragen. Du kannst den Termin im Planer anpassen.',
  'alert.plannerFailed': 'Der Termin konnte nicht im Planer angelegt werden.',
  'checkups.title': 'U-Untersuchungen', 'checkups.subtitle': 'Aus dem Geburtsdatum berechnet', 'checkups.noBirthDate': 'Für die U-Untersuchungen wird das Geburtsdatum des Kindes benötigt. Du kannst es im Profil deines Babys eintragen.',
  'checkups.next': 'Als Nächstes', 'checkups.window': 'Empfohlen: {{from}} – {{to}}', 'checkups.tolerance': 'Möglich bis {{date}}',
  'checkups.doneOn': 'Erledigt am {{date}}', 'checkups.markDone': 'Abhaken', 'checkups.toPlanner': 'In Planer übernehmen', 'checkups.askDoctor': 'Frage notieren',
  'checkups.showJ1': 'J1 (Jugenduntersuchung) anzeigen', 'checkups.vaccinationHint': 'Gelbes Heft und Impfpass mitnehmen – den Impfstatus bespricht eure Kinderarztpraxis bei jeder U.',
  'checkups.source': 'Zeitfenster nach der Kinder-Richtlinie (Gelbes Heft). Maßgeblich sind das Gelbe Heft und eure Kinderarztpraxis.',
  'checkups.sheet.title': '{{label}} bearbeiten', 'checkups.sheet.subtitle': 'Datum und Notizen', 'checkups.field.completed': 'Erledigt',
  'checkups.field.date': 'Datum der Untersuchung', 'checkups.field.notes': 'Notizen', 'checkups.field.notesPlaceholder': 'z. B. Gewicht, Größe, Hinweise der Ärztin',
  'checkups.plannerTitle': '{{label}} – {{name}}',
  'status.done': 'Erledigt', 'status.due': 'Jetzt fällig', 'status.upcoming': 'Anstehend', 'status.overdue': 'Überfällig', 'status.missed': 'Nicht abgehakt',
  'elapsed.minutes': '{{m}} Min.', 'elapsed.hours': '{{h}} Std.', 'elapsed.hoursMinutes': '{{h}} Std. {{m}} Min.', 'elapsed.days': '{{d}} Tg.', 'elapsed.now': 'gerade eben',
  'report.title': 'Kinderarzt-Übergabe', 'report.child': 'Kind', 'report.born': 'geb. {{date}}', 'report.created': 'Erstellt am {{date}}',
  'report.episode': 'Episode', 'report.period': 'Zeitraum', 'report.ongoing': 'laufend', 'report.notes': 'Notizen', 'report.fever': 'Temperaturverlauf',
  'report.medication': 'Medikamentengaben', 'report.symptoms': 'Symptome', 'report.openQuestions': 'Offene Fragen an den Kinderarzt', 'report.none': '–',
  'report.time': 'Zeit', 'report.value': 'Wert', 'report.site': 'Messort', 'report.dose': 'Dosis', 'report.note': 'Notiz',
  'report.footer': 'Erstellt mit Lotti Baby aus Angaben der Eltern. Keine ärztliche Dokumentation; ersetzt keine ärztliche Untersuchung.',
  'report.dialogTitle': 'Kinderarzt-Übergabe teilen',
  'hero.currentTemp': 'Aktuell', 'hero.lastMed': 'Letzte Gabe', 'hero.symptoms': 'Symptome', 'hero.noValue': '–', 'hero.dayPill': 'Tag {{day}}',
  'episode.none.short': 'Starte ihn, wenn dein Kind krank ist – alles landet gesammelt für den Kinderarzt.',
  'timeline.showAll': 'Alle anzeigen ({{count}})', 'timeline.showLess': 'Weniger anzeigen', 'day.today': 'Heute', 'day.yesterday': 'Gestern',
  'action.exportShort': 'PDF für den Kinderarzt', 'action.askDoctorShort': 'Frage merken',
  'checkups.progress': '{{done}} von {{total}} erledigt', 'checkups.earlier': 'Frühere Untersuchungen ({{count}})', 'checkups.hideEarlier': 'Frühere ausblenden',
  'checkups.all': 'Alle Untersuchungen', 'checkups.schedule': 'Termin planen', 'checkups.allDone': 'Alle Untersuchungen erledigt 🎉',
  'tile.temperature': 'Temperatur', 'tile.medication': 'Letzte Gabe', 'tile.symptom': 'Symptome',
  'home.banner.title': 'Krankheits-Modus aktiv', 'home.banner.body': '{{title}} · Tag {{day}}', 'home.banner.lastFever': 'zuletzt {{temp}}',
} as const;

export type BabyHealthTranslationKey = keyof typeof de;
type Catalog = Record<BabyHealthTranslationKey, string>;

const en: Catalog = {
  'common.error': 'Error', 'common.cancel': 'Cancel', 'common.delete': 'Delete', 'common.save': 'Save',
  'common.later': 'Later', 'common.viewPlans': 'View plans', 'common.edit': 'Edit',
  'screen.title': 'Health', 'screen.subtitleActive': 'Illness mode active', 'screen.previewSubtitle': 'Preview mode: view only',
  'tab.illness': 'Illness & fever', 'tab.checkups': 'Check-ups',
  'disclaimer.title': 'Important',
  'disclaimer.body': 'Lotti does not replace medical advice. If you notice warning signs (e.g. difficulty breathing, unusual drowsiness, refusing to drink, a seizure, a rash that does not fade under pressure) or feel unsure, contact your pediatrician, the out-of-hours medical service or emergency services right away.',
  'warning.infantFever': 'Your baby is younger than 3 months and had a temperature of 38.0 °C or higher. Please have this checked by a doctor right away.',
  'warning.veryHighFever': 'A temperature of 40 °C or higher was recorded. Please seek medical advice.',
  'noBaby': 'Please select a child first.',
  'episode.none.title': 'Illness mode is off', 'episode.none.body': 'Start illness mode when your child is sick. Fever, medication and symptoms are then collected in one episode – ideal for the pediatrician.',
  'episode.start': 'Start illness mode', 'episode.end': 'End illness mode', 'episode.activeSince': 'Active since {{date}} · day {{day}}',
  'episode.endedRange': '{{from}} – {{to}}', 'episode.past': 'Past episodes', 'episode.showAll': 'Show all', 'episode.viewing': 'Viewing: {{title}}',
  'episode.backToCurrent': 'Back to current view', 'episode.last7days': 'Last 7 days',
  'episode.sheet.new': 'Start illness mode', 'episode.sheet.edit': 'Edit episode', 'episode.sheet.subtitle': 'Title, reason and start',
  'episode.field.title': 'Title', 'episode.field.titlePlaceholder': 'e.g. Fever / infection', 'episode.field.category': 'Reason',
  'episode.field.start': 'Start', 'episode.field.end': 'End', 'episode.field.notes': 'Notes', 'episode.field.notesPlaceholder': 'Optional: course, contact with sick people, daycare …',
  'episode.category.fever': 'Fever', 'episode.category.infection': 'Infection', 'episode.category.cold': 'Cold', 'episode.category.gastro': 'Stomach bug', 'episode.category.other': 'Other',
  'episode.endConfirm.title': 'End illness mode?', 'episode.endConfirm.body': 'The episode stays saved and can still be exported.',
  'episode.delete.title': 'Delete episode?', 'episode.delete.body': 'The episode will be deleted. Readings and medication stay saved.',
  'episode.alreadyActive': 'Illness mode is already active for this child.',
  'quick.temperature': 'Take temperature', 'quick.medication': 'Medication', 'quick.symptom': 'Symptoms',
  'fever.title': 'Fever chart', 'fever.empty': 'No temperature recorded in this period.', 'fever.latest': 'Latest', 'fever.max': 'Highest', 'fever.count': 'Readings',
  'fever.legend': 'Dashed: 38.0 °C', 'fever.fromDiaper': 'from diaper entry',
  'level.normal': 'Normal', 'level.elevated': 'Elevated', 'level.fever': 'Fever', 'level.high': 'High fever',
  'med.title': 'Medication', 'med.empty': 'No doses in this period.', 'med.lastGiven': 'Given {{elapsed}} ago', 'med.at': 'at {{time}}',
  'med.doses24h': '{{count}}× in 24 h', 'med.hint': 'For orientation only: always follow your pediatrician or the package leaflet for intervals and maximum amounts. Lotti does not give dosing advice.',
  'med.kind.paracetamol': 'Paracetamol (acetaminophen)', 'med.kind.ibuprofen': 'Ibuprofen', 'med.kind.nasal_drops': 'Nasal drops', 'med.kind.other': 'Other',
  'med.suppository': 'Suppository (from diaper entry)',
  'unit.mg': 'mg', 'unit.ml': 'ml', 'unit.drops': 'drops', 'unit.puffs': 'puffs', 'unit.pieces': 'pcs',
  'symptom.title': 'Symptoms & course', 'symptom.empty': 'No symptoms noted yet.',
  'symptom.cough': 'Cough', 'symptom.runny_nose': 'Runny nose', 'symptom.sore_throat': 'Sore throat', 'symptom.ear_pain': 'Earache',
  'symptom.rash': 'Rash', 'symptom.vomiting': 'Vomiting', 'symptom.diarrhea': 'Diarrhea', 'symptom.no_appetite': 'No appetite',
  'symptom.lethargic': 'Listless', 'symptom.breathing': 'Breathing problems', 'symptom.teething': 'Teething',
  'timeline.title': 'Timeline', 'timeline.empty': 'No entries yet.',
  'site.rectal': 'Rectal', 'site.ear': 'Ear', 'site.oral': 'Mouth', 'site.axillary': 'Armpit', 'site.forehead': 'Forehead',
  'entry.sheet.temperature': 'Record temperature', 'entry.sheet.medication': 'Record medication', 'entry.sheet.symptom': 'Record symptoms',
  'entry.sheet.edit': 'Edit entry', 'entry.field.time': 'Time', 'entry.field.temperature': 'Temperature (°C)', 'entry.field.temperaturePlaceholder': 'e.g. 38.4',
  'entry.field.site': 'Measured at (optional)', 'entry.field.medication': 'Medication / active ingredient', 'entry.field.medicationName': 'Name', 'entry.field.medicationNamePlaceholder': 'e.g. product or ingredient',
  'entry.field.dose': 'Dose (optional)', 'entry.field.dosePlaceholder': 'Amount', 'entry.field.symptoms': 'Symptoms',
  'entry.field.notes': 'Note', 'entry.field.notesPlaceholder': 'Optional: observations, fluids, sleep …',
  'entry.delete.title': 'Delete entry?', 'entry.delete.body': 'The entry will be deleted for all family members.',
  'entry.readOnlyDiaper': 'This value comes from a diaper entry and can be edited there.',
  'validation.invalidTime': 'Please enter a valid time.', 'validation.futureTime': 'The time cannot be in the future.',
  'validation.invalidTemperature': 'Please enter a temperature between 34.0 and 43.5 °C.', 'validation.missingMedication': 'Please choose a medication.',
  'validation.missingMedicationName': 'Please enter the name of the medication.', 'validation.invalidDose': 'Please enter a valid dose with unit.',
  'validation.missingSymptoms': 'Please choose at least one symptom or write a note.', 'validation.missingTitle': 'Please enter a title.',
  'validation.endBeforeStart': 'The end cannot be before the start.',
  'action.export': 'Pediatrician summary (PDF)', 'action.askDoctor': 'Save as question for the pediatrician',
  'doctorDraft.episode': 'About "{{title}}" since {{date}}: highest temperature {{max}}. ', 'doctorDraft.symptoms': 'Symptoms: {{symptoms}}. ', 'doctorDraft.question': 'Question: ',
  'doctorDraft.checkup': 'For the {{label}}: ',
  'alert.loadFailed': 'Health data could not be loaded.', 'alert.saveFailed': 'The entry could not be saved.',
  'alert.deleteFailed': 'The entry could not be deleted.', 'alert.exportFailed': 'The summary could not be created.',
  'alert.shareUnavailableTitle': 'Sharing unavailable', 'alert.shareUnavailable': 'The PDF cannot be shared on this device.',
  'alert.pdfLockedTitle': 'PDF export with a subscription', 'alert.pdfLocked': 'The pediatrician PDF is not included in Lotti Lite.',
  'alert.plannerLockedTitle': 'Planner with a subscription', 'alert.plannerLocked': 'The planner is not included in your current plan.',
  'alert.plannerAddedTitle': 'Added to planner', 'alert.plannerAdded': '{{label}} was added for {{date}} at {{time}}. You can adjust the appointment in the planner.',
  'alert.plannerFailed': 'The appointment could not be added to the planner.',
  'checkups.title': 'Check-ups (U exams)', 'checkups.subtitle': 'Calculated from the date of birth', 'checkups.noBirthDate': 'The child’s date of birth is needed for the check-ups. You can add it in your baby’s profile.',
  'checkups.next': 'Next up', 'checkups.window': 'Recommended: {{from}} – {{to}}', 'checkups.tolerance': 'Possible until {{date}}',
  'checkups.doneOn': 'Done on {{date}}', 'checkups.markDone': 'Mark done', 'checkups.toPlanner': 'Add to planner', 'checkups.askDoctor': 'Note a question',
  'checkups.showJ1': 'Show J1 (adolescent check-up)', 'checkups.vaccinationHint': 'Bring the yellow check-up booklet and vaccination record – your pediatrician reviews vaccinations at every check-up.',
  'checkups.source': 'Time windows based on the German child health guideline (yellow booklet). The booklet and your pediatric practice are authoritative.',
  'checkups.sheet.title': 'Edit {{label}}', 'checkups.sheet.subtitle': 'Date and notes', 'checkups.field.completed': 'Done',
  'checkups.field.date': 'Date of check-up', 'checkups.field.notes': 'Notes', 'checkups.field.notesPlaceholder': 'e.g. weight, height, doctor’s notes',
  'checkups.plannerTitle': '{{label}} – {{name}}',
  'status.done': 'Done', 'status.due': 'Due now', 'status.upcoming': 'Upcoming', 'status.overdue': 'Overdue', 'status.missed': 'Not checked off',
  'elapsed.minutes': '{{m}} min', 'elapsed.hours': '{{h}} h', 'elapsed.hoursMinutes': '{{h}} h {{m}} min', 'elapsed.days': '{{d}} d', 'elapsed.now': 'just now',
  'report.title': 'Pediatrician summary', 'report.child': 'Child', 'report.born': 'born {{date}}', 'report.created': 'Created on {{date}}',
  'report.episode': 'Episode', 'report.period': 'Period', 'report.ongoing': 'ongoing', 'report.notes': 'Notes', 'report.fever': 'Temperature readings',
  'report.medication': 'Medication given', 'report.symptoms': 'Symptoms', 'report.openQuestions': 'Open questions for the pediatrician', 'report.none': '–',
  'report.time': 'Time', 'report.value': 'Value', 'report.site': 'Site', 'report.dose': 'Dose', 'report.note': 'Note',
  'report.footer': 'Created with Lotti Baby from information provided by the parents. Not a medical record; does not replace a medical examination.',
  'report.dialogTitle': 'Share pediatrician summary',
  'hero.currentTemp': 'Current', 'hero.lastMed': 'Last dose', 'hero.symptoms': 'Symptoms', 'hero.noValue': '–', 'hero.dayPill': 'Day {{day}}',
  'episode.none.short': 'Start it when your child is sick – everything is collected for the pediatrician.',
  'timeline.showAll': 'Show all ({{count}})', 'timeline.showLess': 'Show less', 'day.today': 'Today', 'day.yesterday': 'Yesterday',
  'action.exportShort': 'PDF for the pediatrician', 'action.askDoctorShort': 'Save question',
  'checkups.progress': '{{done}} of {{total}} done', 'checkups.earlier': 'Earlier check-ups ({{count}})', 'checkups.hideEarlier': 'Hide earlier',
  'checkups.all': 'All check-ups', 'checkups.schedule': 'Schedule', 'checkups.allDone': 'All check-ups done 🎉',
  'tile.temperature': 'Temperature', 'tile.medication': 'Last dose', 'tile.symptom': 'Symptoms',
  'home.banner.title': 'Illness mode active', 'home.banner.body': '{{title}} · day {{day}}', 'home.banner.lastFever': 'latest {{temp}}',
};

const es: Catalog = {
  'common.error': 'Error', 'common.cancel': 'Cancelar', 'common.delete': 'Eliminar', 'common.save': 'Guardar',
  'common.later': 'Más tarde', 'common.viewPlans': 'Ver planes', 'common.edit': 'Editar',
  'screen.title': 'Salud', 'screen.subtitleActive': 'Modo enfermedad activo', 'screen.previewSubtitle': 'Modo vista previa: solo ver',
  'tab.illness': 'Enfermedad y fiebre', 'tab.checkups': 'Revisiones',
  'disclaimer.title': 'Aviso importante',
  'disclaimer.body': 'Lotti no sustituye el consejo médico. Ante signos de alarma (p. ej. dificultad para respirar, apatía, rechazo a beber, convulsiones, manchas que no desaparecen al presionar) o si tienes dudas, contacta de inmediato con tu pediatra, el servicio médico de urgencias o el 112.',
  'warning.infantFever': 'Tu bebé tiene menos de 3 meses y ha tenido 38,0 °C o más. Haz que lo revise un médico de inmediato.',
  'warning.veryHighFever': 'Se han medido 40 °C o más. Busca consejo médico.',
  'noBaby': 'Primero elige un niño.',
  'episode.none.title': 'Modo enfermedad desactivado', 'episode.none.body': 'Activa el modo enfermedad cuando tu hijo esté enfermo. La fiebre, los medicamentos y los síntomas se reúnen en un episodio, ideal para el pediatra.',
  'episode.start': 'Activar modo enfermedad', 'episode.end': 'Finalizar modo enfermedad', 'episode.activeSince': 'Activo desde {{date}} · día {{day}}',
  'episode.endedRange': '{{from}} – {{to}}', 'episode.past': 'Episodios anteriores', 'episode.showAll': 'Ver todos', 'episode.viewing': 'Vista: {{title}}',
  'episode.backToCurrent': 'Volver a la vista actual', 'episode.last7days': 'Últimos 7 días',
  'episode.sheet.new': 'Activar modo enfermedad', 'episode.sheet.edit': 'Editar episodio', 'episode.sheet.subtitle': 'Título, motivo e inicio',
  'episode.field.title': 'Título', 'episode.field.titlePlaceholder': 'p. ej. Fiebre / infección', 'episode.field.category': 'Motivo',
  'episode.field.start': 'Inicio', 'episode.field.end': 'Fin', 'episode.field.notes': 'Notas', 'episode.field.notesPlaceholder': 'Opcional: evolución, contacto con enfermos, guardería …',
  'episode.category.fever': 'Fiebre', 'episode.category.infection': 'Infección', 'episode.category.cold': 'Resfriado', 'episode.category.gastro': 'Gastroenteritis', 'episode.category.other': 'Otro',
  'episode.endConfirm.title': '¿Finalizar el modo enfermedad?', 'episode.endConfirm.body': 'El episodio se conserva y se puede seguir exportando.',
  'episode.delete.title': '¿Eliminar episodio?', 'episode.delete.body': 'Se eliminará el episodio. Las mediciones y los medicamentos se conservan.',
  'episode.alreadyActive': 'Ya hay un modo enfermedad activo para este niño.',
  'quick.temperature': 'Medir fiebre', 'quick.medication': 'Medicamento', 'quick.symptom': 'Síntomas',
  'fever.title': 'Curva de fiebre', 'fever.empty': 'No hay temperaturas en este periodo.', 'fever.latest': 'Última', 'fever.max': 'Máxima', 'fever.count': 'Mediciones',
  'fever.legend': 'Discontinua: 38,0 °C', 'fever.fromDiaper': 'de un registro de pañal',
  'level.normal': 'Normal', 'level.elevated': 'Elevada', 'level.fever': 'Fiebre', 'level.high': 'Fiebre alta',
  'med.title': 'Medicamentos', 'med.empty': 'Ninguna toma en este periodo.', 'med.lastGiven': 'Dado hace {{elapsed}}', 'med.at': 'a las {{time}}',
  'med.doses24h': '{{count}}× en 24 h', 'med.hint': 'Solo orientativo: respeta siempre los intervalos y las cantidades máximas indicados por tu pediatra o el prospecto. Lotti no da recomendaciones de dosis.',
  'med.kind.paracetamol': 'Paracetamol', 'med.kind.ibuprofen': 'Ibuprofeno', 'med.kind.nasal_drops': 'Gotas nasales', 'med.kind.other': 'Otro',
  'med.suppository': 'Supositorio (de un registro de pañal)',
  'unit.mg': 'mg', 'unit.ml': 'ml', 'unit.drops': 'gotas', 'unit.puffs': 'pulsaciones', 'unit.pieces': 'uds.',
  'symptom.title': 'Síntomas y evolución', 'symptom.empty': 'Aún no hay síntomas anotados.',
  'symptom.cough': 'Tos', 'symptom.runny_nose': 'Mocos', 'symptom.sore_throat': 'Dolor de garganta', 'symptom.ear_pain': 'Dolor de oído',
  'symptom.rash': 'Erupción', 'symptom.vomiting': 'Vómitos', 'symptom.diarrhea': 'Diarrea', 'symptom.no_appetite': 'Sin apetito',
  'symptom.lethargic': 'Decaído', 'symptom.breathing': 'Dificultad respiratoria', 'symptom.teething': 'Dentición',
  'timeline.title': 'Evolución', 'timeline.empty': 'Aún no hay registros.',
  'site.rectal': 'Rectal', 'site.ear': 'Oído', 'site.oral': 'Boca', 'site.axillary': 'Axila', 'site.forehead': 'Frente',
  'entry.sheet.temperature': 'Registrar temperatura', 'entry.sheet.medication': 'Registrar medicamento', 'entry.sheet.symptom': 'Registrar síntomas',
  'entry.sheet.edit': 'Editar registro', 'entry.field.time': 'Momento', 'entry.field.temperature': 'Temperatura (°C)', 'entry.field.temperaturePlaceholder': 'p. ej. 38,4',
  'entry.field.site': 'Lugar de medición (opcional)', 'entry.field.medication': 'Medicamento / principio activo', 'entry.field.medicationName': 'Nombre', 'entry.field.medicationNamePlaceholder': 'p. ej. producto o principio activo',
  'entry.field.dose': 'Dosis (opcional)', 'entry.field.dosePlaceholder': 'Cantidad', 'entry.field.symptoms': 'Síntomas',
  'entry.field.notes': 'Nota', 'entry.field.notesPlaceholder': 'Opcional: observaciones, líquidos, sueño …',
  'entry.delete.title': '¿Eliminar registro?', 'entry.delete.body': 'El registro se eliminará para todos los miembros de la familia.',
  'entry.readOnlyDiaper': 'Este valor procede de un registro de pañal y puede editarse allí.',
  'validation.invalidTime': 'Indica un momento válido.', 'validation.futureTime': 'El momento no puede estar en el futuro.',
  'validation.invalidTemperature': 'Introduce una temperatura entre 34,0 y 43,5 °C.', 'validation.missingMedication': 'Elige un medicamento.',
  'validation.missingMedicationName': 'Indica el nombre del medicamento.', 'validation.invalidDose': 'Introduce una dosis válida con unidad.',
  'validation.missingSymptoms': 'Elige al menos un síntoma o escribe una nota.', 'validation.missingTitle': 'Introduce un título.',
  'validation.endBeforeStart': 'El fin no puede ser anterior al inicio.',
  'action.export': 'Resumen para el pediatra (PDF)', 'action.askDoctor': 'Guardar como pregunta para el pediatra',
  'doctorDraft.episode': 'Sobre «{{title}}» desde {{date}}: temperatura máxima {{max}}. ', 'doctorDraft.symptoms': 'Síntomas: {{symptoms}}. ', 'doctorDraft.question': 'Pregunta: ',
  'doctorDraft.checkup': 'Para la {{label}}: ',
  'alert.loadFailed': 'No se pudieron cargar los datos de salud.', 'alert.saveFailed': 'No se pudo guardar el registro.',
  'alert.deleteFailed': 'No se pudo eliminar el registro.', 'alert.exportFailed': 'No se pudo crear el resumen.',
  'alert.shareUnavailableTitle': 'No se puede compartir', 'alert.shareUnavailable': 'En este dispositivo no se puede compartir el PDF.',
  'alert.pdfLockedTitle': 'Exportar PDF con suscripción', 'alert.pdfLocked': 'El PDF para el pediatra no está incluido en Lotti Lite.',
  'alert.plannerLockedTitle': 'Planificador con suscripción', 'alert.plannerLocked': 'El planificador no está incluido en tu plan actual.',
  'alert.plannerAddedTitle': 'Añadido al planificador', 'alert.plannerAdded': '{{label}} se ha añadido para el {{date}} a las {{time}}. Puedes ajustar la cita en el planificador.',
  'alert.plannerFailed': 'No se pudo crear la cita en el planificador.',
  'checkups.title': 'Revisiones (U)', 'checkups.subtitle': 'Calculadas a partir de la fecha de nacimiento', 'checkups.noBirthDate': 'Para las revisiones se necesita la fecha de nacimiento. Puedes añadirla en el perfil de tu bebé.',
  'checkups.next': 'Próxima', 'checkups.window': 'Recomendado: {{from}} – {{to}}', 'checkups.tolerance': 'Posible hasta {{date}}',
  'checkups.doneOn': 'Hecha el {{date}}', 'checkups.markDone': 'Marcar como hecha', 'checkups.toPlanner': 'Añadir al planificador', 'checkups.askDoctor': 'Anotar pregunta',
  'checkups.showJ1': 'Mostrar J1 (revisión juvenil)', 'checkups.vaccinationHint': 'Lleva la cartilla de revisiones y la de vacunación: tu pediatra revisa las vacunas en cada revisión.',
  'checkups.source': 'Plazos según la normativa alemana de salud infantil (cartilla amarilla). La cartilla y tu consulta pediátrica son la referencia.',
  'checkups.sheet.title': 'Editar {{label}}', 'checkups.sheet.subtitle': 'Fecha y notas', 'checkups.field.completed': 'Hecha',
  'checkups.field.date': 'Fecha de la revisión', 'checkups.field.notes': 'Notas', 'checkups.field.notesPlaceholder': 'p. ej. peso, talla, indicaciones de la médica',
  'checkups.plannerTitle': '{{label}} – {{name}}',
  'status.done': 'Hecha', 'status.due': 'Toca ahora', 'status.upcoming': 'Próximamente', 'status.overdue': 'Atrasada', 'status.missed': 'Sin marcar',
  'elapsed.minutes': '{{m}} min', 'elapsed.hours': '{{h}} h', 'elapsed.hoursMinutes': '{{h}} h {{m}} min', 'elapsed.days': '{{d}} d', 'elapsed.now': 'ahora mismo',
  'report.title': 'Resumen para el pediatra', 'report.child': 'Niño/a', 'report.born': 'nac. {{date}}', 'report.created': 'Creado el {{date}}',
  'report.episode': 'Episodio', 'report.period': 'Periodo', 'report.ongoing': 'en curso', 'report.notes': 'Notas', 'report.fever': 'Evolución de la temperatura',
  'report.medication': 'Medicamentos administrados', 'report.symptoms': 'Síntomas', 'report.openQuestions': 'Preguntas pendientes para el pediatra', 'report.none': '–',
  'report.time': 'Hora', 'report.value': 'Valor', 'report.site': 'Lugar', 'report.dose': 'Dosis', 'report.note': 'Nota',
  'report.footer': 'Creado con Lotti Baby a partir de datos de los padres. No es un documento médico; no sustituye una exploración médica.',
  'report.dialogTitle': 'Compartir resumen para el pediatra',
  'hero.currentTemp': 'Actual', 'hero.lastMed': 'Última toma', 'hero.symptoms': 'Síntomas', 'hero.noValue': '–', 'hero.dayPill': 'Día {{day}}',
  'episode.none.short': 'Actívalo cuando tu hijo esté enfermo: todo se reúne para el pediatra.',
  'timeline.showAll': 'Ver todo ({{count}})', 'timeline.showLess': 'Ver menos', 'day.today': 'Hoy', 'day.yesterday': 'Ayer',
  'action.exportShort': 'PDF para el pediatra', 'action.askDoctorShort': 'Guardar pregunta',
  'checkups.progress': '{{done}} de {{total}} hechas', 'checkups.earlier': 'Revisiones anteriores ({{count}})', 'checkups.hideEarlier': 'Ocultar anteriores',
  'checkups.all': 'Todas las revisiones', 'checkups.schedule': 'Programar cita', 'checkups.allDone': 'Todas las revisiones hechas 🎉',
  'tile.temperature': 'Temperatura', 'tile.medication': 'Última toma', 'tile.symptom': 'Síntomas',
  'home.banner.title': 'Modo enfermedad activo', 'home.banner.body': '{{title}} · día {{day}}', 'home.banner.lastFever': 'última {{temp}}',
};

export const BABY_HEALTH_TRANSLATIONS: Record<BabyHealthLocale, Catalog> = { de, en, es };

export const translateBabyHealth = (
  locale: BabyHealthLocale,
  key: BabyHealthTranslationKey,
  params?: Record<string, string | number>,
): string => {
  const template = BABY_HEALTH_TRANSLATIONS[locale]?.[key] ?? de[key];
  if (!params) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (match, name: string) =>
    params[name] === undefined ? match : String(params[name]));
};

export const createBabyHealthTranslator = (locale: BabyHealthLocale) =>
  (key: BabyHealthTranslationKey, params?: Record<string, string | number>) => translateBabyHealth(locale, key, params);

export type BabyHealthTranslator = ReturnType<typeof createBabyHealthTranslator>;

export const symptomLabel = (t: BabyHealthTranslator, symptom: HealthSymptom) =>
  t(`symptom.${symptom}` as BabyHealthTranslationKey);
export const medicationKindLabel = (t: BabyHealthTranslator, kind: MedicationKind) =>
  t(`med.kind.${kind}` as BabyHealthTranslationKey);
export const doseUnitLabel = (t: BabyHealthTranslator, unit: DoseUnit) => t(`unit.${unit}` as BabyHealthTranslationKey);
export const siteLabel = (t: BabyHealthTranslator, site: MeasurementSite) => t(`site.${site}` as BabyHealthTranslationKey);
export const categoryLabel = (t: BabyHealthTranslator, category: EpisodeCategory) =>
  t(`episode.category.${category}` as BabyHealthTranslationKey);
export const levelLabel = (t: BabyHealthTranslator, level: TemperatureLevel) => t(`level.${level}` as BabyHealthTranslationKey);
export const checkupStatusLabel = (t: BabyHealthTranslator, status: CheckupStatus) =>
  t(`status.${status}` as BabyHealthTranslationKey);
export const validationMessage = (t: BabyHealthTranslator, error: HealthValidationError) =>
  t(`validation.${error}` as BabyHealthTranslationKey);

// ---------------------------------------------------------------------------
// Formatter
// ---------------------------------------------------------------------------

export const formatElapsed = (t: BabyHealthTranslator, minutes: number): string => {
  const safe = Math.max(0, Math.floor(minutes));
  if (safe < 1) return t('elapsed.now');
  if (safe < 60) return t('elapsed.minutes', { m: safe });
  const hours = Math.floor(safe / 60);
  if (hours >= 48) return t('elapsed.days', { d: Math.floor(hours / 24) });
  const rest = safe % 60;
  return rest === 0 ? t('elapsed.hours', { h: hours }) : t('elapsed.hoursMinutes', { h: hours, m: rest });
};

export const formatTemperature = (celsius: number, localeTag: string) =>
  `${new Intl.NumberFormat(localeTag, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(celsius)} °C`;

export const formatDose = (t: BabyHealthTranslator, amount: number | null, unit: DoseUnit | null, localeTag: string) => {
  if (amount === null || !unit) return null;
  return `${new Intl.NumberFormat(localeTag, { maximumFractionDigits: 2 }).format(amount)} ${doseUnitLabel(t, unit)}`;
};

export const formatDateShort = (value: string | Date, localeTag: string) =>
  new Intl.DateTimeFormat(localeTag, { day: '2-digit', month: '2-digit', year: 'numeric' })
    .format(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? new Date(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10)), 12)
      : new Date(value));

export const formatTime = (value: string | Date, localeTag: string) =>
  new Intl.DateTimeFormat(localeTag, { hour: '2-digit', minute: '2-digit' }).format(new Date(value));

export const formatDateTime = (value: string | Date, localeTag: string) =>
  new Intl.DateTimeFormat(localeTag, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(value));

export const medicationDisplayName = (
  t: BabyHealthTranslator,
  entry: { medicationKind: MedicationKind | null; medicationName: string | null; source?: string; fromDiaper?: boolean },
) => {
  if (entry.source === 'diaper' || entry.fromDiaper) return t('med.suppository');
  if (entry.medicationKind === 'other' || !entry.medicationKind) return entry.medicationName ?? t('med.kind.other');
  const base = medicationKindLabel(t, entry.medicationKind);
  return entry.medicationName ? `${base} (${entry.medicationName})` : base;
};
