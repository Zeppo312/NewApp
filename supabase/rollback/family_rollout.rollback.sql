-- Rückweg Familienabo (20260912185037, 20260924074150, 20260929074500,
-- 20270907000000, 20261127120000) -> Live-Stand vom 07.12.2026.
--
-- Funktionsdefinitionen, Policies und Rechte stammen aus der Produktions-DB
-- (pg_get_functiondef / pg_policies / proacl, abgefragt am 07.12.2026, PG 15.8).
--
-- VORHER, außerhalb der Datenbank (Reihenfolge wichtig):
--   1. Cronjob "reconcile-family-subscriptions" entfernen (cron.unschedule).
--   2. revenuecat-webhook auf Version 16 zurück (schreibt sonst paid_* in
--      gelöschte Spalten -> Fehler bei jedem Kauf-Ereignis).
--   3. ask-lotti / advisor-generate auf den Vorstand zurück, falls neu deployt.
--   family-subscription-access / reconcile-family-subscriptions dürfen stehen
--   bleiben (sie werden ohne P0001 bzw. ohne Cron nicht mehr aufgerufen).
--
-- Bewusste Abweichung vom Live-Stand: get_family_subscription_access() wird
-- NICHT gelöscht, sondern zum neutralen Platzhalter (immer status 'none').
-- Grund: Hat die App einmal 'none'/'active' gesehen, wertet sie einen
-- späteren 404 als Ausfall ('unavailable') und sperrt den Kauf bis zum
-- Neustart.
--
-- Nicht zurückgedreht (Absicht):
--   * die 4 beim Backfill beendeten Doppel-Verknüpfungen (bleiben 'rejected';
--     Wiederherstellung siehe Abschnitt 8 unten, nur auf ausdrückliche Entscheidung)
--   * vom Abgleich-Job angelegte leere entitlements-Zeilen (harmlos)
--   * während des Rollouts auf den Zahler gebuchtes Frag-Lotti-Kontingent
--   * lotti_ai_usage_buckets_feature_check (live schon ('ask_lotti','advisor'))
--
-- Aufruf: supabase/deploy/run-step.sh family-rollback (entfernt danach auch
-- die Registereinträge).

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';
SELECT pg_advisory_xact_lock(72481023001);

-- 1. Trigger
DROP TRIGGER IF EXISTS subscription_link_guard ON public.account_links;
DROP TRIGGER IF EXISTS subscription_paid_grace ON public.lotti_subscription_entitlements;

