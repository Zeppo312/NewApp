-- Optional: Kompatibilitätsspalte profiles.display_name für 1.0.25 / 1.0.23
--
-- 1.0.25 (Build 83) und 1.0.23 (JS 0adbccd7) fragen in getLinkedUsersAlternative
--   profiles?select=id,display_name,first_name,last_name&id=in.(...)
-- ab. Die Spalte gibt es live nicht -> 400 (42703), ca. 80x am Tag. Die App
-- fängt das ab und fragt erneut ohne display_name; Ergebnis für den Nutzer ist
-- gleich, es kostet nur einen Fehler und einen zweiten Roundtrip.
-- 1.0.28 fragt display_name nicht mehr ab (Commit 2455d065).
--
-- Mit dieser Spalte (immer NULL) liefert der erste Versuch Daten; die App nimmt
-- dann display_name ?? "Vorname Nachname" -> identischer Anzeigename.
--
-- Rein additiv: nullable, ohne Default -> nur Katalogänderung, kein Rewrite.
-- Keine View und keine Funktion hängt am Zeilentyp von profiles (geprüft
-- 03.12.2026). Trigger auf profiles lesen die Spalte nicht.
-- Kein Client schreibt display_name. `select *` liefert ein Feld mehr (null).

set local lock_timeout = '2s';

alter table public.profiles add column if not exists display_name text;

comment on column public.profiles.display_name is
  'Kompatibilität für App 1.0.23/1.0.25 (immer NULL). Nicht beschreiben, nicht neu verwenden.';

notify pgrst, 'reload schema';
