-- Rückweg für 20270911000001_register_baby_health_consent.sql
-- Entfernt den Einwilligungs-Schutz der drei Health-Tabellen und stellt die feste
-- 44er-Prüfung in consent_private.guard_self_service() wieder her.
-- Vor 20270911000000-Rückweg ausführen.
BEGIN;
SET LOCAL lock_timeout = '3s';

DO $$
DECLARE
  t TEXT;
BEGIN
  IF to_regclass('consent_private.protected_tables') IS NULL THEN RETURN; END IF;

  FOREACH t IN ARRAY ARRAY['baby_illness_episodes', 'baby_health_entries', 'baby_checkups'] LOOP
    IF to_regclass(format('public.%I', t)) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS data_consent_health ON public.%I', t);
      EXECUTE format('DROP POLICY IF EXISTS data_consent_no_guest ON public.%I', t);
      EXECUTE format('DROP TRIGGER IF EXISTS data_consent_health_write ON public.%I', t);
    END IF;
    DELETE FROM consent_private.protected_tables WHERE table_name = t;
  END LOOP;

  IF to_regprocedure('consent_private.guard_self_service()') IS NOT NULL THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION consent_private.guard_self_service()
      RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $body$
      BEGIN
       IF NEW.self_service_enabled AND (
         to_regprocedure('consent_private.enforced_for(uuid)') IS NULL OR
         (SELECT count(*) FROM consent_private.protected_tables)<>44 OR
         (SELECT count(*) FROM pg_policy WHERE polname='data_consent_health' AND NOT polpermissive)<>44 OR
         (SELECT count(*) FROM pg_trigger WHERE tgname='data_consent_health_write' AND tgenabled='O')<>44
       ) THEN RAISE EXCEPTION 'consent_enforcement_not_ready' USING ERRCODE='55000'; END IF;
       RETURN NEW;
      END $body$
    $fn$;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
