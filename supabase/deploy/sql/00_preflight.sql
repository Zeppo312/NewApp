-- Nur lesend. Vor JEDEM schreibenden Schritt ausführen (run-step.sh preflight).
-- Ergebnis: eine Zeile pro Prüfung. Alle "ok" müssen true sein, sonst nicht einspielen.
-- (supabase db query zeigt nur das letzte Ergebnis, daher alles in einem SELECT.)
with
consent_pol as (
  select count(*) as total,
         count(*) filter (where qual = format('(( SELECT consent_private.family_allowed(( SELECT auth.uid() AS uid)) AS family_allowed) AND consent_private.row_allowed(to_jsonb(%s.*)))', tablename)) as legacy,
         count(*) filter (where qual like '%fast_subjects%') as fast,
         count(distinct with_check) as wc
  from pg_policies where policyname = 'data_consent_health' and schemaname = 'public'
),
long_tx as (
  select count(*) n, coalesce(max(extract(epoch from now() - xact_start))::int, 0) max_s
  from pg_stat_activity
  where xact_start < now() - interval '20 seconds' and state <> 'idle' and pid <> pg_backend_pid()
    and backend_type = 'client backend'
),
waiting as (
  select count(*) n from pg_stat_activity where wait_event_type = 'Lock' and pid <> pg_backend_pid()
),
fam as (
  select count(*) n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'get_family_subscription_access'
),
dep_funcs as (
  select count(*) filter (where p.proname = 'is_enabled') is_enabled,
         count(*) filter (where p.proname = 'family_allowed') family_allowed,
         count(*) filter (where p.proname = 'row_allowed') row_allowed
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'consent_private'
)
select * from (values
  ('ziel-projekt', current_database() = 'postgres', 'DB ' || current_database()),
  ('consent: 44 Policies im Stand 01.12. (Rückweg passt)',
     (select total = 44 and legacy = 44 and fast = 0 from consent_pol),
     (select format('total=%s legacy=%s fast=%s distinct_with_check=%s', total, legacy, fast, wc) from consent_pol)),
  ('consent: Abhängigkeiten is_enabled/family_allowed/row_allowed vorhanden',
     (select is_enabled >= 1 and family_allowed >= 1 and row_allowed >= 1 from dep_funcs),
     (select format('is_enabled=%s family_allowed=%s row_allowed=%s', is_enabled, family_allowed, row_allowed) from dep_funcs)),
  ('consent: Hilfsfunktionen noch nicht vorhanden',
     not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'consent_private' and p.proname in ('fast_subjects','fast_babies','fast_allowlist_mode')),
     'fast_* fehlen erwartungsgemäß'),
  ('familie: RPC fehlt noch (Stand vor Schritt 2)', (select n = 0 from fam), (select 'Anzahl ' || n from fam)),
  ('familie: subscription_private existiert NICHT (kein Teil-Rollout)',
     to_regnamespace('subscription_private') is null, coalesce(to_regnamespace('subscription_private')::text, 'fehlt')),
  ('profiles.display_name fehlt noch',
     not exists (select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='display_name'),
     'Spalte'),
  ('keine langen Transaktionen (>20 s)', (select n = 0 from long_tx), (select format('%s Sessions, max %ss', n, max_s) from long_tx)),
  ('keine wartenden Sperren', (select n = 0 from waiting), (select n || ' Sessions warten auf Lock' from waiting)),
  ('authenticated statement_timeout 8s',
     exists (select 1 from pg_roles where rolname = 'authenticated' and 'statement_timeout=8s' = any (rolconfig)), 'pg_roles')
) as t(pruefung, ok, detail);
