-- Sicherheitsfix: Pflege- und Schlafeinträge nicht für fremde Babys schreiben.
--
-- Die permissiven Altregeln babycare_insert_own_entries / sleep_insert_own_entries
-- (nur auth.uid() = user_id) und die Update-Regeln (*_update_owner_and_partner,
-- "... by member" ohne WITH CHECK) erlauben, einen eigenen Eintrag mit der baby_id
-- eines fremden Babys anzulegen bzw. dorthin zu verschieben. Dessen Mitglieder sehen
-- den Eintrag dann. Nachgewiesen am 27.11.2026 nach 20261127123351.
--
-- Fix: zusätzliche RESTRICTIVE-Regeln für INSERT und UPDATE. Der neue bzw. geänderte
-- Eintrag braucht entweder keine baby_id (Altdaten, v. a. Schlaf ohne Baby) oder ein
-- Baby, dessen Mitglied oder Ersteller der Schreibende ist. Bestehende Regeln bleiben
-- unverändert; Lesen und Löschen sind nicht betroffen. Service-Role und
-- SECURITY-DEFINER-Funktionen des Tabellenbesitzers (Betreuungsgäste) umgehen RLS wie bisher.
--
-- Vorab in Produktion geprüft: Jeder bestehende Eintrag stammt von einem Mitglied des
-- Babys; Partner schreiben nur für gemeinsame Babys; jeder Baby-Ersteller ist Mitglied.
BEGIN;

DROP POLICY IF EXISTS baby_scope_insert ON public.baby_care_entries;
CREATE POLICY baby_scope_insert ON public.baby_care_entries
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    baby_id IS NULL
    OR EXISTS (SELECT 1 FROM public.baby_members bm
                WHERE bm.baby_id = baby_care_entries.baby_id AND bm.user_id = (SELECT auth.uid()))
    OR EXISTS (SELECT 1 FROM public.baby_info bi
                WHERE bi.id = baby_care_entries.baby_id AND bi.user_id = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS baby_scope_update ON public.baby_care_entries;
CREATE POLICY baby_scope_update ON public.baby_care_entries
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (true)
  WITH CHECK (
    baby_id IS NULL
    OR EXISTS (SELECT 1 FROM public.baby_members bm
                WHERE bm.baby_id = baby_care_entries.baby_id AND bm.user_id = (SELECT auth.uid()))
    OR EXISTS (SELECT 1 FROM public.baby_info bi
                WHERE bi.id = baby_care_entries.baby_id AND bi.user_id = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS baby_scope_insert ON public.sleep_entries;
CREATE POLICY baby_scope_insert ON public.sleep_entries
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    baby_id IS NULL
    OR EXISTS (SELECT 1 FROM public.baby_members bm
                WHERE bm.baby_id = sleep_entries.baby_id AND bm.user_id = (SELECT auth.uid()))
    OR EXISTS (SELECT 1 FROM public.baby_info bi
                WHERE bi.id = sleep_entries.baby_id AND bi.user_id = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS baby_scope_update ON public.sleep_entries;
CREATE POLICY baby_scope_update ON public.sleep_entries
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (true)
  WITH CHECK (
    baby_id IS NULL
    OR EXISTS (SELECT 1 FROM public.baby_members bm
                WHERE bm.baby_id = sleep_entries.baby_id AND bm.user_id = (SELECT auth.uid()))
    OR EXISTS (SELECT 1 FROM public.baby_info bi
                WHERE bi.id = sleep_entries.baby_id AND bi.user_id = (SELECT auth.uid()))
  );

COMMIT;
