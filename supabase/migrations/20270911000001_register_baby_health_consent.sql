-- Gesundheit & Krankheits-Modus, Teil 2: Einwilligungs-Schutz für die neuen Tabellen.
--
-- Fieber, Medikamente, Symptome und U-Untersuchungen sind Gesundheitsdaten. Wie
-- die übrigen 44 Tabellen aus 20261001170812_data_consent_enforcement bekommen
-- baby_illness_episodes, baby_health_entries und baby_checkups:
--   * Eintrag in consent_private.protected_tables
--   * RESTRICTIVE-Policy data_consent_health (authenticated)
--   * RESTRICTIVE-Policy data_consent_no_guest (anon)
--   * Trigger data_consent_health_write
--
-- USING/WITH CHECK nutzen bewusst die row_allowed-Form aus
-- 20261005191027_optimize_consent_policy_evaluation. Sie funktioniert mit und
-- ohne 20270903000000_fast_consent_row_check und blockiert dessen Rückweg nicht
-- (der löscht die fast_*-Hilfsfunktionen). Die Tabellen werden pro Kind und
-- Zeitraum gelesen, die Zeilenzahl pro Abfrage bleibt klein.
--
-- Wichtig: consent_private.guard_self_service() prüfte bisher fest auf 44
-- Tabellen/Policies/Trigger. Mit drei neuen Tabellen würde danach jedes UPDATE
-- auf consent_private.settings mit self_service_enabled = true scheitern. Die
-- Prüfung vergleicht deshalb jetzt Register, Policies und Trigger miteinander
-- (mindestens 44). Die Deploy-Prüfskripte unter supabase/deploy/sql zählen
-- weiterhin 44 und müssen nach diesem Schritt 47 erwarten.
--
-- Ohne consent_private-Schema (z. B. lokale Projekte) ist die Migration ein No-op.
-- Voraussetzung: 20270911000000_create_baby_health_tracking.
-- Rückweg: supabase/rollback/20270911000001_register_baby_health_consent.rollback.sql
BEGIN;

SET LOCAL lock_timeout = '3s';

DO $consent$
DECLARE
  t TEXT;
BEGIN
  IF to_regclass('consent_private.protected_tables') IS NULL THEN
    RAISE NOTICE 'consent_private.protected_tables fehlt, Einwilligungs-Schutz übersprungen.';
    RETURN;
  END IF;

  IF to_regprocedure('consent_private.family_allowed(uuid,text)') IS NULL
    OR to_regprocedure('consent_private.row_allowed(jsonb)') IS NULL
    OR to_regprocedure('consent_private.is_enabled()') IS NULL
    OR to_regprocedure('consent_private.guard_health_write()') IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '55000',
      MESSAGE = 'Health-Consent abgebrochen: Einwilligungs-Funktionen fehlen.';
  END IF;

  FOREACH t IN ARRAY ARRAY['baby_illness_episodes', 'baby_health_entries', 'baby_checkups'] LOOP
    IF to_regclass(format('public.%I', t)) IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '55000',
        MESSAGE = format('Health-Consent abgebrochen: Tabelle %s fehlt (erst 20270911000000 einspielen).', t);
    END IF;

    INSERT INTO consent_private.protected_tables (table_name) VALUES (t) ON CONFLICT DO NOTHING;

    EXECUTE format('DROP POLICY IF EXISTS data_consent_health ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY data_consent_health ON public.%1$I AS RESTRICTIVE FOR ALL TO authenticated
         USING ((SELECT consent_private.family_allowed((SELECT auth.uid()))) AND consent_private.row_allowed(to_jsonb(%1$I.*)))
         WITH CHECK ((SELECT consent_private.family_allowed((SELECT auth.uid()))) AND consent_private.row_allowed(to_jsonb(%1$I.*)))',
      t);

    EXECUTE format('DROP POLICY IF EXISTS data_consent_no_guest ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY data_consent_no_guest ON public.%1$I AS RESTRICTIVE FOR ALL TO anon
         USING (NOT (SELECT consent_private.is_enabled()) AND consent_private.row_allowed(to_jsonb(%1$I.*)))
         WITH CHECK (NOT (SELECT consent_private.is_enabled()) AND consent_private.row_allowed(to_jsonb(%1$I.*)))',
      t);

    EXECUTE format('DROP TRIGGER IF EXISTS data_consent_health_write ON public.%I', t);
    EXECUTE format(
      'CREATE TRIGGER data_consent_health_write BEFORE INSERT OR UPDATE ON public.%I
         FOR EACH ROW EXECUTE FUNCTION consent_private.guard_health_write()',
      t);
  END LOOP;

  -- Self-Service-Freigabe: statt fester 44 müssen Register, Policies und Trigger
  -- übereinstimmen. Die übrigen Bedingungen bleiben unverändert.
  IF to_regprocedure('consent_private.guard_self_service()') IS NOT NULL THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION consent_private.guard_self_service()
      RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $body$
      DECLARE
        tables_count bigint := (SELECT count(*) FROM consent_private.protected_tables);
      BEGIN
        IF NEW.self_service_enabled AND (
          to_regprocedure('consent_private.enforced_for(uuid)') IS NULL OR
          tables_count < 44 OR
          (SELECT count(*) FROM pg_policy WHERE polname='data_consent_health' AND NOT polpermissive) <> tables_count OR
          (SELECT count(*) FROM pg_trigger WHERE tgname='data_consent_health_write' AND tgenabled='O') <> tables_count
        ) THEN RAISE EXCEPTION 'consent_enforcement_not_ready' USING ERRCODE='55000'; END IF;
        RETURN NEW;
      END $body$
    $fn$;
  END IF;
END
$consent$;

NOTIFY pgrst, 'reload schema';

COMMIT;
