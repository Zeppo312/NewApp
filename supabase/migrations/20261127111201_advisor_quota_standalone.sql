-- Lottis Fürsorge: KI-Tageskontingent ohne Familienabo.
--
-- Die seit 03.10.2026 deployte Edge Function advisor-generate ruft
-- consume_advisor_ai_quota auf. Die Funktion kam bisher nur mit der noch nicht
-- ausgerollten Familienabo-Migration 20260912185037. Ohne sie antwortet
-- advisor-generate allen Nutzern mit KI-Einwilligung mit 503 (quota_unavailable).
--
-- Diese Migration legt dieselbe Funktion ohne Familienlogik an: gleiche Signatur,
-- gleiche Rückgabe ({allowed, used} bzw. {allowed:false, code:'not_entitled'}),
-- gleiche Grenze von 3 KI-Texten pro Tag (UTC). Das Kontingent zählt pro Nutzer.
-- 20260912185037 ersetzt sie beim Familien-Rollout per CREATE OR REPLACE durch
-- die Version, die bei Familien das Kontingent des zahlenden Partners nutzt.
--
-- Tarifprüfung wie subscription_private.quota_owner (20260924074150) ohne Familie:
-- Sonderrollen zuerst, sonst gecachter Tarif (nicht abgelaufen, keine Alt-Produkte,
-- höchstens 24 h alt). advisor-generate aktualisiert diesen Cache unmittelbar vorher
-- über verifySubscriptionFeatureAccess.
BEGIN;

ALTER TABLE public.lotti_ai_usage_buckets DROP CONSTRAINT IF EXISTS lotti_ai_usage_buckets_feature_check;
ALTER TABLE public.lotti_ai_usage_buckets ADD CONSTRAINT lotti_ai_usage_buckets_feature_check
  CHECK (feature IN ('ask_lotti', 'advisor'));

CREATE OR REPLACE FUNCTION public.consume_advisor_ai_quota(p_user_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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
END $$;

REVOKE ALL ON FUNCTION public.consume_advisor_ai_quota(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_advisor_ai_quota(uuid) TO service_role;

COMMIT;
