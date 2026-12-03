-- Testkörper für 20270903100000_family_access_neutral_stub.sql.
-- Läuft NACH der Migration in derselben Transaktion (run-step.sh family-stub-test)
-- und endet IMMER mit RAISE EXCEPTION -> die Transaktion wird verworfen.
do $$
declare
  fp_before jsonb := (select fp from _fp_before);
  fp_after jsonb := pg_temp.schema_fingerprint(array['public.get_family_subscription_access']);
  u uuid;
  res jsonb;
  res_anon text;
  checks text[] := '{}';
  ok boolean := true;
begin
  -- 1) Additiv: außer der neuen Funktion hat sich nichts verändert.
  if fp_before <> fp_after then ok := false; checks := checks || format('FINGERPRINT abweichend: %s vs %s', fp_before, fp_after);
  else checks := checks || 'fingerprint unverändert'::text; end if;

  -- 2) Antwort als echter Nutzer (Rolle authenticated, JWT-Claims wie PostgREST).
  --    Wir nehmen 3 Nutzer, die heute die RPC aufrufen würden (zuletzt aktiv).
  for u in select id from public.profiles order by updated_at desc nulls last limit 3 loop
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    res := public.get_family_subscription_access();
    execute 'reset role';
    -- Genau die Prüfung aus parseFamilyAccess(): schemaVersion 1, userId = eigener Nutzer, status none
    if res->>'schemaVersion' = '1' and res->>'userId' = u::text and res->>'status' = 'none'
       and (select count(*) from jsonb_object_keys(res)) = 3 then
      checks := checks || format('user %s -> none ok', left(u::text, 8));
    else ok := false; checks := checks || format('user %s -> FALSCH %s', left(u::text, 8), res); end if;
  end loop;

  -- 3) anon darf die Funktion nicht ausführen (wie heute: nicht vorhanden).
  if has_function_privilege('anon', 'public.get_family_subscription_access()', 'execute') then
    ok := false; checks := checks || 'anon hat EXECUTE'::text;
  else checks := checks || 'anon ohne EXECUTE'::text; end if;
  if not has_function_privilege('authenticated', 'public.get_family_subscription_access()', 'execute') then
    ok := false; checks := checks || 'authenticated ohne EXECUTE'::text;
  end if;

  raise exception 'TEST_RESULT %: %', case when ok then 'PASS' else 'FAIL' end, array_to_string(checks, ' | ');
end $$;
