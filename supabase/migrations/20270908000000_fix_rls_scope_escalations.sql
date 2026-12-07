-- Sicherheitsfix: Schreibrechte, über die man sich Zugang zu fremden Familien,
-- Gruppen oder Benachrichtigungen verschafft (RLS-Audit 07.12.2026).
--
-- Nachgewiesen am 07.12.2026 in Produktion, jeweils in BEGIN … ROLLBACK:
--
-- 1. baby_members ("update by owner or self"): WITH CHECK prüft nur user_id = auth.uid().
--    Ein angemeldeter Nutzer setzt die baby_id seiner eigenen Mitgliedschaft auf ein
--    fremdes Baby und sieht danach alles (Test: 3.421 Pflege- und 1.838 Schlafeinträge,
--    Babyprofil, alle Mitglieder). Voraussetzung ist nur die fremde baby_id.
-- 2. size_entries, weight_entries, baby_daily, baby_diary, baby_current_phase,
--    baby_milestone_progress: Eigene Einträge lassen sich in fremde Babys anlegen
--    (size) oder per UPDATE dorthin verschieben. Die fremde Familie sieht sie
--    (Test: je 1/1). Gleiche Lücke wie 20261127123835 bei Pflege/Schlaf.
-- 3. community_group_members ("Users and admins can update memberships"): eigene
--    Mitgliedschaft in eine private Gruppe verschieben und role = 'owner' setzen
--    (Test: 0 → 14 Nachrichten sichtbar, can_manage_group = true).
-- 4. community_group_invites: Eingeladene dürfen die ganze Zeile ändern, auch
--    group_id. Eigene Gruppe anlegen, sich selbst einladen, Einladung auf eine fremde
--    private Gruppe umschreiben, beitreten (Test: 14 Nachrichten sichtbar).
-- 5. community_notifications: "Service can create/update notifications" gelten für
--    {public} mit true. Auch ohne Login (anon) ließen sich alle 86 Benachrichtigungen
--    von 11 Nutzern überschreiben und neue für beliebige Empfänger anlegen.
-- 6. partner_activity_notifications: "System can insert partner notifications" gilt
--    für {public} mit true. Auch anon kann Zeilen für beliebige Nutzer anlegen; der
--    Trigger schickt dann per send-partner-notification eine echte Push-Nachricht
--    ("<Name> hat <Baby> gefüttert") an user_id. Die Edge Function prüft keine
--    Verknüpfung. Die echten Einträge kommen aus SECURITY-DEFINER-Triggern
--    (Besitzer postgres, BYPASSRLS) und brauchen die Regel nicht.
-- 7. community_tags: Admin-Prüfung über profiles.user_role = 'admin'. user_role darf
--    jeder Nutzer selbst setzen (nur is_admin ist per Trigger geschützt).
--
-- Vorab in Produktion geprüft (07.12.2026): Keine bestehende Zeile in den Tabellen
-- unter 2. stammt von jemandem, der nicht Mitglied/Ersteller des Babys ist. Keine
-- owner-Rolle in Gruppen ohne Gruppenbesitz, keine Mitgliedschaft in privaten Gruppen
-- ohne Einladung oder Besitz. Es gibt keine Hinweise, dass die Lücken genutzt wurden.
--
-- App-Verträglichkeit (Repo-Stand 07.12.2026):
-- - lib/baby.ts schreibt baby_members nur per upsert als Baby-Ersteller → erlaubt.
-- - lib/groups.ts ändert Einladungen nur mit { status, responded_at } → Spaltenrechte reichen.
-- - lib/community.ts legt community_notifications mit sender_id = eigener Nutzer an
--   und markiert nur eigene als gelesen → erlaubt.
-- - partner_activity_notifications wird von der App nur gelesen/aktualisiert/gelöscht.
-- Service-Role und SECURITY-DEFINER-Funktionen umgehen RLS wie bisher.
--
-- Nicht enthalten: Policies auf storage.objects. postgres ist nicht Besitzer von
-- storage.objects, siehe supabase/manual/20270908_storage_policies.sql.
--
-- Rückweg: supabase/rollback/20270908000000_fix_rls_scope_escalations.rollback.sql
BEGIN;

SET LOCAL lock_timeout = '3s';

