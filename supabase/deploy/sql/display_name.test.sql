-- Testkörper für 20270903100001_profiles_display_name_compat.sql.
-- Läuft NACH der Migration in derselben Transaktion und endet IMMER mit
-- RAISE EXCEPTION -> die Transaktion wird verworfen.
-- Vorher (display_name.pre.sql) wird _star_keys mit den alten Spalten angelegt.
-- Spielt die profiles-Abfragen von 1.0.25/1.0.23 (getLinkedUsersAlternative)
-- als echte Partner-Nutzer nach und vergleicht mit dem heutigen Fallback.
do $$
declare
  fp_before jsonb := (select fp from _fp_before);
  fp_after jsonb := pg_temp.schema_fingerprint('{}', array['public.profiles.display_name']);
  r record;
  first_try text;
  fallback text;
  star_keys_before text;
  star_keys_after text;
  checks text[] := '{}';
  ok boolean := true;
  n int := 0;
begin
  if fp_before <> fp_after then ok := false; checks := checks || format('FINGERPRINT abweichend: %s vs %s', fp_before, fp_after);
  else checks := checks || 'fingerprint unverändert (außer neuer Spalte)'::text; end if;

  star_keys_before := (select keys from _star_keys);

  for r in
    select l.creator_id as me, l.invited_id as partner
    from public.account_links l
    where l.status = 'accepted' and l.invited_id is not null
    order by l.accepted_at desc nulls last limit 5
  loop
    perform set_config('request.jwt.claims', json_build_object('sub', r.me, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    -- 1.0.25-Erstversuch (heute 42703)
    select string_agg(coalesce(p.display_name, nullif(trim(coalesce(p.first_name,'') || ' ' || coalesce(p.last_name,'')), ''), 'Unbekannter Benutzer'), ',' order by p.id)
      into first_try from public.profiles p where p.id in (r.partner);
    -- heutiger Fallback ohne display_name
    select string_agg(coalesce(nullif(trim(coalesce(p.first_name,'') || ' ' || coalesce(p.last_name,'')), ''), 'Unbekannter Benutzer'), ',' order by p.id)
      into fallback from public.profiles p where p.id in (r.partner);
    select string_agg(k, ',' order by k) into star_keys_after
      from (select jsonb_object_keys(to_jsonb(p)) k from public.profiles p where p.id = r.me) s;
    execute 'reset role';
    n := n + 1;
    if first_try is distinct from fallback then ok := false; checks := checks || format('Paar %s: Name weicht ab', n); end if;
  end loop;
  checks := checks || format('%s Partnerpaare: Anzeigename identisch zum heutigen Fallback', n);

  if star_keys_after is distinct from (select string_agg(k, ',' order by k) from (select unnest(string_to_array(star_keys_before, ',') || 'display_name'::text) k) s) then
    ok := false; checks := checks || format('select * Schlüssel unerwartet: %s', star_keys_after);
  else checks := checks || 'select * = alte Spalten + display_name (null)'::text; end if;

  if exists (select 1 from public.profiles where display_name is not null) then
    ok := false; checks := checks || 'display_name nicht überall NULL'::text;
  end if;

  raise exception 'TEST_RESULT %: %', case when ok then 'PASS' else 'FAIL' end, array_to_string(checks, ' | ');
end $$;
