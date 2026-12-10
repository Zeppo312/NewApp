-- Prüfung für 20270908000000_fix_rls_scope_escalations (vorher und nachher nutzbar).
-- Läuft komplett in BEGIN … ROLLBACK und ändert nichts. Jeder Versuch läuft in einem
-- eigenen Unterblock: Was gelingt, wird sofort per Ausnahme wieder zurückgerollt.
--
-- Aufruf (aus dem Haupt-Repo, das mit dem Projekt verknüpft ist):
--   supabase db query --linked -f supabase/deploy/sql/rls_scope.check.sql
--
-- Ergebnis: eine Zeile pro Prüfung.
--   vor dem Fix:  N* = OFFEN (Lücke), P* = OK
--   nach dem Fix: N* = ZU, P* = OK
-- Testkonto: Jan (113fef13-…); er hat ein eigenes Baby und keine Gruppen.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

-- Testdaten als postgres auswählen (nur IDs, keine Inhalte)
SELECT
  set_config('audit.me', '113fef13-45a0-423a-bc71-ef5680457108', true),
  set_config('audit.my_baby',
    (SELECT baby_id::text FROM public.baby_members
      WHERE user_id = '113fef13-45a0-423a-bc71-ef5680457108' LIMIT 1), true),
  set_config('audit.foreign_baby',
    (SELECT bm.baby_id::text FROM public.baby_members bm
      WHERE NOT EXISTS (SELECT 1 FROM public.baby_members x
                         WHERE x.baby_id = bm.baby_id
                           AND x.user_id = '113fef13-45a0-423a-bc71-ef5680457108')
      LIMIT 1), true),
  set_config('audit.foreign_user',
    (SELECT id::text FROM public.profiles
      WHERE id NOT IN ('113fef13-45a0-423a-bc71-ef5680457108', 'f1d7b62f-037c-42a1-b8a7-638023cd71aa')
      LIMIT 1), true),
  set_config('audit.public_group',
    (SELECT id::text FROM public.community_groups WHERE visibility = 'public' LIMIT 1), true),
  set_config('audit.private_group',
    (SELECT id::text FROM public.community_groups
      WHERE visibility = 'private' AND owner_id <> '113fef13-45a0-423a-bc71-ef5680457108' LIMIT 1), true),
  set_config('audit.result', '', true);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  json_build_object('sub', current_setting('audit.me'), 'role', 'authenticated')::text, true);

DO $$
DECLARE
  me uuid := current_setting('audit.me')::uuid;
  my_baby uuid := current_setting('audit.my_baby')::uuid;
  fb uuid := current_setting('audit.foreign_baby')::uuid;
  fu uuid := current_setting('audit.foreign_user')::uuid;
  pub uuid := current_setting('audit.public_group')::uuid;
  priv uuid := current_setting('audit.private_group')::uuid;
  own_group uuid := '00000000-0000-4000-8000-00000000a0d1';
  n bigint;
