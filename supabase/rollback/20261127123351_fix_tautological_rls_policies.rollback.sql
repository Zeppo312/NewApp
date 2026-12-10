-- NOTFALL-RÜCKWEG für 20261127123351_fix_tautological_rls_policies.sql
-- Stellt die 32 Live-Policies exakt im Zustand vom 27.11.2026 (vor dem Fix) wieder her.
-- ACHTUNG: Damit ist die Sicherheitslücke (Zugriff auf Daten aller Familien) wieder offen.
-- Nur verwenden, wenn der Fix nachweislich legitime App-Funktionen blockiert, und dann
-- zügig gezielt nachbessern. Liegt bewusst NICHT in supabase/migrations.
BEGIN;
ALTER POLICY "Baby care: delete by member" ON public.baby_care_entries USING (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid()))))));
ALTER POLICY "Baby care: insert by member" ON public.baby_care_entries WITH CHECK (((auth.uid() = user_id) AND ((EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid())))) OR (EXISTS ( SELECT 1
   FROM baby_info bi
  WHERE ((bi.id = baby_care_entries.baby_id) AND (bi.user_id = auth.uid())))))));
ALTER POLICY "Baby care: select by member" ON public.baby_care_entries USING (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid()))))));
ALTER POLICY "Baby care: update by member" ON public.baby_care_entries USING (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid()))))));
ALTER POLICY "Current phase: delete by member" ON public.baby_current_phase USING (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid()))))));
ALTER POLICY "Current phase: insert by member" ON public.baby_current_phase WITH CHECK (((auth.uid() = user_id) AND ((EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid())))) OR (EXISTS ( SELECT 1
   FROM baby_info bi
  WHERE ((bi.id = baby_current_phase.baby_id) AND (bi.user_id = auth.uid())))))));
ALTER POLICY "Current phase: select by member" ON public.baby_current_phase USING (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid()))))));
ALTER POLICY "Current phase: update by member" ON public.baby_current_phase USING (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid()))))));
ALTER POLICY "Baby daily: delete by member" ON public.baby_daily USING (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid()))))));
ALTER POLICY "Baby daily: insert by member" ON public.baby_daily WITH CHECK (((auth.uid() = user_id) AND ((EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid())))) OR (EXISTS ( SELECT 1
   FROM baby_info bi
  WHERE ((bi.id = baby_daily.baby_id) AND (bi.user_id = auth.uid())))))));
ALTER POLICY "Baby daily: select by member" ON public.baby_daily USING (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid()))))));
ALTER POLICY "Baby daily: update by member" ON public.baby_daily USING (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid()))))));
ALTER POLICY "Baby daily habit: insert by member" ON public.baby_daily_habit_checks WITH CHECK (((checked_by = auth.uid()) AND ((EXISTS ( SELECT 1
   FROM baby_info bi
  WHERE ((bi.id = baby_daily_habit_checks.baby_id) AND (bi.user_id = auth.uid())))) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid())))))));
ALTER POLICY "Baby daily habit: update by member" ON public.baby_daily_habit_checks USING (((EXISTS ( SELECT 1
   FROM baby_info bi
  WHERE ((bi.id = baby_daily_habit_checks.baby_id) AND (bi.user_id = auth.uid())))) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = baby_daily_habit_checks.baby_id) AND (bm.user_id = auth.uid())))))) WITH CHECK ((((checked_by = auth.uid()) OR (checked_by IS NULL)) AND ((EXISTS ( SELECT 1
   FROM baby_info bi
  WHERE ((bi.id = baby_daily_habit_checks.baby_id) AND (bi.user_id = auth.uid())))) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid())))))));
ALTER POLICY "Baby diary: delete by member" ON public.baby_diary USING (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid()))))));
ALTER POLICY "Baby diary: insert by member" ON public.baby_diary WITH CHECK (((auth.uid() = user_id) AND ((EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid())))) OR (EXISTS ( SELECT 1
   FROM baby_info bi
  WHERE ((bi.id = baby_diary.baby_id) AND (bi.user_id = auth.uid())))))));
