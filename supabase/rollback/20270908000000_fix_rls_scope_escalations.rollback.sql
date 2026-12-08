-- Rückweg für 20270908000000_fix_rls_scope_escalations.sql
-- Stellt den Live-Stand vom 07.12.2026 wieder her (aus pg_policy ausgelesen).
-- Achtung: Damit sind die Lücken wieder offen. Nur im Notfall verwenden.
BEGIN;

SET LOCAL lock_timeout = '3s';

DROP POLICY IF EXISTS baby_members_scope_update ON public.baby_members;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['size_entries', 'weight_entries', 'baby_daily', 'baby_diary',
                           'baby_current_phase', 'baby_milestone_progress']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS baby_scope_insert ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS baby_scope_update ON public.%I', t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS group_members_scope_update ON public.community_group_members;

-- Vorher: Tabellenrecht UPDATE für anon und authenticated.
REVOKE UPDATE (status, responded_at) ON public.community_group_invites FROM authenticated;
GRANT UPDATE ON public.community_group_invites TO anon, authenticated;

DROP POLICY IF EXISTS community_notifications_insert_as_sender ON public.community_notifications;
DROP POLICY IF EXISTS community_notifications_update_own ON public.community_notifications;
CREATE POLICY "Service can create notifications" ON public.community_notifications
  FOR INSERT TO public
  WITH CHECK (true);
CREATE POLICY "Service can update notifications" ON public.community_notifications
  FOR UPDATE TO public
  USING (true);

CREATE POLICY "System can insert partner notifications" ON public.partner_activity_notifications
  FOR INSERT TO public
  WITH CHECK (true);

ALTER POLICY "Only admins can delete tags" ON public.community_tags
  USING (auth.uid() IN (SELECT profiles.id FROM public.profiles WHERE profiles.user_role = 'admin'::text));
ALTER POLICY "Only admins can insert tags" ON public.community_tags
  WITH CHECK (auth.uid() IN (SELECT profiles.id FROM public.profiles WHERE profiles.user_role = 'admin'::text));
ALTER POLICY "Only admins can update tags" ON public.community_tags
  USING (auth.uid() IN (SELECT profiles.id FROM public.profiles WHERE profiles.user_role = 'admin'::text));

COMMIT;
