-- "Geteilt"-Hinweis für Frag Lotti (07.12.2026)
-- consume_lotti_ai_quota meldet zusätzlich 'shared': true, wenn das Kontingent
-- zwischen Partnern geteilt wird. Das gilt für beide: den Partner, der über das
-- Familienabo bucht, und den Zahlenden, auf dessen Kontingent der Partner bucht.
-- Rein additiv: alte App-Versionen ignorieren das Feld.
-- Basis: Live-Definition aus 20260912185037 (unverändert bis auf 'shared').
BEGIN;

CREATE OR REPLACE FUNCTION subscription_private.quota_shared(p_user uuid, p_owner uuid, p_feature_key text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE partner uuid;
BEGIN
  IF p_user IS NULL OR p_owner IS NULL THEN RETURN false; END IF;
  IF p_owner <> p_user THEN RETURN true; END IF;
  SELECT b.user_id INTO partner FROM subscription_private.members a
    JOIN subscription_private.members b ON b.link_id=a.link_id AND b.user_id<>a.user_id
   WHERE a.user_id=p_user;
  RETURN partner IS NOT NULL AND subscription_private.quota_owner(partner, p_feature_key) IS NOT DISTINCT FROM p_user;
END $$;
REVOKE ALL ON FUNCTION subscription_private.quota_shared(uuid,uuid,text) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.consume_lotti_ai_quota(
  p_user_id UUID,
  p_baby_id UUID,
  p_request_id UUID,
  p_feature TEXT DEFAULT 'ask_lotti'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_minute_start TIMESTAMPTZ := date_trunc('minute', v_now);
  v_day_start TIMESTAMPTZ := date_trunc('day', v_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_month_start TIMESTAMPTZ := date_trunc('month', v_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_used INTEGER;
  v_owner UUID;
  v_shared BOOLEAN;
  v_existing_status TEXT;
BEGIN
  IF p_feature <> 'ask_lotti' THEN
    RAISE EXCEPTION 'unsupported feature';
  END IF;

  v_owner := subscription_private.quota_owner(p_user_id);
  IF v_owner IS NULL THEN RETURN jsonb_build_object('allowed',false,'code','not_entitled'); END IF;
  v_shared := subscription_private.quota_shared(p_user_id, v_owner, 'fragLotti');

  -- Serialize quota consumption per user and feature. This prevents parallel
  -- requests from passing a count-then-insert race.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_owner::TEXT || ':' || p_feature, 0));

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
  WHERE user_id = v_owner AND feature = p_feature
    AND window_kind = 'minute' AND window_start = v_minute_start;
  IF COALESCE(v_used, 0) >= 3 THEN
    RETURN jsonb_build_object('allowed', false, 'code', 'rate_limit', 'shared', v_shared, 'window', 'minute', 'retryAt', v_minute_start + INTERVAL '1 minute');
  END IF;

  SELECT used INTO v_used
  FROM public.lotti_ai_usage_buckets
  WHERE user_id = v_owner AND feature = p_feature
    AND window_kind = 'day' AND window_start = v_day_start;
  IF COALESCE(v_used, 0) >= 20 THEN
    RETURN jsonb_build_object('allowed', false, 'code', 'rate_limit', 'shared', v_shared, 'window', 'day', 'retryAt', v_day_start + INTERVAL '1 day');
  END IF;

  SELECT used INTO v_used
  FROM public.lotti_ai_usage_buckets
  WHERE user_id = v_owner AND feature = p_feature
    AND window_kind = 'month' AND window_start = v_month_start;
  IF COALESCE(v_used, 0) >= 300 THEN
    RETURN jsonb_build_object('allowed', false, 'code', 'rate_limit', 'shared', v_shared, 'window', 'month', 'retryAt', v_month_start + INTERVAL '1 month');
  END IF;

  INSERT INTO public.lotti_ai_usage_buckets (user_id, feature, window_kind, window_start, used, expires_at)
  VALUES
    (v_owner, p_feature, 'minute', v_minute_start, 1, v_minute_start + INTERVAL '2 minutes'),
    (v_owner, p_feature, 'day', v_day_start, 1, v_day_start + INTERVAL '2 days'),
    (v_owner, p_feature, 'month', v_month_start, 1, v_month_start + INTERVAL '2 months')
  ON CONFLICT (user_id, feature, window_kind, window_start)
  DO UPDATE SET used = public.lotti_ai_usage_buckets.used + 1;

  INSERT INTO public.lotti_ai_requests (
    user_id, baby_id, request_id, feature, status
  ) VALUES (
    p_user_id, p_baby_id, p_request_id, p_feature, 'accepted'
  );

  RETURN jsonb_build_object(
    'allowed', true,
    'shared', v_shared,
    'remaining', jsonb_build_object(
      'minute', 2 - COALESCE((SELECT used FROM public.lotti_ai_usage_buckets WHERE user_id = v_owner AND feature = p_feature AND window_kind = 'minute' AND window_start = v_minute_start), 1) + 1,
      'day', 19 - COALESCE((SELECT used FROM public.lotti_ai_usage_buckets WHERE user_id = v_owner AND feature = p_feature AND window_kind = 'day' AND window_start = v_day_start), 1) + 1,
      'month', 299 - COALESCE((SELECT used FROM public.lotti_ai_usage_buckets WHERE user_id = v_owner AND feature = p_feature AND window_kind = 'month' AND window_start = v_month_start), 1) + 1
    ),
    'resetsAt', jsonb_build_object(
      'minute', v_minute_start + INTERVAL '1 minute',
      'day', v_day_start + INTERVAL '1 day',
      'month', v_month_start + INTERVAL '1 month'
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_lotti_ai_quota(UUID, UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_lotti_ai_quota(UUID, UUID, UUID, TEXT) TO service_role;

COMMIT;
