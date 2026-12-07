-- Notfall-Übergang (07.12.2026, nach versehentlichem Einspielen des Familien-Rollouts
-- ohne die Edge Function family-subscription-access):
-- 'stale' wird an die App als 'none' gemeldet statt als P0001. Sonst ruft die App
-- die (noch fehlende) Edge Function auf, bekommt 404, wertet das als 'unavailable'
-- und sperrt verknüpften Nutzern den Kauf.
--
-- Zurück auf das Soll-Verhalten (P0001 bei 'stale'), sobald family-subscription-access
-- und reconcile-family-subscriptions deployt sind und der Abgleich läuft:
-- Definition aus 20260912185037_family_subscription_security.sql erneut einspielen.
BEGIN;
CREATE OR REPLACE FUNCTION public.get_family_subscription_access() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
  result := subscription_private.family_state(auth.uid());
  IF result->>'status'='stale' THEN
    RETURN jsonb_build_object('schemaVersion',1,'userId',auth.uid(),'status','none');
  END IF;
  RETURN result-'sponsorId';
END $$;
REVOKE ALL ON FUNCTION public.get_family_subscription_access() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_family_subscription_access() TO authenticated;
COMMIT;