-- 1. baby_members: Nach einem UPDATE muss die Zeile in einem Baby liegen, in dem der
--    Schreibende schon Mitglied ist oder das er erstellt hat. is_baby_member() ist
--    SECURITY DEFINER mit row_security off und sieht den Stand vor dem UPDATE.
DROP POLICY IF EXISTS baby_members_scope_update ON public.baby_members;
CREATE POLICY baby_members_scope_update ON public.baby_members
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (true)
  WITH CHECK (
    public.is_baby_member(baby_id)
    OR EXISTS (SELECT 1 FROM public.baby_info bi
                WHERE bi.id = baby_members.baby_id AND bi.user_id = (SELECT auth.uid()))
  );

-- 2. Baby-Einträge: wie 20261127123835 für baby_care_entries/sleep_entries.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['size_entries', 'weight_entries', 'baby_daily', 'baby_diary',
                           'baby_current_phase', 'baby_milestone_progress']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS baby_scope_insert ON public.%I', t);
    EXECUTE format($f$
      CREATE POLICY baby_scope_insert ON public.%1$I
        AS RESTRICTIVE FOR INSERT TO authenticated
        WITH CHECK (
          baby_id IS NULL
          OR EXISTS (SELECT 1 FROM public.baby_members bm
                      WHERE bm.baby_id = %1$I.baby_id AND bm.user_id = (SELECT auth.uid()))
          OR EXISTS (SELECT 1 FROM public.baby_info bi
                      WHERE bi.id = %1$I.baby_id AND bi.user_id = (SELECT auth.uid()))
        )$f$, t);

    EXECUTE format('DROP POLICY IF EXISTS baby_scope_update ON public.%I', t);
    EXECUTE format($f$
      CREATE POLICY baby_scope_update ON public.%1$I
        AS RESTRICTIVE FOR UPDATE TO authenticated
        USING (true)
        WITH CHECK (
          baby_id IS NULL
          OR EXISTS (SELECT 1 FROM public.baby_members bm
                      WHERE bm.baby_id = %1$I.baby_id AND bm.user_id = (SELECT auth.uid()))
          OR EXISTS (SELECT 1 FROM public.baby_info bi
                      WHERE bi.id = %1$I.baby_id AND bi.user_id = (SELECT auth.uid()))
        )$f$, t);
  END LOOP;
END $$;

-- 3. community_group_members: Ohne Verwaltungsrecht in der Zielgruppe darf die eigene
--    Zeile nur role = 'member' haben und nur in einer Gruppe liegen, der man ohnehin
--    beitreten darf (schon aktives Mitglied, öffentlich oder angenommene Einladung).
DROP POLICY IF EXISTS group_members_scope_update ON public.community_group_members;
CREATE POLICY group_members_scope_update ON public.community_group_members
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (true)
  WITH CHECK (
    public.can_manage_group(group_id)
    OR (
      user_id = (SELECT auth.uid())
      AND role = 'member'
      AND (
        public.is_active_group_member(group_id)
        OR EXISTS (SELECT 1 FROM public.community_groups grp
                    WHERE grp.id = community_group_members.group_id AND grp.visibility = 'public')
        OR EXISTS (SELECT 1 FROM public.community_group_invites invite
                    WHERE invite.group_id = community_group_members.group_id
                      AND invite.invited_user_id = (SELECT auth.uid())
                      AND invite.status = 'accepted')
      )
    )
  );

-- 4. community_group_invites: Clients ändern nur Status und Antwortzeit.
REVOKE UPDATE ON public.community_group_invites FROM anon, authenticated;
GRANT UPDATE (status, responded_at) ON public.community_group_invites TO authenticated;

-- 5. community_notifications: Anlegen nur als eigener Absender, Ändern nur eigene.
DROP POLICY IF EXISTS "Service can create notifications" ON public.community_notifications;
DROP POLICY IF EXISTS "Service can update notifications" ON public.community_notifications;
DROP POLICY IF EXISTS community_notifications_insert_as_sender ON public.community_notifications;
CREATE POLICY community_notifications_insert_as_sender ON public.community_notifications
  FOR INSERT TO authenticated
  WITH CHECK (sender_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS community_notifications_update_own ON public.community_notifications;
CREATE POLICY community_notifications_update_own ON public.community_notifications
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- 6. partner_activity_notifications: kein Client-INSERT mehr.
DROP POLICY IF EXISTS "System can insert partner notifications" ON public.partner_activity_notifications;

-- 7. community_tags: Admin über das geschützte Feld is_admin.
ALTER POLICY "Only admins can delete tags" ON public.community_tags
  USING (public.is_moderator());
ALTER POLICY "Only admins can insert tags" ON public.community_tags
  WITH CHECK (public.is_moderator());
ALTER POLICY "Only admins can update tags" ON public.community_tags
  USING (public.is_moderator());

COMMIT;
