-- Gesundheit & Krankheits-Modus, Teil 1: Tabellen und Zugriffsregeln.
--
-- Neu (rein additiv, keine bestehende Tabelle wird verändert):
--   * baby_illness_episodes  Krankheits-Episoden pro Kind (höchstens eine aktive)
--   * baby_health_entries    Temperatur, Medikamentengabe, Symptome pro Kind
--   * baby_checkups          Abgehakte U-Untersuchungen (U1–U9, U7a, J1) pro Kind
--
-- Zugriff wie bei tooth_entries/custom_activity_types: Jedes Mitglied des Babys
-- (Eltern, verknüpfte Partner über baby_members) darf lesen und schreiben.
-- Neue Zeilen nur als eigener Nutzer. baby_id und user_id sind nach dem Anlegen
-- nicht mehr änderbar (Spaltenrechte), damit lässt sich kein Eintrag in ein
-- fremdes Baby verschieben (vgl. 20270908000000_fix_rls_scope_escalations).
--
-- Die Registrierung im Einwilligungs-Schutz (consent_private.protected_tables)
-- folgt bewusst getrennt in 20270911000001, weil dort feste Zählungen angepasst
-- werden müssen.
--
-- Rückweg: supabase/rollback/20270911000000_create_baby_health_tracking.rollback.sql
BEGIN;

SET LOCAL lock_timeout = '5s';

DO $preflight$
BEGIN
  IF to_regclass('public.baby_info') IS NULL OR to_regclass('public.baby_members') IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '55000',
      MESSAGE = 'Health-Migration abgebrochen: Multi-Baby-Basistabellen fehlen.';
  END IF;
  IF to_regprocedure('public.is_baby_member(uuid)') IS NULL
    OR to_regprocedure('public.set_updated_at()') IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '55000',
      MESSAGE = 'Health-Migration abgebrochen: is_baby_member/set_updated_at fehlen.';
  END IF;
  IF to_regclass('public.baby_illness_episodes') IS NOT NULL
    OR to_regclass('public.baby_health_entries') IS NOT NULL
    OR to_regclass('public.baby_checkups') IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = '55000',
      MESSAGE = 'Health-Migration abgebrochen: unerwartete Teilinstallation erkannt.';
  END IF;
END
$preflight$;