ALTER POLICY "Baby diary: select by member" ON public.baby_diary USING (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid()))))));
ALTER POLICY "Baby diary: update by member" ON public.baby_diary USING (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid()))))));
ALTER POLICY "Milestone progress: delete by member" ON public.baby_milestone_progress USING (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid()))))));
ALTER POLICY "Milestone progress: insert by member" ON public.baby_milestone_progress WITH CHECK (((auth.uid() = user_id) AND ((EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid())))) OR (EXISTS ( SELECT 1
   FROM baby_info bi
  WHERE ((bi.id = baby_milestone_progress.baby_id) AND (bi.user_id = auth.uid())))))));
ALTER POLICY "Milestone progress: select by member" ON public.baby_milestone_progress USING (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid()))))));
ALTER POLICY "Milestone progress: update by member" ON public.baby_milestone_progress USING (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid()))))));
ALTER POLICY "Users can create memberships they are allowed to own" ON public.community_group_members WITH CHECK (((auth.uid() = user_id) AND ((EXISTS ( SELECT 1
   FROM community_groups grp
  WHERE ((grp.id = community_group_members.group_id) AND (grp.owner_id = auth.uid())))) OR (EXISTS ( SELECT 1
   FROM community_groups grp
  WHERE ((grp.id = community_group_members.group_id) AND (grp.visibility = 'public'::text)))) OR (EXISTS ( SELECT 1
   FROM community_group_invites invite
  WHERE ((invite.group_id = invite.group_id) AND (invite.invited_user_id = auth.uid()) AND (invite.status = 'accepted'::text)))))));
ALTER POLICY planner_blocks_insert_own ON public.planner_blocks WITH CHECK ((((auth.uid() = user_id) OR (EXISTS ( SELECT 1
   FROM account_links al
  WHERE ((al.status = 'accepted'::text) AND (((al.creator_id = auth.uid()) AND (al.invited_id = planner_blocks.user_id)) OR ((al.invited_id = auth.uid()) AND (al.creator_id = planner_blocks.user_id))))))) AND (EXISTS ( SELECT 1
   FROM planner_days d
  WHERE ((d.id = planner_blocks.day_id) AND (d.user_id = d.user_id))))));
ALTER POLICY planner_blocks_update_own ON public.planner_blocks USING (((auth.uid() = user_id) OR (EXISTS ( SELECT 1
   FROM account_links al
  WHERE ((al.status = 'accepted'::text) AND (((al.creator_id = auth.uid()) AND (al.invited_id = planner_blocks.user_id)) OR ((al.invited_id = auth.uid()) AND (al.creator_id = planner_blocks.user_id)))))))) WITH CHECK ((((auth.uid() = user_id) OR (EXISTS ( SELECT 1
   FROM account_links al
  WHERE ((al.status = 'accepted'::text) AND (((al.creator_id = auth.uid()) AND (al.invited_id = planner_blocks.user_id)) OR ((al.invited_id = auth.uid()) AND (al.creator_id = planner_blocks.user_id))))))) AND (EXISTS ( SELECT 1
   FROM planner_days d
  WHERE ((d.id = planner_blocks.day_id) AND (d.user_id = d.user_id))))));
ALTER POLICY planner_items_insert_own ON public.planner_items WITH CHECK ((((auth.uid() = user_id) OR (EXISTS ( SELECT 1
   FROM account_links al
  WHERE ((al.status = 'accepted'::text) AND (((al.creator_id = auth.uid()) AND (al.invited_id = planner_items.user_id)) OR ((al.invited_id = auth.uid()) AND (al.creator_id = planner_items.user_id))))))) AND (EXISTS ( SELECT 1
   FROM planner_days d
  WHERE ((d.id = planner_items.day_id) AND (d.user_id = d.user_id)))) AND ((block_id IS NULL) OR (EXISTS ( SELECT 1
   FROM planner_blocks b
  WHERE ((b.id = planner_items.block_id) AND (b.user_id = b.user_id)))))));