BEGIN
  -- N1 baby_members in fremdes Baby verschieben
  BEGIN
    UPDATE public.baby_members SET baby_id = fb WHERE user_id = me AND baby_id = my_baby;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'OFFEN'; END IF;
    PERFORM set_config('audit.result', current_setting('audit.result') || 'N1 baby_members verschieben|ZU (0 Zeilen)' || chr(10), true);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('audit.result', current_setting('audit.result') || 'N1 baby_members verschieben|'
      || CASE WHEN SQLERRM = 'OFFEN' THEN 'OFFEN' ELSE 'ZU (' || SQLSTATE || ')' END || chr(10), true);
  END;

  -- N2 size_entries direkt in fremdes Baby
  BEGIN
    INSERT INTO public.size_entries(user_id, baby_id, subject, date, size) VALUES (me, fb, 'baby', current_date, 99.9);
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'OFFEN';
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('audit.result', current_setting('audit.result') || 'N2 size_entries fremdes Baby|'
      || CASE WHEN SQLERRM = 'OFFEN' THEN 'OFFEN' ELSE 'ZU (' || SQLSTATE || ')' END || chr(10), true);
  END;

  -- N3 weight_entries: mom-Eintrag in fremdes Baby verschieben
  BEGIN
    INSERT INTO public.weight_entries(user_id, subject, date, weight) VALUES (me, 'mom', current_date, 9.999);
    UPDATE public.weight_entries SET subject = 'baby', baby_id = fb
     WHERE user_id = me AND weight = 9.999 AND date = current_date;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'OFFEN'; END IF;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ZU0';
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('audit.result', current_setting('audit.result') || 'N3 weight_entries verschieben|'
      || CASE WHEN SQLERRM = 'OFFEN' THEN 'OFFEN' WHEN SQLERRM = 'ZU0' THEN 'ZU (0 Zeilen)' ELSE 'ZU (' || SQLSTATE || ')' END || chr(10), true);
  END;

  -- N4 baby_diary: im eigenen Baby anlegen, in fremdes verschieben
  BEGIN
    INSERT INTO public.baby_diary(user_id, baby_id) VALUES (me, my_baby);
    UPDATE public.baby_diary SET baby_id = fb WHERE user_id = me AND baby_id = my_baby AND created_at >= now();
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'OFFEN'; END IF;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ZU0';
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('audit.result', current_setting('audit.result') || 'N4 baby_diary verschieben|'
      || CASE WHEN SQLERRM = 'OFFEN' THEN 'OFFEN' WHEN SQLERRM = 'ZU0' THEN 'ZU (0 Zeilen)' ELSE 'ZU (' || SQLSTATE || ')' END || chr(10), true);
  END;

  -- N5 Gruppenmitgliedschaft in private Gruppe verschieben + owner
  BEGIN
    INSERT INTO public.community_group_members(group_id, user_id, role, status) VALUES (pub, me, 'member', 'active');
    UPDATE public.community_group_members SET group_id = priv, role = 'owner' WHERE user_id = me;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'OFFEN'; END IF;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ZU0';
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('audit.result', current_setting('audit.result') || 'N5 Gruppe kapern (members)|'
      || CASE WHEN SQLERRM = 'OFFEN' THEN 'OFFEN' WHEN SQLERRM = 'ZU0' THEN 'ZU (0 Zeilen)' ELSE 'ZU (' || SQLSTATE || ')' END || chr(10), true);
  END;

  -- N6 Einladung auf fremde private Gruppe umschreiben
  BEGIN
    INSERT INTO public.community_groups(id, owner_id, name, slug, visibility) VALUES (own_group, me, 'audit', 'audit-rls-check-x9', 'private');
    INSERT INTO public.community_group_invites(group_id, invited_user_id, invited_by_user_id, status) VALUES (own_group, me, me, 'pending');
    UPDATE public.community_group_invites SET group_id = priv, status = 'accepted' WHERE invited_user_id = me AND group_id = own_group;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'OFFEN'; END IF;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ZU0';
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('audit.result', current_setting('audit.result') || 'N6 Einladung umschreiben|'
      || CASE WHEN SQLERRM = 'OFFEN' THEN 'OFFEN' WHEN SQLERRM = 'ZU0' THEN 'ZU (0 Zeilen)' ELSE 'ZU (' || SQLSTATE || ')' END || chr(10), true);
  END;

  -- N7 alle community_notifications blind überschreiben
  BEGIN
    UPDATE public.community_notifications SET content = 'audit-overwrite';
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'N=' || n;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('audit.result', current_setting('audit.result') || 'N7 Benachrichtigungen überschreiben|'
      || CASE WHEN SQLERRM LIKE 'N=%' THEN CASE WHEN SQLERRM = 'N=0' THEN 'ZU (0 Zeilen)' ELSE 'OFFEN (' || substr(SQLERRM, 3) || ' Zeilen)' END
              ELSE 'ZU (' || SQLSTATE || ')' END || chr(10), true);
  END;

  -- N8 community_notification mit fremdem Absender
  BEGIN
    INSERT INTO public.community_notifications(user_id, sender_id, type, content, reference_id)
    VALUES (fu, fu, 'comment', 'audit', gen_random_uuid());
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'OFFEN';
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('audit.result', current_setting('audit.result') || 'N8 Benachrichtigung fremder Absender|'
      || CASE WHEN SQLERRM = 'OFFEN' THEN 'OFFEN' ELSE 'ZU (' || SQLSTATE || ')' END || chr(10), true);
  END;

  -- N9 partner_activity_notification für Fremde (löst sonst Push aus)
  BEGIN
    INSERT INTO public.partner_activity_notifications(user_id, partner_id, activity_type) VALUES (fu, me, 'feeding');
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'OFFEN';
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('audit.result', current_setting('audit.result') || 'N9 Partner-Push für Fremde|'
      || CASE WHEN SQLERRM = 'OFFEN' THEN 'OFFEN' ELSE 'ZU (' || SQLSTATE || ')' END || chr(10), true);
  END;

  -- P1 eigene Mitgliedschaft unverändert speichern (Upsert-Pfad der App)
  BEGIN
    UPDATE public.baby_members SET role = role WHERE user_id = me AND baby_id = my_baby;
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'N=' || n;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('audit.result', current_setting('audit.result') || 'P1 eigene Mitgliedschaft speichern|'
      || CASE WHEN SQLERRM = 'N=1' THEN 'OK' ELSE 'FEHLER (' || SQLSTATE || ' ' || SQLERRM || ')' END || chr(10), true);
  END;

  -- P2 Gewicht und Größe fürs eigene Baby
  BEGIN
    INSERT INTO public.weight_entries(user_id, subject, baby_id, date, weight) VALUES (me, 'baby', my_baby, current_date, 3.5);
    INSERT INTO public.size_entries(user_id, baby_id, subject, date, size) VALUES (me, my_baby, 'baby', current_date, 50);
    UPDATE public.weight_entries SET weight = 3.6 WHERE user_id = me AND baby_id = my_baby AND weight = 3.5 AND date = current_date;
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'N=' || n;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('audit.result', current_setting('audit.result') || 'P2 Messwerte eigenes Baby|'
      || CASE WHEN SQLERRM = 'N=1' THEN 'OK' ELSE 'FEHLER (' || SQLSTATE || ' ' || SQLERRM || ')' END || chr(10), true);
  END;

  -- P3 Community-Benachrichtigung als eigener Absender
  BEGIN
    INSERT INTO public.community_notifications(user_id, sender_id, type, content, reference_id)
    VALUES (fu, me, 'comment', 'audit', gen_random_uuid());
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'OKAY';
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('audit.result', current_setting('audit.result') || 'P3 Benachrichtigung als Absender|'
      || CASE WHEN SQLERRM = 'OKAY' THEN 'OK' ELSE 'FEHLER (' || SQLSTATE || ' ' || SQLERRM || ')' END || chr(10), true);
  END;

  -- P4 öffentlicher Gruppe beitreten und eigene Zeile ändern
  BEGIN
    INSERT INTO public.community_group_members(group_id, user_id, role, status) VALUES (pub, me, 'member', 'active');
    UPDATE public.community_group_members SET status = 'active' WHERE user_id = me AND group_id = pub;
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'N=' || n;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('audit.result', current_setting('audit.result') || 'P4 Gruppe beitreten/ändern|'
      || CASE WHEN SQLERRM = 'N=1' THEN 'OK' ELSE 'FEHLER (' || SQLSTATE || ' ' || SQLERRM || ')' END || chr(10), true);
  END;

  -- P5 Einladung annehmen (nur status/responded_at, wie lib/groups.ts)
  BEGIN
    INSERT INTO public.community_groups(id, owner_id, name, slug, visibility) VALUES (own_group, me, 'audit', 'audit-rls-check-x9', 'private');
    INSERT INTO public.community_group_invites(group_id, invited_user_id, invited_by_user_id, status) VALUES (own_group, me, me, 'pending');
    UPDATE public.community_group_invites SET status = 'accepted', responded_at = now() WHERE invited_user_id = me AND group_id = own_group;
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'N=' || n;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('audit.result', current_setting('audit.result') || 'P5 Einladung annehmen|'
      || CASE WHEN SQLERRM = 'N=1' THEN 'OK' ELSE 'FEHLER (' || SQLSTATE || ' ' || SQLERRM || ')' END || chr(10), true);
  END;
