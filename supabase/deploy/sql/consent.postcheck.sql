-- Nur lesend, direkt nach consent-apply.
-- 1) Alle 44 Policies umgestellt, WITH CHECK unverändert bei row_allowed.
-- 2) Hilfsfunktionen vorhanden, für authenticated ausführbar, nicht für anon.
-- 3) Laufzeit einer typischen Abfrage als echter Nutzer (Baby mit den meisten
--    Schlafeinträgen) – vorher 1,4–1,8 s, Ziel deutlich < 300 ms.
--    Liest nur; die Temp-Tabelle lebt nur in dieser Session.
set statement_timeout = '8s';
create temp table _pc as
with pol as (
  select count(*) total,
         count(*) filter (where qual like '%fast_subjects%') fast,
         count(*) filter (where with_check like '%row_allowed(to_jsonb(%') wc_legacy
  from pg_policies where policyname = 'data_consent_health' and schemaname = 'public'
)
select * from (values
  ('44 Policies USING umgestellt', (select total = 44 and fast = 44 from pol), (select format('total=%s fast=%s', total, fast) from pol)),
  ('WITH CHECK unverändert (row_allowed)', (select wc_legacy = 44 from pol), (select 'wc_legacy=' || wc_legacy from pol)),
  ('fast_* für authenticated ausführbar',
     coalesce(has_function_privilege('authenticated', to_regprocedure('consent_private.fast_subjects()')::oid, 'execute'), false)
     and coalesce(has_function_privilege('authenticated', to_regprocedure('consent_private.fast_babies()')::oid, 'execute'), false)
     and coalesce(has_function_privilege('authenticated', to_regprocedure('consent_private.fast_allowlist_mode()')::oid, 'execute'), false), ''),
  ('fast_* nicht für anon',
     not coalesce(has_function_privilege('anon', to_regprocedure('consent_private.fast_subjects()')::oid, 'execute'), false), ''),
  ('im Register', exists (select 1 from supabase_migrations.schema_migrations where version = '20270903000000'), '')
) t(pruefung, ok, detail);

do $$
declare b uuid; u uuid; t0 timestamptz; n int; ms numeric;
begin
  select s.baby_id into b from public.sleep_entries s where s.baby_id is not null
    group by s.baby_id order by count(*) desc limit 1;
  select bm.user_id into u from public.baby_members bm where bm.baby_id = b limit 1;
  if u is null then select bi.user_id into u from public.baby_info bi where bi.id = b; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  t0 := clock_timestamp();
  select count(*) into n from public.sleep_entries where baby_id = b;
  ms := round(extract(epoch from clock_timestamp() - t0)::numeric * 1000, 1);
  execute 'reset role';
  insert into _pc values ('sleep_entries größtes Baby als Mitglied', ms < 500, format('%s Zeilen in %s ms', n, ms));
end $$;

select * from _pc;
