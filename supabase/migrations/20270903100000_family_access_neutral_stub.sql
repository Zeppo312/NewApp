-- Familienabo: neutrale Antwort statt 404 (Vorstufe zum echten Rollout)
--
-- Problem: 1.0.25 (Build 83) und 1.0.28 (Build 86) fragen im Vordergrund alle
-- 15 s per RPC get_family_subscription_access nach dem Familienzugang. Die RPC
-- fehlt live -> ca. 1.000x 404 (PGRST202) am Tag, der größte Fehlerposten in
-- edge_logs. 1.0.23 (Build 55, JS-Stand 0adbccd7) ruft die RPC nicht auf.
--
-- Diese Funktion liefert IMMER "kein Familienzugang" im Vertragsformat
-- (docs/family-subscription-access.md, schemaVersion 1). Sie liest keine
-- Tabelle, sperrt nichts und hängt von nichts ab.
--
-- Client-Verhalten (lib/familySubscriptionAccess.ts, in 1.0.25 und 1.0.28
-- byte-identisch):
--   heute  404/PGRST202  -> status 'unsupported'
--   neu    status 'none' -> status 'none'
-- 'none' und 'unsupported' werden überall gleich behandelt (Kauf erlaubt,
-- kein Familien-Tarif, kein Paywall-Unterschied). Es wird also weder etwas
-- freigeschaltet noch gesperrt. Die Edge Function family-subscription-access
-- wird nur nach P0001 family_verification_required oder bei einer kurz
-- ablaufenden 'active'-Antwort aufgerufen – beides liefert diese Funktion nie.
--
-- WICHTIG für den späteren echten Rollout (20260912185037 ff.): dort steht
-- "CREATE FUNCTION public.get_family_subscription_access()". Das muss vorher auf
-- CREATE OR REPLACE umgestellt werden, sonst bricht die Migration ab.
--
-- Rückweg NICHT per DROP (siehe supabase/deploy/PLAN-1.0.28.md, Schritt 2):
-- Hat ein Client einmal 'none' bekommen, wertet er einen späteren 404 als
-- Ausfall ('unavailable') statt als 'unsupported'. Die Funktion daher stehen
-- lassen; sie ist bereits der neutrale Zustand.

create or replace function public.get_family_subscription_access()
returns jsonb
language sql
stable
security invoker
set search_path to ''
as $$
  select jsonb_build_object(
    'schemaVersion', 1,
    'userId', auth.uid(),
    'status', 'none'
  )
$$;

comment on function public.get_family_subscription_access() is
  'Neutraler Platzhalter (20270903100000): immer status none. Echter Familienzugang erst mit dem Familien-Rollout.';

revoke all on function public.get_family_subscription_access() from public, anon;
grant execute on function public.get_family_subscription_access() to authenticated;

notify pgrst, 'reload schema';
