-- Prüfkörper für den Familienabo-Rollout (run-step.sh family-dryrun).
-- Läuft NACH den fünf Familien-Migrationen in derselben Transaktion und endet
-- IMMER mit RAISE EXCEPTION -> alles wird verworfen (auch die Test-Einladungen).
-- Keine personenbezogenen Daten in der Ausgabe: nur Zähler und ID-Präfixe.
do $$
declare
  a uuid; c uuid; partner uuid; link uuid; real_link uuid; code text; code2 text; code3 text;
  res jsonb; n int; n2 int; err text;
  checks text[] := '{}'; ok boolean := true;
begin
  -- 1) Übernahme der Bestandspaare
  select count(*), count(distinct link_id) into n, n2 from subscription_private.members;
  if n = 2*n2 and n2 between 45 and 60 then checks := checks || format('backfill: %s Paare, %s Plätze', n2, n);
  else ok := false; checks := checks || format('BACKFILL unerwartet: %s Plätze / %s Links', n, n2); end if;
  select count(*) into n from (select link_id from subscription_private.members group by 1 having count(*)<>2) x;
  if n = 0 then checks := checks || 'jede Verknüpfung genau 2 Plätze'::text;
  else ok := false; checks := checks || format('INKONSISTENT: %s Links ohne 2 Plätze', n); end if;

  -- 2) family_state / quota_owner laufen für alle Mitglieder ohne Fehler
  begin
    perform subscription_private.family_state(m.user_id) from subscription_private.members m;
    perform subscription_private.quota_owner(m.user_id) from subscription_private.members m;
    perform caretaker_private.has_premium(m.user_id) from subscription_private.members m;
    checks := checks || 'family_state/quota_owner/has_premium für alle Mitglieder ok'::text;
  exception when others then
    ok := false; checks := checks || format('FAMILY_STATE-FEHLER: %s', sqlerrm);
  end;
  select count(*) into n from subscription_private.members m
   where subscription_private.family_state(m.user_id)->>'status' not in ('none','stale','active');
  if n > 0 then ok := false; checks := checks || format('%s unerwartete Status', n); end if;

  -- Testpersonen: A = Mitglied mit Platz; C = Konto ohne jede Verknüpfung
  select m.user_id, m.link_id into a, real_link from subscription_private.members m order by m.user_id limit 1;
  select b.user_id into partner from subscription_private.members b where b.link_id = real_link and b.user_id <> a;
  select u.id into c from auth.users u
   where not exists (select 1 from public.account_links l where u.id in (l.creator_id, l.invited_id))
     and not deletion_private.blocked(u.id)
     and exists (select 1 from public.profiles p where p.id = u.id)
   order by u.created_at desc limit 1;

  -- Codes vorab als Superuser erzeugen (subscription_private ist für authenticated gesperrt)
  code := subscription_private.invitation_code();
  code3 := subscription_private.invitation_code();

  -- 3) RPC als echter Nutzer (Rolle authenticated): Vertragsformat bzw. P0001
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    res := public.get_family_subscription_access();
    if res->>'schemaVersion' = '1' and res->>'userId' = a::text and res->>'status' in ('none','active')
       and not res ? 'sponsorId' then checks := checks || format('RPC als Mitglied: %s', res->>'status');
    else ok := false; checks := checks || format('RPC FALSCH: %s', res); end if;
  exception when others then
    if sqlstate = 'P0001' and sqlerrm = 'family_verification_required' then
      checks := checks || 'RPC als Mitglied: P0001 (stale, erwartet vor erstem Abgleich)'::text;
    else ok := false; checks := checks || format('RPC-FEHLER %s %s', sqlstate, sqlerrm); end if;
  end;
  -- Sichtbarkeit: nur eigene Verknüpfungen
  select count(*) into n from public.account_links;
  select count(*) into n2 from public.account_links where a in (creator_id, invited_id);
  if n = n2 then checks := checks || format('RLS: Mitglied sieht nur eigene Links (%s)', n);
  else ok := false; checks := checks || format('RLS LECK: sieht %s, eigene %s', n, n2); end if;

  -- 4) Einladung erstellen: 8-stelliger App-Code bleibt, ungültiger Code wird ersetzt
  insert into public.account_links(creator_id, invitation_code, relationship_type)
    values (a, code, 'partner') returning id into link;
  select invitation_code into code2 from public.account_links where id = link;
  if code2 = code then checks := checks || 'App-Code (8 Zeichen) bleibt erhalten'::text;
  else ok := false; checks := checks || format('CODE ersetzt: %s -> %s', code, code2); end if;
  insert into public.account_links(creator_id, invitation_code, relationship_type)
    values (a, 'abc', 'partner') returning invitation_code into code2;
  if code2 ~ '^[A-HJ-NP-Z2-9]{8}$' then checks := checks || 'ungültiger Code -> 8-stelliger Ersatz'::text;
  else ok := false; checks := checks || format('ERSATZCODE falsch: %s', code2); end if;
  -- Spaltenrechte: status darf beim Insert nicht gesetzt werden
  begin
    insert into public.account_links(creator_id, invitation_code, relationship_type, status)
      values (a, code3, 'partner', 'accepted');
    ok := false; checks := checks || 'INSERT mit status erlaubt (FALSCH)'::text;
  exception when insufficient_privilege then checks := checks || 'INSERT mit status verweigert'::text;
  end;
  execute 'reset role';

  -- 5) Eigene Einladung annehmen -> deutsche Meldung
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  res := public.accept_invitation(link, a);
  execute 'reset role';
  if res->>'error' = 'Sie können Ihre eigene Einladung nicht annehmen' then checks := checks || 'eigene Einladung: deutsche Meldung'::text;
  else ok := false; checks := checks || format('EIGENE EINLADUNG: %s', res); end if;

  -- 6) C nimmt A's Einladung an: Verknüpfung klappt, A hat schon Platz -> kein neuer Platz, kein Fehler
  if c is null then
    checks := checks || 'kein unverknüpftes Testkonto gefunden, Annahme-Test übersprungen'::text;
  else
    perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    res := public.accept_invitation(link, c);
    execute 'reset role';
    if (res->>'success')::boolean and not exists (select 1 from subscription_private.members where user_id = c) then
      checks := checks || 'zweite Verknüpfung angenommen, ohne Platz (kein members_pkey-Fehler)'::text;
    else ok := false; checks := checks || format('ZWEITE VERKNÜPFUNG: %s', res); end if;

    -- 7) A trennt die echte Verknüpfung -> Plätze frei, Nachrücken nur mit gemeinsamem Baby
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    update public.account_links set status = 'rejected' where id = real_link;
    execute 'reset role';
    if not exists (select 1 from subscription_private.members where link_id = real_link) then
      checks := checks || format('Trennen gibt Plätze frei; A danach %s', case when exists (select 1 from subscription_private.members where user_id=a) then 'mit Platz (nachgerückt)' else 'ohne Platz' end);
    else ok := false; checks := checks || 'TRENNEN: Plätze nicht entfernt'::text; end if;
  end if;

  -- 8) Fremde Verknüpfung ändern ist verboten (ID vorher als Superuser ermitteln)
  select l.id into link from public.account_links l
   where l.status = 'accepted' and a <> l.creator_id and a is distinct from l.invited_id limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  update public.account_links set status = 'rejected' where id = link;
  get diagnostics n = row_count;
  execute 'reset role';
  if n = 0 then checks := checks || 'fremde Verknüpfung nicht änderbar'::text;
  else ok := false; checks := checks || format('FREMDE VERKNÜPFUNG GEÄNDERT: %s', n); end if;

  -- 9) Kulanz-Trigger: positiv -> negativ setzt höchstens 24 h
  update public.lotti_subscription_entitlements
     set paid_tier = 'standard', paid_expires_at = now() + interval '30 days',
         paid_subscription_id = 'dryrun-' || gen_random_uuid(), paid_verified_at = now()
   where user_id = a;
  if not found then
    insert into public.lotti_subscription_entitlements(user_id, source, paid_tier, paid_expires_at, paid_subscription_id, paid_verified_at)
      values (a, 'revenuecat_api', 'standard', now() + interval '30 days', 'dryrun-' || gen_random_uuid(), now());
  end if;
  update public.lotti_subscription_entitlements
     set paid_tier = null, paid_expires_at = null, paid_subscription_id = null, paid_verified_at = now()
   where user_id = a;
  select count(*) into n from public.lotti_subscription_entitlements
   where user_id = a and paid_grace_tier = 'standard'
     and paid_grace_until between now() + interval '23 hours 59 minutes' and now() + interval '24 hours 1 minute';
  if n = 1 then checks := checks || 'Kulanz: Erstattung -> 24 h'::text;
  else ok := false; checks := checks || 'KULANZ falsch gesetzt'::text; end if;

  -- 10) Abgleich-Warteschlange
  begin
    select count(*) into n from public.claim_family_subscription_rechecks();
    checks := checks || format('Abgleich-Warteschlange liefert %s', n);
  exception when others then ok := false; checks := checks || format('CLAIM-FEHLER: %s', sqlerrm);
  end;

  raise exception 'DRYRUN_%: %', case when ok then 'OK' else 'FEHLER' end, array_to_string(checks, E'\n - ');
end $$;
