-- Nur lesend, direkt nach family-stub-apply.
create temp table _pc as
select * from (values
  ('RPC vorhanden', to_regprocedure('public.get_family_subscription_access()') is not null, ''),
  ('authenticated darf ausführen', coalesce(has_function_privilege('authenticated', to_regprocedure('public.get_family_subscription_access()')::oid, 'execute'), false), ''),
  ('anon darf NICHT ausführen', not coalesce(has_function_privilege('anon', to_regprocedure('public.get_family_subscription_access()')::oid, 'execute'), false), ''),
  ('liest keine Tabelle (SQL, invoker)',
     (select p.prolang = (select oid from pg_language where lanname = 'sql') and not p.prosecdef
      from pg_proc p where p.oid = to_regprocedure('public.get_family_subscription_access()')), ''),
  ('im Register', exists (select 1 from supabase_migrations.schema_migrations where version = '20270903100000'), '')
) t(pruefung, ok, detail);

do $$
declare u uuid; res jsonb;
begin
  select id into u from public.profiles order by updated_at desc nulls last limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  if to_regprocedure('public.get_family_subscription_access()') is null then execute 'reset role'; insert into _pc values ('Antwort = none im Vertragsformat', false, 'RPC fehlt'); return; end if;
  execute 'select public.get_family_subscription_access()' into res;
  execute 'reset role';
  insert into _pc values ('Antwort = none im Vertragsformat',
    res = jsonb_build_object('schemaVersion', 1, 'userId', u, 'status', 'none'), res::text);
end $$;

select * from _pc;
-- Danach in edge_logs (siehe PLAN): /rest/v1/rpc/get_family_subscription_access
-- muss von 404 auf 200 wechseln, ohne neue 4xx/5xx.
