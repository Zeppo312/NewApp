-- Sicherheitsfix: tautologische Bedingungen in RLS-Policies.
--
-- Mehrere Live-Policies vergleichen eine Spalte mit sich selbst, z. B.
--   EXISTS (SELECT 1 FROM baby_members bm WHERE bm.baby_id = bm.baby_id AND bm.user_id = auth.uid())
-- statt bm.baby_id = <tabelle>.baby_id. Damit erhält jedes Mitglied irgendeines
-- Babys Zugriff auf alle Zeilen aller Familien. Am 27.11.2026 in Produktion
-- nachgewiesen: Ein normaler Nutzer sah alle 118.485 baby_care_entries.
--
-- Betroffen (Stand 27.11.2026): baby_care_entries, baby_current_phase, baby_daily,
-- baby_daily_habit_checks, baby_diary, baby_milestone_progress, sleep_entries
-- (jeweils "... by member"), planner_items, planner_blocks,
-- planner_recurring_exceptions (Tages-/Block-/Serien-Zugehörigkeit) und
-- community_group_members (Einladungs-Gruppe).
--
-- Korrektur: <alias>.<spalte> = <alias>.<spalte> wird zu
-- <alias>.<spalte> = <tabelle>.<spalte>. Das ist in allen Fällen die beabsichtigte
-- Verknüpfung (baby_id, user_id bzw. group_id der geschützten Zeile). Vorab geprüft:
-- Keine bestehende Zeile ist nur über die Tautologie erreichbar; Partnerzugriffe
-- laufen über die separaten *_owner_and_partner-Policies und bleiben unverändert.
--
-- Die Migration liest die Live-Policies und ändert nur den Ausdruck (ALTER POLICY);
-- Namen, Befehle, Rollen und alle übrigen Bedingungen bleiben erhalten.
BEGIN;

DO $$
DECLARE
  p record;
  pattern constant text := '(\m[a-z_]+)\.([a-z_]+)\s*=\s*\1\.\2\M';
  new_qual text;
  new_check text;
  stmt text;
  fixed int := 0;
BEGIN
  FOR p IN
    SELECT tablename, policyname, qual, with_check
      FROM pg_policies
     WHERE schemaname = 'public'
       AND (coalesce(qual, '') ~* pattern OR coalesce(with_check, '') ~* pattern)
  LOOP
    new_qual := CASE WHEN p.qual IS NULL THEN NULL
      ELSE regexp_replace(p.qual, pattern, '\1.\2 = ' || quote_ident(p.tablename) || '.\2', 'gi') END;
    new_check := CASE WHEN p.with_check IS NULL THEN NULL
      ELSE regexp_replace(p.with_check, pattern, '\1.\2 = ' || quote_ident(p.tablename) || '.\2', 'gi') END;

    stmt := format('ALTER POLICY %I ON public.%I', p.policyname, p.tablename);
    IF new_qual IS NOT NULL THEN stmt := stmt || format(' USING (%s)', new_qual); END IF;
    IF new_check IS NOT NULL THEN stmt := stmt || format(' WITH CHECK (%s)', new_check); END IF;
    EXECUTE stmt;
    fixed := fixed + 1;
    RAISE NOTICE 'RLS-Fix: %.%', p.tablename, p.policyname;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
              AND (coalesce(qual, '') ~* pattern OR coalesce(with_check, '') ~* pattern)) THEN
    RAISE EXCEPTION 'Nach dem Fix sind noch tautologische Policies vorhanden';
  END IF;
  RAISE NOTICE 'RLS-Fix: % Policies korrigiert', fixed;
END $$;

COMMIT;