-- ---------------------------------------------------------------------------
-- Krankheits-Episoden
-- ---------------------------------------------------------------------------
CREATE TABLE public.baby_illness_episodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  baby_id UUID NOT NULL REFERENCES public.baby_info(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (title = btrim(title) AND char_length(title) BETWEEN 1 AND 80),
  category TEXT NOT NULL DEFAULT 'other'
    CHECK (category IN ('fever', 'infection', 'cold', 'gastro', 'other')),
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ,
  notes TEXT CHECK (notes IS NULL OR char_length(notes) BETWEEN 1 AND 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT baby_illness_episodes_end_after_start CHECK (ended_at IS NULL OR ended_at >= started_at)
);

-- Höchstens ein aktiver Krankheits-Modus pro Kind.
CREATE UNIQUE INDEX baby_illness_episodes_one_active_idx
  ON public.baby_illness_episodes (baby_id) WHERE ended_at IS NULL;
CREATE INDEX baby_illness_episodes_baby_started_idx
  ON public.baby_illness_episodes (baby_id, started_at DESC);
CREATE INDEX baby_illness_episodes_user_idx
  ON public.baby_illness_episodes (user_id);

-- ---------------------------------------------------------------------------
-- Messwerte, Medikamentengaben, Symptome
-- ---------------------------------------------------------------------------
CREATE TABLE public.baby_health_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  baby_id UUID NOT NULL REFERENCES public.baby_info(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('temperature', 'medication', 'symptom')),
  measured_at TIMESTAMPTZ NOT NULL,
  temperature_c NUMERIC(4,1) CHECK (temperature_c IS NULL OR temperature_c BETWEEN 34.0 AND 43.5),
  measurement_site TEXT
    CHECK (measurement_site IS NULL OR measurement_site IN ('rectal', 'oral', 'axillary', 'ear', 'forehead')),
  medication_kind TEXT
    CHECK (medication_kind IS NULL OR medication_kind IN ('paracetamol', 'ibuprofen', 'nasal_drops', 'other')),
  medication_name TEXT
    CHECK (medication_name IS NULL OR (medication_name = btrim(medication_name) AND char_length(medication_name) BETWEEN 1 AND 80)),
  dose_amount NUMERIC(8,2) CHECK (dose_amount IS NULL OR (dose_amount > 0 AND dose_amount < 100000)),
  dose_unit TEXT CHECK (dose_unit IS NULL OR dose_unit IN ('mg', 'ml', 'drops', 'puffs', 'pieces')),
  symptoms TEXT[] NOT NULL DEFAULT '{}'
    CHECK (symptoms <@ ARRAY['cough', 'runny_nose', 'rash', 'ear_pain', 'vomiting', 'diarrhea',
                             'no_appetite', 'lethargic', 'sore_throat', 'breathing', 'teething']::TEXT[]),
  notes TEXT CHECK (notes IS NULL OR char_length(notes) BETWEEN 1 AND 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT baby_health_entries_type_fields CHECK (
    (entry_type = 'temperature'
      AND temperature_c IS NOT NULL
      AND medication_kind IS NULL AND medication_name IS NULL
      AND dose_amount IS NULL AND dose_unit IS NULL)
    OR (entry_type = 'medication'
      AND medication_kind IS NOT NULL
      AND (medication_kind <> 'other' OR medication_name IS NOT NULL)
      AND (dose_amount IS NULL) = (dose_unit IS NULL)
      AND temperature_c IS NULL AND measurement_site IS NULL)
    OR (entry_type = 'symptom'
      AND (cardinality(symptoms) > 0 OR notes IS NOT NULL)
      AND temperature_c IS NULL AND measurement_site IS NULL
      AND medication_kind IS NULL AND medication_name IS NULL
      AND dose_amount IS NULL AND dose_unit IS NULL)
  )
);

CREATE INDEX baby_health_entries_baby_measured_idx
  ON public.baby_health_entries (baby_id, measured_at DESC);
CREATE INDEX baby_health_entries_user_idx
  ON public.baby_health_entries (user_id);

-- ---------------------------------------------------------------------------
-- U-Untersuchungen
-- ---------------------------------------------------------------------------
CREATE TABLE public.baby_checkups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  baby_id UUID NOT NULL REFERENCES public.baby_info(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  checkup_key TEXT NOT NULL
    CHECK (checkup_key IN ('u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u7a', 'u8', 'u9', 'j1')),
  completed_on DATE,
  notes TEXT CHECK (notes IS NULL OR char_length(notes) BETWEEN 1 AND 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT baby_checkups_has_content CHECK (completed_on IS NOT NULL OR notes IS NOT NULL),
  CONSTRAINT baby_checkups_unique_key UNIQUE (baby_id, checkup_key)
);

CREATE INDEX baby_checkups_user_idx ON public.baby_checkups (user_id);

-- ---------------------------------------------------------------------------
-- RLS, Trigger, Rechte (für alle drei Tabellen identisch)
-- ---------------------------------------------------------------------------
DO $rls$
DECLARE
  t TEXT;
  update_columns TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['baby_illness_episodes', 'baby_health_entries', 'baby_checkups'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);

    EXECUTE format($p$CREATE POLICY baby_member_select ON public.%I
      FOR SELECT TO authenticated
      USING ((SELECT public.is_baby_member(baby_id)))$p$, t);

    EXECUTE format($p$CREATE POLICY baby_member_insert ON public.%I
      FOR INSERT TO authenticated
      WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT public.is_baby_member(baby_id)))$p$, t);

    EXECUTE format($p$CREATE POLICY baby_member_update ON public.%I
      FOR UPDATE TO authenticated
      USING ((SELECT public.is_baby_member(baby_id)))
      WITH CHECK ((SELECT public.is_baby_member(baby_id)))$p$, t);

    EXECUTE format($p$CREATE POLICY baby_member_delete ON public.%I
      FOR DELETE TO authenticated
      USING ((SELECT public.is_baby_member(baby_id)))$p$, t);

    EXECUTE format($p$CREATE TRIGGER trg_%s_updated_at
      BEFORE UPDATE ON public.%I
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()$p$, t, t);

    -- Neue Tabellen werden nicht in allen Projekten automatisch für die Data API
    -- freigegeben. RLS bleibt die zeilenbezogene Schutzschicht.
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT SELECT, INSERT, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);

    SELECT string_agg(format('%I', c.column_name), ', ' ORDER BY c.ordinal_position)
      INTO update_columns
      FROM information_schema.columns c
     WHERE c.table_schema = 'public'
       AND c.table_name = t
       AND c.column_name NOT IN ('id', 'baby_id', 'user_id', 'created_at', 'updated_at');
    EXECUTE format('GRANT UPDATE (%s) ON public.%I TO authenticated', update_columns, t);
  END LOOP;
END
$rls$;

-- ---------------------------------------------------------------------------
-- Kontolöschung: explizite Regeln, damit die Prüfung "geteiltes Baby" die neuen
-- Tabellen kennt (user_id-Spalten werden ohnehin automatisch gelöscht).
-- ---------------------------------------------------------------------------
DO $deletion$
BEGIN
  IF to_regclass('deletion_private.rules') IS NOT NULL THEN
    INSERT INTO deletion_private.rules (schema_name, table_name, column_name, action) VALUES
      ('public', 'baby_illness_episodes', 'user_id', 'delete'),
      ('public', 'baby_health_entries', 'user_id', 'delete'),
      ('public', 'baby_checkups', 'user_id', 'delete')
    ON CONFLICT DO NOTHING;
  END IF;
END
$deletion$;

COMMENT ON TABLE public.baby_illness_episodes IS 'Krankheits-Modus pro Kind (Gesundheitsdaten, Einwilligung health).';
COMMENT ON TABLE public.baby_health_entries IS 'Temperatur, Medikamentengaben und Symptome pro Kind (Gesundheitsdaten).';
COMMENT ON TABLE public.baby_checkups IS 'Erledigte U-Untersuchungen pro Kind (Gesundheitsdaten).';

NOTIFY pgrst, 'reload schema';

COMMIT;