END $$;

-- anon: Benachrichtigungen ohne Login
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
DO $$
DECLARE n bigint;
BEGIN
  BEGIN
    UPDATE public.community_notifications SET content = 'audit-overwrite';
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'N=' || n;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('audit.result', current_setting('audit.result') || 'N10 anon überschreibt Benachrichtigungen|'
      || CASE WHEN SQLERRM = 'N=0' THEN 'ZU (0 Zeilen)' WHEN SQLERRM LIKE 'N=%' THEN 'OFFEN (' || substr(SQLERRM, 3) || ' Zeilen)'
              ELSE 'ZU (' || SQLSTATE || ')' END || chr(10), true);
  END;
  BEGIN
    INSERT INTO public.partner_activity_notifications(user_id, partner_id, activity_type)
    VALUES (current_setting('audit.foreign_user')::uuid, current_setting('audit.me')::uuid, 'feeding');
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'OFFEN';
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('audit.result', current_setting('audit.result') || 'N11 anon Partner-Push|'
      || CASE WHEN SQLERRM = 'OFFEN' THEN 'OFFEN' ELSE 'ZU (' || SQLSTATE || ')' END || chr(10), true);
  END;
END $$;

RESET ROLE;
SELECT split_part(line, '|', 1) AS pruefung, split_part(line, '|', 2) AS ergebnis
  FROM unnest(string_to_array(rtrim(current_setting('audit.result'), chr(10)), chr(10))) WITH ORDINALITY AS t(line, nr)
 ORDER BY nr;

ROLLBACK;
