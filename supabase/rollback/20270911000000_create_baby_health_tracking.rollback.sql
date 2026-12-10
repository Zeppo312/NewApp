-- Rückweg für 20270911000000_create_baby_health_tracking.sql
-- ACHTUNG: Löscht alle Krankheits-Episoden, Fieber-/Medikamenten-/Symptom-Einträge
-- und abgehakten U-Untersuchungen unwiderruflich. Vorher ggf. sichern.
-- Erst den Rückweg für 20270911000001 ausführen.
BEGIN;
SET LOCAL lock_timeout = '3s';

DO $$
BEGIN
  IF to_regclass('deletion_private.rules') IS NOT NULL THEN
    DELETE FROM deletion_private.rules
     WHERE schema_name = 'public'
       AND table_name IN ('baby_illness_episodes', 'baby_health_entries', 'baby_checkups');
  END IF;
  IF to_regclass('consent_private.protected_tables') IS NOT NULL
    AND EXISTS (SELECT 1 FROM consent_private.protected_tables
                 WHERE table_name IN ('baby_illness_episodes', 'baby_health_entries', 'baby_checkups')) THEN
    RAISE EXCEPTION 'Erst supabase/rollback/20270911000001_register_baby_health_consent.rollback.sql ausführen.';
  END IF;
END $$;

DROP TABLE IF EXISTS public.baby_checkups;
DROP TABLE IF EXISTS public.baby_health_entries;
DROP TABLE IF EXISTS public.baby_illness_episodes;

NOTIFY pgrst, 'reload schema';
COMMIT;