-- 2. Ersetzte Funktionen auf Live-Stand (CREATE OR REPLACE setzt auch
--    search_path, Volatilität und SECURITY zurück; Rechte siehe Abschnitt 6)
-- Live-Stand accept_invitation(uuid,uuid)
CREATE OR REPLACE FUNCTION public.accept_invitation(invitation_id uuid, user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  result jsonb;
BEGIN
  -- Prüfen, ob die Einladung existiert und gültig ist
  IF NOT EXISTS (
    SELECT 1 FROM public.account_links
    WHERE id = invitation_id
    AND status = 'pending'
    AND expires_at > NOW()
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Einladung nicht gefunden oder ungültig');
  END IF;

  -- Prüfen, ob der Benutzer versucht, seine eigene Einladung anzunehmen
  IF EXISTS (
    SELECT 1 FROM public.account_links
    WHERE id = invitation_id
    AND creator_id = user_id
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Sie können Ihre eigene Einladung nicht annehmen');
  END IF;

  -- Aktualisieren der Einladung
  UPDATE public.account_links
  SET
    invited_id = user_id,
    status = 'accepted',
    accepted_at = NOW()
  WHERE id = invitation_id
  RETURNING to_jsonb(account_links.*) INTO result;

  -- Erfolg zurückgeben
  RETURN jsonb_build_object('success', true, 'data', result);
END;
$function$;

-- Live-Stand get_linked_users_with_info(uuid)
CREATE OR REPLACE FUNCTION public.get_linked_users_with_info(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  -- Abrufen aller akzeptierten Verknüpfungen, bei denen der Benutzer beteiligt ist
  WITH user_links AS (
    SELECT
      al.id AS link_id,
      al.creator_id,
      al.invited_id,
      al.relationship_type,
      al.status,
      al.created_at,
      al.accepted_at,
      -- Bestimmen, welcher Benutzer der andere ist
      CASE
        WHEN al.creator_id = p_user_id THEN al.invited_id
        ELSE al.creator_id
      END AS other_user_id
    FROM
      public.account_links al
    WHERE
      (al.creator_id = p_user_id OR al.invited_id = p_user_id)
      AND al.status = 'accepted'
  )
  SELECT
    jsonb_agg(
      jsonb_build_object(
        'linkId', ul.link_id,
        'userId', ul.other_user_id,
        'firstName', p.first_name,
        'lastName', p.last_name,
        'userRole', p.user_role,
        'relationshipType', ul.relationship_type,
        'createdAt', ul.created_at,
        'acceptedAt', ul.accepted_at
      )
    ) INTO v_result
  FROM
    user_links ul
  LEFT JOIN
    public.profiles p ON ul.other_user_id = p.id;
  
  -- Wenn keine Verknüpfungen gefunden wurden, leeres Array zurückgeben
  IF v_result IS NULL THEN
    RETURN jsonb_build_object('success', true, 'linkedUsers', jsonb_build_array());
  END IF;
  
  -- Erfolg zurückgeben
  RETURN jsonb_build_object('success', true, 'linkedUsers', v_result);
END;
$function$;

-- Live-Stand get_user_invitations_with_info(uuid)
CREATE OR REPLACE FUNCTION public.get_user_invitations_with_info(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  -- Abrufen aller Einladungen des Benutzers mit Profilinformationen
  WITH user_invitations AS (
    SELECT
      al.*,
      -- Wenn der Benutzer der Ersteller ist, dann ist der andere Benutzer der Eingeladene
      CASE
        WHEN al.creator_id = p_user_id THEN al.invited_id
        ELSE al.creator_id
      END AS other_user_id
    FROM
      public.account_links al
    WHERE
      al.creator_id = p_user_id OR al.invited_id = p_user_id
  )
  SELECT
    jsonb_agg(
      jsonb_build_object(
        'id', ui.id,
        'creatorId', ui.creator_id,
        'invitedId', ui.invited_id,
        'invitationCode', ui.invitation_code,
        'status', ui.status,
        'createdAt', ui.created_at,
        'expiresAt', ui.expires_at,
        'acceptedAt', ui.accepted_at,
        'relationshipType', ui.relationship_type,
        'otherUserInfo', CASE
          WHEN ui.other_user_id IS NOT NULL THEN
            jsonb_build_object(
              'userId', p.id,
              'firstName', p.first_name,
              'lastName', p.last_name,
              'userRole', p.user_role
            )
          ELSE NULL
        END
      )
    ) INTO v_result
  FROM
    user_invitations ui
  LEFT JOIN
    public.profiles p ON ui.other_user_id = p.id;
  
  -- Wenn keine Einladungen gefunden wurden, leeres Array zurückgeben
  IF v_result IS NULL THEN
    RETURN jsonb_build_object('success', true, 'invitations', jsonb_build_array());
  END IF;
  
  -- Erfolg zurückgeben
  RETURN jsonb_build_object('success', true, 'invitations', v_result);
END;
$function$;

-- Live-Stand consume_lotti_ai_quota(uuid,uuid,uuid,text)
CREATE OR REPLACE FUNCTION public.consume_lotti_ai_quota(p_user_id uuid, p_baby_id uuid, p_request_id uuid, p_feature text DEFAULT 'ask_lotti'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_minute_start TIMESTAMPTZ := date_trunc('minute', v_now);
  v_day_start TIMESTAMPTZ := date_trunc('day', v_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_month_start TIMESTAMPTZ := date_trunc('month', v_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_used INTEGER;
  v_existing_status TEXT;
BEGIN
  IF p_feature <> 'ask_lotti' THEN
    RAISE EXCEPTION 'unsupported feature';
  END IF;

  -- Serialize quota consumption per user and feature. This prevents parallel
  -- requests from passing a count-then-insert race.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::TEXT || ':' || p_feature, 0));

  SELECT status INTO v_existing_status
  FROM public.lotti_ai_requests
  WHERE user_id = p_user_id AND request_id = p_request_id;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'code', 'duplicate_request',
      'requestStatus', v_existing_status
    );
  END IF;

  SELECT used INTO v_used
  FROM public.lotti_ai_usage_buckets
  WHERE user_id = p_user_id AND feature = p_feature
    AND window_kind = 'minute' AND window_start = v_minute_start;
  IF COALESCE(v_used, 0) >= 3 THEN
    RETURN jsonb_build_object('allowed', false, 'code', 'rate_limit', 'window', 'minute', 'retryAt', v_minute_start + INTERVAL '1 minute');
  END IF;

  SELECT used INTO v_used
  FROM public.lotti_ai_usage_buckets
  WHERE user_id = p_user_id AND feature = p_feature
    AND window_kind = 'day' AND window_start = v_day_start;
  IF COALESCE(v_used, 0) >= 20 THEN
    RETURN jsonb_build_object('allowed', false, 'code', 'rate_limit', 'window', 'day', 'retryAt', v_day_start + INTERVAL '1 day');
  END IF;

  SELECT used INTO v_used
  FROM public.lotti_ai_usage_buckets
  WHERE user_id = p_user_id AND feature = p_feature
    AND window_kind = 'month' AND window_start = v_month_start;
  IF COALESCE(v_used, 0) >= 300 THEN
    RETURN jsonb_build_object('allowed', false, 'code', 'rate_limit', 'window', 'month', 'retryAt', v_month_start + INTERVAL '1 month');
  END IF;

  INSERT INTO public.lotti_ai_usage_buckets (user_id, feature, window_kind, window_start, used, expires_at)
  VALUES
    (p_user_id, p_feature, 'minute', v_minute_start, 1, v_minute_start + INTERVAL '2 minutes'),
    (p_user_id, p_feature, 'day', v_day_start, 1, v_day_start + INTERVAL '2 days'),
    (p_user_id, p_feature, 'month', v_month_start, 1, v_month_start + INTERVAL '2 months')
  ON CONFLICT (user_id, feature, window_kind, window_start)
  DO UPDATE SET used = public.lotti_ai_usage_buckets.used + 1;

  INSERT INTO public.lotti_ai_requests (
    user_id, baby_id, request_id, feature, status
  ) VALUES (
    p_user_id, p_baby_id, p_request_id, p_feature, 'accepted'
  );

  RETURN jsonb_build_object(
    'allowed', true,
    'remaining', jsonb_build_object(
      'minute', 2 - COALESCE((SELECT used FROM public.lotti_ai_usage_buckets WHERE user_id = p_user_id AND feature = p_feature AND window_kind = 'minute' AND window_start = v_minute_start), 1) + 1,
      'day', 19 - COALESCE((SELECT used FROM public.lotti_ai_usage_buckets WHERE user_id = p_user_id AND feature = p_feature AND window_kind = 'day' AND window_start = v_day_start), 1) + 1,
      'month', 299 - COALESCE((SELECT used FROM public.lotti_ai_usage_buckets WHERE user_id = p_user_id AND feature = p_feature AND window_kind = 'month' AND window_start = v_month_start), 1) + 1
    ),
    'resetsAt', jsonb_build_object(
      'minute', v_minute_start + INTERVAL '1 minute',
      'day', v_day_start + INTERVAL '1 day',
      'month', v_month_start + INTERVAL '1 month'
    )
  );
END;
$function$;

-- Live-Stand consume_advisor_ai_quota(uuid)
CREATE OR REPLACE FUNCTION public.consume_advisor_ai_quota(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  own_tier text;
  is_admin_user boolean := false;
  used_count integer;
  day_start timestamptz;
BEGIN
  IF p_user_id IS NULL OR deletion_private.blocked(p_user_id) THEN
    RETURN jsonb_build_object('allowed', false, 'code', 'not_entitled');
  END IF;

  SELECT COALESCE(p.is_admin, false),
         CASE WHEN p.is_admin OR p.paywall_access_role = 'premium_tester' THEN 'premium'
              WHEN p.paywall_access_role = 'lite_tester' THEN 'lite'
              WHEN p.paywall_access_role IN ('tester', 'cooperation_partner') THEN 'standard' END
    INTO is_admin_user, own_tier
    FROM public.profiles p WHERE p.id = p_user_id;

  IF own_tier IS NULL THEN
    SELECT e.tier INTO own_tier FROM public.lotti_subscription_entitlements e
     WHERE e.user_id = p_user_id
       AND (e.expires_at IS NULL OR e.expires_at > clock_timestamp())
       AND COALESCE(e.product_id, '') NOT IN ('entl7a7b4e9838', 'LottiBabyAbo')
       AND e.checked_at BETWEEN clock_timestamp() - interval '24 hours' AND clock_timestamp();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.subscription_plan_features f
                  WHERE f.plan_key = own_tier AND f.feature_key = 'fuersorge' AND f.enabled) THEN
    RETURN jsonb_build_object('allowed', false, 'code', 'not_entitled');
  END IF;

  IF is_admin_user THEN
    RETURN jsonb_build_object('allowed', true, 'used', 0);
  END IF;

  day_start := date_trunc('day', clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  INSERT INTO public.lotti_ai_usage_buckets (user_id, feature, window_kind, window_start, used, expires_at)
    VALUES (p_user_id, 'advisor', 'day', day_start, 1, day_start + interval '2 days')
    ON CONFLICT (user_id, feature, window_kind, window_start) DO UPDATE
    SET used = public.lotti_ai_usage_buckets.used + 1
    WHERE public.lotti_ai_usage_buckets.used < 3
    RETURNING used INTO used_count;

  RETURN jsonb_build_object('allowed', used_count IS NOT NULL, 'used', COALESCE(used_count, 3));
END $function$;

-- Live-Stand caretaker_private.has_premium(uuid)
CREATE OR REPLACE FUNCTION caretaker_private.has_premium(p_user_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE profile record;
BEGIN
  SELECT is_admin, paywall_access_role INTO profile FROM public.profiles WHERE id = p_user_id;
  IF profile.is_admin IS TRUE OR profile.paywall_access_role = 'premium_tester' THEN RETURN true; END IF;
  IF profile.paywall_access_role IN ('lite_tester', 'tester', 'cooperation_partner') THEN RETURN false; END IF;
  RETURN EXISTS (SELECT 1 FROM public.lotti_subscription_entitlements
    WHERE user_id = p_user_id AND COALESCE(tier, CASE WHEN is_premium THEN 'premium' END) = 'premium'
      AND COALESCE(product_id, '') NOT IN ('entl7a7b4e9838', 'LottiBabyAbo')
      AND (expires_at IS NULL OR expires_at > now()));
END;
$function$;

-- 3. Familien-RPC als neutraler Platzhalter (wie 20270903100000)
CREATE OR REPLACE FUNCTION public.get_family_subscription_access()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO ''
AS $$ SELECT jsonb_build_object('schemaVersion', 1, 'userId', auth.uid(), 'status', 'none') $$;
REVOKE ALL ON FUNCTION public.get_family_subscription_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_family_subscription_access() TO authenticated;

-- 4. Neue Objekte entfernen (ohne CASCADE: unerwartete Abhängigkeiten sollen auffallen)
DROP FUNCTION IF EXISTS public.family_subscription_state(uuid);
DROP FUNCTION IF EXISTS public.claim_family_subscription_rechecks();
DROP FUNCTION IF EXISTS subscription_private.quota_owner(uuid, text);
DROP FUNCTION IF EXISTS subscription_private.family_state(uuid);
DROP FUNCTION IF EXISTS subscription_private.guard_link();
DROP FUNCTION IF EXISTS subscription_private.assign_slot(uuid, uuid);
DROP FUNCTION IF EXISTS subscription_private.invitation_code();
DROP FUNCTION IF EXISTS subscription_private.remember_paid_grace();
DROP TABLE IF EXISTS subscription_private.members;
DROP SCHEMA IF EXISTS subscription_private;

ALTER TABLE public.lotti_subscription_entitlements
  DROP CONSTRAINT IF EXISTS paid_grace_complete,
  DROP CONSTRAINT IF EXISTS paid_evidence_complete,
  DROP COLUMN IF EXISTS paid_grace_until,
  DROP COLUMN IF EXISTS paid_grace_tier,
  DROP COLUMN IF EXISTS paid_reconcile_attempted_at,
  DROP COLUMN IF EXISTS paid_verified_at,
  DROP COLUMN IF EXISTS paid_subscription_id,   -- entfernt auch Index subscription_paid_owner
  DROP COLUMN IF EXISTS paid_expires_at,
  DROP COLUMN IF EXISTS paid_tier;
DROP INDEX IF EXISTS public.subscription_paid_owner;
-- lotti_subscription_entitlements: live schon nur postgres/service_role -> Rechte unverändert.

-- 5. Policies account_links (RESTRICTIVE account_deletion_deny bleibt unberührt)
DROP POLICY IF EXISTS subscription_link_read   ON public.account_links;
DROP POLICY IF EXISTS subscription_link_insert ON public.account_links;
DROP POLICY IF EXISTS subscription_link_end    ON public.account_links;
DROP POLICY IF EXISTS subscription_link_delete ON public.account_links;
CREATE POLICY "Users can create invitation links" ON public.account_links
  AS PERMISSIVE FOR INSERT TO public WITH CHECK (auth.uid() = creator_id);
CREATE POLICY "Users can delete their own invitations" ON public.account_links
  AS PERMISSIVE FOR DELETE TO public USING (auth.uid() = creator_id);
CREATE POLICY "Users can update account links with invitation code" ON public.account_links
  AS PERMISSIVE FOR UPDATE TO public
  USING ((auth.uid() = creator_id) OR (auth.uid() = invited_id) OR ((invited_id IS NULL) AND (status = 'pending'::text)));
CREATE POLICY "Users can view their own account links" ON public.account_links
  AS PERMISSIVE FOR SELECT TO public USING ((auth.uid() = creator_id) OR (auth.uid() = invited_id));
CREATE POLICY account_links_select_involved ON public.account_links
  AS PERMISSIVE FOR SELECT TO authenticated USING ((creator_id = auth.uid()) OR (invited_id = auth.uid()));

-- 6. Rechte wie live (account_links: anon/authenticated = arwdDxt, keine Spaltenrechte;
--    REVOKE entfernt auch INSERT(...)/UPDATE(status))
REVOKE ALL ON public.account_links FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.account_links TO anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.accept_invitation(uuid,uuid),
  public.accept_invitation_and_sync_due_date(uuid,uuid),
  public.accept_invitation_with_info(uuid,uuid),
  public.debug_find_invitation_code(text),
  public.debug_list_all_invitations(),
  public.debug_reset_invitation(uuid),
  public.direct_update_invitation(uuid,uuid),
  public.get_linked_users_with_info(uuid),
  public.get_user_invitations_with_info(uuid),
  public.redeem_invitation_by_code(text,uuid),
  public.redeem_invitation_by_code_with_info(text,uuid),
  public.redeem_invitation_code_and_sync_due_date(text,uuid)
TO PUBLIC, anon, authenticated;
-- consume_lotti_ai_quota / consume_advisor_ai_quota: live nur postgres + service_role,
-- has_premium nur postgres -> wie nach der Migration, nichts zu tun.

-- 7. Kontrolle: kein Verweis mehr auf subscription_private, sonst Abbruch
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
             WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND p.prosrc LIKE '%subscription_private%') THEN
    RAISE EXCEPTION 'Rückweg unvollständig: Funktion verweist noch auf subscription_private';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- 8. OPTIONAL, eigene Transaktion, nur auf ausdrückliche Entscheidung:
--    die 4 beim Backfill beendeten Doppel-Verknüpfungen wiederherstellen.
-- UPDATE public.account_links a SET status = 'accepted'
--   FROM (SELECT DISTINCT ON (record_id) record_id FROM public.account_links_audit_log
--          WHERE action = 'UPDATE' AND changed_by IS NULL
--            AND old_data->>'status' = 'accepted' AND new_data->>'status' = 'rejected'
--            AND changed_at >= '<Zeitpunkt Backfill>' ORDER BY record_id, changed_at) x
--  WHERE a.id = x.record_id AND a.status = 'rejected';
