-- NOTFALL-RÜCKWEG für 20270903000000_fast_consent_row_check.sql
-- Stellt die USING-Bedingung von data_consent_health auf allen 44 Tabellen exakt
-- auf den Live-Stand vom 01.12.2026 zurück (aus pg_policy gelesen, nicht aus Repo)
-- und entfernt danach die drei Hilfsfunktionen. WITH CHECK wurde nie geändert.
-- Achtung: danach sind die Statement-Timeouts wieder da.
--
-- Ausführen: supabase db query --linked -f supabase/rollback/20270903000000_fast_consent_row_check.rollback.sql
-- Bei 'lock timeout' einfach erneut ausführen (es wird nichts halb angewendet).
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';
ALTER POLICY data_consent_health ON public.advisor_mama_checkins USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(advisor_mama_checkins.*)));
ALTER POLICY data_consent_health ON public.advisor_messages USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(advisor_messages.*)));
ALTER POLICY data_consent_health ON public.advisor_relief_events USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(advisor_relief_events.*)));
ALTER POLICY data_consent_health ON public.advisor_settings USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(advisor_settings.*)));
ALTER POLICY data_consent_health ON public.baby_care_entries USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(baby_care_entries.*)));
ALTER POLICY data_consent_health ON public.baby_current_phase USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(baby_current_phase.*)));
ALTER POLICY data_consent_health ON public.baby_daily USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(baby_daily.*)));
ALTER POLICY data_consent_health ON public.baby_daily_habit_checks USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(baby_daily_habit_checks.*)));
ALTER POLICY data_consent_health ON public.baby_diary USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(baby_diary.*)));
ALTER POLICY data_consent_health ON public.baby_info USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(baby_info.*)));
ALTER POLICY data_consent_health ON public.baby_members USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(baby_members.*)));
ALTER POLICY data_consent_health ON public.baby_milestone_entries USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(baby_milestone_entries.*)));
ALTER POLICY data_consent_health ON public.baby_milestone_progress USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(baby_milestone_progress.*)));
ALTER POLICY data_consent_health ON public.baby_reminder_notifications USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(baby_reminder_notifications.*)));
ALTER POLICY data_consent_health ON public.contractions USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(contractions.*)));
ALTER POLICY data_consent_health ON public.custom_activity_types USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(custom_activity_types.*)));
ALTER POLICY data_consent_health ON public.cycle_daily_logs USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(cycle_daily_logs.*)));
ALTER POLICY data_consent_health ON public.cycle_periods USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(cycle_periods.*)));
ALTER POLICY data_consent_health ON public.cycle_settings USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(cycle_settings.*)));
ALTER POLICY data_consent_health ON public.doctor_questions USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(doctor_questions.*)));
ALTER POLICY data_consent_health ON public.feeding_events USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(feeding_events.*)));
ALTER POLICY data_consent_health ON public.feeding_preferences USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(feeding_preferences.*)));
ALTER POLICY data_consent_health ON public.geburtsplan USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(geburtsplan.*)));
ALTER POLICY data_consent_health ON public.hospital_checklist USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(hospital_checklist.*)));
ALTER POLICY data_consent_health ON public.lotti_ai_requests USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(lotti_ai_requests.*)));
ALTER POLICY data_consent_health ON public.lotti_ai_usage_buckets USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(lotti_ai_usage_buckets.*)));
ALTER POLICY data_consent_health ON public.partner_activity_notifications USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(partner_activity_notifications.*)));
ALTER POLICY data_consent_health ON public.planner_blocks USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(planner_blocks.*)));
ALTER POLICY data_consent_health ON public.planner_calendar_sync_links USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(planner_calendar_sync_links.*)));
ALTER POLICY data_consent_health ON public.planner_calendar_sync_settings USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(planner_calendar_sync_settings.*)));
ALTER POLICY data_consent_health ON public.planner_days USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(planner_days.*)));
ALTER POLICY data_consent_health ON public.planner_items USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(planner_items.*)));
ALTER POLICY data_consent_health ON public.planner_notifications USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(planner_notifications.*)));
ALTER POLICY data_consent_health ON public.planner_recurring_exceptions USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(planner_recurring_exceptions.*)));
ALTER POLICY data_consent_health ON public.planner_recurring_items USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(planner_recurring_items.*)));
ALTER POLICY data_consent_health ON public.selfcare_entries USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(selfcare_entries.*)));
ALTER POLICY data_consent_health ON public.size_entries USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(size_entries.*)));
ALTER POLICY data_consent_health ON public.sleep_entries USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(sleep_entries.*)));
ALTER POLICY data_consent_health ON public.sleep_entry_shares USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(sleep_entry_shares.*)));
ALTER POLICY data_consent_health ON public.sleep_personalization USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(sleep_personalization.*)));
ALTER POLICY data_consent_health ON public.tooth_entries USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(tooth_entries.*)));
ALTER POLICY data_consent_health ON public.user_settings USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(user_settings.*)));
ALTER POLICY data_consent_health ON public.voice_log_requests USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(voice_log_requests.*)));
ALTER POLICY data_consent_health ON public.weight_entries USING (( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(weight_entries.*)));
DROP FUNCTION IF EXISTS consent_private.fast_babies();
DROP FUNCTION IF EXISTS consent_private.fast_subjects();
DROP FUNCTION IF EXISTS consent_private.fast_allowlist_mode();
COMMIT;

-- Optional, nur falls 20270903000001 eingespielt wurde (außerhalb einer Transaktion):
-- DROP INDEX CONCURRENTLY IF EXISTS public.sleep_entries_baby_start_idx;
-- DROP INDEX CONCURRENTLY IF EXISTS public.baby_care_entries_baby_type_start_idx;