ALTER POLICY planner_items_update_own ON public.planner_items USING (((auth.uid() = user_id) OR (EXISTS ( SELECT 1
   FROM account_links al
  WHERE ((al.status = 'accepted'::text) AND (((al.creator_id = auth.uid()) AND (al.invited_id = planner_items.user_id)) OR ((al.invited_id = auth.uid()) AND (al.creator_id = planner_items.user_id)))))))) WITH CHECK ((((auth.uid() = user_id) OR (EXISTS ( SELECT 1
   FROM account_links al
  WHERE ((al.status = 'accepted'::text) AND (((al.creator_id = auth.uid()) AND (al.invited_id = planner_items.user_id)) OR ((al.invited_id = auth.uid()) AND (al.creator_id = planner_items.user_id))))))) AND (EXISTS ( SELECT 1
   FROM planner_days d
  WHERE ((d.id = planner_items.day_id) AND (d.user_id = d.user_id)))) AND ((block_id IS NULL) OR (EXISTS ( SELECT 1
   FROM planner_blocks b
  WHERE ((b.id = planner_items.block_id) AND (b.user_id = b.user_id)))))));
ALTER POLICY planner_recurring_exceptions_insert_own ON public.planner_recurring_exceptions WITH CHECK ((((auth.uid() = user_id) OR (EXISTS ( SELECT 1
   FROM account_links al
  WHERE ((al.status = 'accepted'::text) AND (((al.creator_id = auth.uid()) AND (al.invited_id = planner_recurring_exceptions.user_id)) OR ((al.invited_id = auth.uid()) AND (al.creator_id = planner_recurring_exceptions.user_id))))))) AND (EXISTS ( SELECT 1
   FROM planner_recurring_items pri
  WHERE ((pri.id = planner_recurring_exceptions.recurring_item_id) AND (pri.user_id = pri.user_id))))));
ALTER POLICY planner_recurring_exceptions_update_own ON public.planner_recurring_exceptions USING (((auth.uid() = user_id) OR (EXISTS ( SELECT 1
   FROM account_links al
  WHERE ((al.status = 'accepted'::text) AND (((al.creator_id = auth.uid()) AND (al.invited_id = planner_recurring_exceptions.user_id)) OR ((al.invited_id = auth.uid()) AND (al.creator_id = planner_recurring_exceptions.user_id)))))))) WITH CHECK ((((auth.uid() = user_id) OR (EXISTS ( SELECT 1
   FROM account_links al
  WHERE ((al.status = 'accepted'::text) AND (((al.creator_id = auth.uid()) AND (al.invited_id = planner_recurring_exceptions.user_id)) OR ((al.invited_id = auth.uid()) AND (al.creator_id = planner_recurring_exceptions.user_id))))))) AND (EXISTS ( SELECT 1
   FROM planner_recurring_items pri
  WHERE ((pri.id = planner_recurring_exceptions.recurring_item_id) AND (pri.user_id = pri.user_id))))));
ALTER POLICY "Sleep entries: delete by member" ON public.sleep_entries USING (((auth.uid() = user_id) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid()))))));
ALTER POLICY "Sleep entries: insert by member" ON public.sleep_entries WITH CHECK (((auth.uid() = user_id) AND ((baby_id IS NULL) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid())))) OR (EXISTS ( SELECT 1
   FROM baby_info bi
  WHERE ((bi.id = sleep_entries.baby_id) AND (bi.user_id = auth.uid())))))));
ALTER POLICY "Sleep entries: update by member" ON public.sleep_entries USING (((auth.uid() = user_id) OR (EXISTS ( SELECT 1
   FROM baby_members bm
  WHERE ((bm.baby_id = bm.baby_id) AND (bm.user_id = auth.uid()))))));
COMMIT;
