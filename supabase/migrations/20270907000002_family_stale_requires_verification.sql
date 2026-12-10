-- Nimmt den Notfall-Übergang 20270907000001 zurück (07.12.2026), nachdem
-- family-subscription-access und reconcile-family-subscriptions deployt sind
-- und der Abgleich-Cron (family-subscription-rechecks) läuft.
-- Soll-Verhalten wie 20260912185037: 'stale' -> P0001 family_verification_required,
-- die App fragt dann die Edge Function, die beim Zahler neu prüft.
BEGIN;
CREATE OR REPLACE FUNCTION public.get_family_subscription_access() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
  result := subscription_private.family_state(auth.uid());
  IF result->>'status'='stale' THEN RAISE EXCEPTION 'family_verification_required' USING ERRCODE='P0001'; END IF;
  RETURN result-'sponsorId';
END $$;
REVOKE ALL ON FUNCTION public.get_family_subscription_access() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_family_subscription_access() TO authenticated;
COMMIT;
