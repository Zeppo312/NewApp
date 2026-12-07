-- Familienabo: Anpassungen für den Produktions-Rollout (Entscheidungen Jan, 07.12.2026)
--
-- Reihenfolge: NACH 20260912185037, 20260924074150, 20260929074500,
-- VOR 20261127120000 (Übernahme der Bestandspaare). Alle fünf in EINER
-- Transaktion mit lock_timeout einspielen (supabase/deploy/run-step.sh family-*).
--
-- Leitlinie: "Für Nutzer so reibungslos wie möglich, lieber etwas länger keine
-- Paywall als einmal zu viel." Paare teilen das Frag-Lotti-Kontingent (gewollt).
-- Geprüft von vier Reviews am 07.12.2026 (SQL/Sicherheit, App-Kompatibilität,
-- Edge Functions/RevenueCat, Daten/Rückweg); deren Befunde sind hier eingearbeitet.
--
-- 1. Einladungscodes bleiben 8-stellig (guard_link hatte 32 Hex-Zeichen erzeugt).
-- 2. Verknüpfen bleibt wie heute möglich, auch mit einem zweiten Partner:
--    Der Familienplatz wird nur vergeben, wenn beide noch keinen haben; sonst
--    wird nur verknüpft (Daten teilen wie heute), ohne Abo-Teilen. Wird die
--    Verknüpfung mit Platz getrennt, rückt eine andere echte Verknüpfung nach.
--    Vorher: roher Fehler "duplicate key ... members_pkey" in der App.
-- 3. accept_invitation behält die deutschen Fehlermeldungen.
-- 4. Familienzugang mit 24 h Kulanz:
--    a) Positiver Nachweis gilt bis Periodenende + 24 h, aber nur, wenn er in
--       den letzten 72 h bestätigt wurde (Schutz, falls Webhook UND Abgleich
--       ausfallen: Erstattung eines Jahresabos ≠ ein Jahr Partnerzugang).
--    b) Fällt ein positiver Nachweis weg (Verlängerung noch nicht bei RevenueCat,
--       Kündigung, Erstattung), behält der Partner den Tarif höchstens 24 h ab
--       diesem Moment (paid_grace_*).
--    c) Ein negativer Nachweis gilt 15 min (vorher 15 s). Käufe wirken trotzdem
--       sofort, weil der Webhook einen positiven Nachweis schreibt. So endet
--       nicht fast jede App-Abfrage in P0001 -> Edge Function -> RevenueCat, und
--       ein RevenueCat-Aussetzer sperrt keinen Kauf.
--    d) Wer selbst mindestens den Tarif des Partners zahlt, bekommt "none":
--       Sonst sperrt die App Upgrade/Kauf für Paare, die beide zahlen (8 Paare).
--    e) expiresAt zeigt das echte Periodenende; validUntil bis 1 h (der Client
--       begrenzt selbst auf 5 min; toleriert Geräteuhren, die vorgehen).
--    Trennen und Kontolöschung wirken weiterhin sofort.
-- 5. Abgleich-Job: Neuprüfung nach 10 statt 4 min (102 Plätze / 20 pro Minute
--    reichte nicht; mit der Kulanz ist ein engerer Takt unnötig).
-- 6. Geteiltes Kontingent nur, wenn der Zahler in die Verarbeitung von
--    Gesundheitsdaten eingewilligt hat. Sonst scheitert das Buchen am Consent-
--    Trigger von lotti_ai_usage_buckets (health_consent_required); dann nutzt
--    der Partner mit dem Familientarif sein eigenes Kontingent.
BEGIN;

-- ---------------------------------------------------------------------------
-- 1. 8-stellige Einladungscodes
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION subscription_private.invitation_code() RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path='' AS $$
DECLARE
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  raw bytea; code text; attempt int;
BEGIN
  FOR attempt IN 1..10 LOOP
    raw := pg_catalog.uuid_send(pg_catalog.gen_random_uuid());
    code := '';
    -- 32 Zeichen, 256 % 32 = 0: gleichverteilt. Byte 6 und 8 tragen bei UUIDv4
    -- Versions-/Variantenbits und werden ausgelassen.
    FOR i IN 0..7 LOOP
      code := code || substr(alphabet, 1 + (get_byte(raw, (ARRAY[0,1,2,3,4,5,7,9])[i+1]) % 32), 1);
    END LOOP;
    IF NOT EXISTS (SELECT 1 FROM public.account_links WHERE invitation_code = code) THEN
      RETURN code;
    END IF;
  END LOOP;
  RAISE EXCEPTION 'invitation code generation failed' USING ERRCODE='55000';
END $$;
REVOKE ALL ON FUNCTION subscription_private.invitation_code() FROM PUBLIC,anon,authenticated;

-- ---------------------------------------------------------------------------
-- 2. Familienplatz vergeben / nachrücken
-- ---------------------------------------------------------------------------
-- Vergibt einem Nutzer ohne Platz den Platz über seine jüngste echte Partner-
-- Verknüpfung (beide frei, nicht gesperrt, gemeinsames Baby wie im Backfill).
CREATE OR REPLACE FUNCTION subscription_private.assign_slot(p_user uuid, p_exclude uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE l record;
BEGIN
  IF p_user IS NULL OR EXISTS (SELECT 1 FROM subscription_private.members WHERE user_id=p_user) THEN
    RETURN;
  END IF;
  SELECT a.id, a.creator_id, a.invited_id INTO l
    FROM public.account_links a
   WHERE a.id IS DISTINCT FROM p_exclude AND a.status='accepted' AND a.relationship_type='partner'
     AND a.invited_id IS NOT NULL AND a.creator_id<>a.invited_id
     AND p_user IN (a.creator_id, a.invited_id)
     AND NOT EXISTS (SELECT 1 FROM subscription_private.members m
                      WHERE m.user_id IN (a.creator_id, a.invited_id))
     AND NOT deletion_private.blocked(a.creator_id) AND NOT deletion_private.blocked(a.invited_id)
     AND EXISTS (SELECT 1 FROM public.baby_members m1
                   JOIN public.baby_members m2 ON m2.baby_id=m1.baby_id
                  WHERE m1.user_id=a.creator_id AND m2.user_id=a.invited_id)
   ORDER BY a.accepted_at DESC NULLS LAST, a.id DESC
   LIMIT 1;
  IF FOUND THEN
    INSERT INTO subscription_private.members(user_id,link_id)
      VALUES (l.creator_id,l.id),(l.invited_id,l.id);
  END IF;
END $$;
REVOKE ALL ON FUNCTION subscription_private.assign_slot(uuid,uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION subscription_private.guard_link() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  PERFORM pg_advisory_xact_lock(72481023001);
  IF TG_OP='DELETE' THEN
    IF EXISTS (SELECT 1 FROM subscription_private.members WHERE link_id=OLD.id) THEN
      DELETE FROM subscription_private.members WHERE link_id=OLD.id;
      PERFORM subscription_private.assign_slot(OLD.creator_id, OLD.id);
      PERFORM subscription_private.assign_slot(OLD.invited_id, OLD.id);
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'pending' OR NEW.invited_id IS NOT NULL OR NEW.accepted_at IS NOT NULL OR
       actor IS NULL OR NEW.creator_id IS DISTINCT FROM actor THEN
      RAISE EXCEPTION 'invitation must be created by its sender in pending state' USING ERRCODE='42501';
    END IF;
    -- App-Code im App-Format behalten (alle App-Versionen erzeugen 8 Zeichen).
    IF NEW.invitation_code IS NULL OR NEW.invitation_code !~ '^[A-HJ-NP-Z2-9]{8}$' THEN
      NEW.invitation_code := subscription_private.invitation_code();
    END IF;
    NEW.expires_at := now()+interval '7 days';
  ELSE
    IF actor IS NULL OR actor NOT IN (OLD.creator_id, COALESCE(OLD.invited_id,actor)) OR
       NEW.id IS DISTINCT FROM OLD.id OR NEW.creator_id IS DISTINCT FROM OLD.creator_id OR
       NEW.relationship_type IS DISTINCT FROM OLD.relationship_type OR
       NEW.invitation_code IS DISTINCT FROM OLD.invitation_code OR NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
      RAISE EXCEPTION 'family fields are server-managed' USING ERRCODE='42501';
    END IF;
    IF NEW.status='accepted' AND OLD.status='pending' THEN
      IF NEW.relationship_type IS DISTINCT FROM 'partner' OR NEW.invited_id IS DISTINCT FROM actor OR
         actor=OLD.creator_id OR OLD.expires_at<=now() OR
         (OLD.invited_id IS NOT NULL AND OLD.invited_id<>actor) OR
         deletion_private.blocked(actor) OR deletion_private.blocked(OLD.creator_id) THEN
        RAISE EXCEPTION 'invalid partner acceptance' USING ERRCODE='42501';
      END IF;
      NEW.accepted_at := now();
      -- Platz nur, wenn beide frei sind (Primärschlüssel verhindert weiterhin Ketten).
      IF NOT EXISTS (SELECT 1 FROM subscription_private.members WHERE user_id IN (OLD.creator_id, actor)) THEN
        INSERT INTO subscription_private.members(user_id,link_id)
          VALUES (OLD.creator_id,OLD.id),(actor,OLD.id);
      END IF;
    ELSIF NEW.status='rejected' AND OLD.status IN ('pending','accepted') AND
          actor IN (OLD.creator_id,OLD.invited_id) AND
          NEW.invited_id IS NOT DISTINCT FROM OLD.invited_id AND
          NEW.accepted_at IS NOT DISTINCT FROM OLD.accepted_at THEN
      IF EXISTS (SELECT 1 FROM subscription_private.members WHERE link_id=OLD.id) THEN
        DELETE FROM subscription_private.members WHERE link_id=OLD.id;
        PERFORM subscription_private.assign_slot(OLD.creator_id, OLD.id);
        PERFORM subscription_private.assign_slot(OLD.invited_id, OLD.id);
      END IF;
    ELSE
      RAISE EXCEPTION 'invalid partner transition' USING ERRCODE='42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION subscription_private.guard_link() FROM PUBLIC,anon,authenticated;

-- ---------------------------------------------------------------------------
-- 3. accept_invitation mit den bisherigen deutschen Meldungen
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_invitation(invitation_id uuid,user_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; v_creator uuid;
BEGIN
  IF auth.uid() IS NULL OR user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'caller mismatch' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(72481023001);
  SELECT a.creator_id INTO v_creator FROM public.account_links a
   WHERE a.id=invitation_id AND a.status='pending' AND a.expires_at>now()
     AND (a.invited_id IS NULL OR a.invited_id=auth.uid());
  IF v_creator IS NULL OR deletion_private.blocked(v_creator) OR deletion_private.blocked(auth.uid()) THEN
    RETURN jsonb_build_object('success',false,'error','Einladung nicht gefunden oder ungültig');
  END IF;
  IF v_creator=auth.uid() THEN
    RETURN jsonb_build_object('success',false,'error','Sie können Ihre eigene Einladung nicht annehmen');
  END IF;
  UPDATE public.account_links a SET invited_id=auth.uid(),status='accepted',accepted_at=now()
    WHERE a.id=invitation_id AND a.status='pending'
    RETURNING to_jsonb(a.*) INTO result;
  IF result IS NULL THEN
    RETURN jsonb_build_object('success',false,'error','Einladung nicht gefunden oder ungültig');
  END IF;
  RETURN jsonb_build_object('success',true,'data',result);
END $$;
REVOKE ALL ON FUNCTION public.accept_invitation(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.accept_invitation(uuid,uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. 24-h-Kulanz
-- ---------------------------------------------------------------------------
ALTER TABLE public.lotti_subscription_entitlements
  ADD COLUMN paid_grace_tier text CHECK (paid_grace_tier IN ('lite','standard','premium')),
  ADD COLUMN paid_grace_until timestamptz,
  ADD CONSTRAINT paid_grace_complete CHECK ((paid_grace_tier IS NULL) = (paid_grace_until IS NULL));

-- Merkt sich den letzten bezahlten Tarif, wenn ein positiver Nachweis wegfällt.
-- Andere Updates lassen paid_grace_* unverändert (manuelles Löschen bleibt möglich).
CREATE OR REPLACE FUNCTION subscription_private.remember_paid_grace() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE v_now timestamptz := clock_timestamp();
BEGIN
  IF NEW.paid_tier IS NOT NULL THEN
    NEW.paid_grace_tier := NULL; NEW.paid_grace_until := NULL;
  ELSIF OLD.paid_tier IS NOT NULL AND OLD.paid_expires_at > v_now - interval '24 hours' THEN
    -- Höchstens 24 h ab jetzt bzw. ab dem bereits vergangenen Periodenende.
    NEW.paid_grace_tier := OLD.paid_tier;
    NEW.paid_grace_until := LEAST(OLD.paid_expires_at, v_now) + interval '24 hours';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION subscription_private.remember_paid_grace() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER subscription_paid_grace BEFORE UPDATE ON public.lotti_subscription_entitlements
  FOR EACH ROW EXECUTE FUNCTION subscription_private.remember_paid_grace();

CREATE OR REPLACE FUNCTION subscription_private.family_state(uid uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  sponsor uuid; e public.lotti_subscription_entitlements; o public.lotti_subscription_entitlements;
  result jsonb; v_now timestamptz := clock_timestamp();
  v_tier text; v_end timestamptz; v_expires timestamptz; own_rank int := 0;
  tiers constant text[] := ARRAY['lite','standard','premium'];
BEGIN
  PERFORM pg_advisory_xact_lock(72481023001);
  IF uid IS NULL OR deletion_private.blocked(uid) THEN
    RAISE EXCEPTION 'account unavailable' USING ERRCODE='42501';
  END IF;
  result := jsonb_build_object('schemaVersion',1,'userId',uid,'status','none');
  SELECT b.user_id INTO sponsor FROM subscription_private.members a
    JOIN subscription_private.members b ON b.link_id=a.link_id AND b.user_id<>a.user_id
    JOIN public.account_links l ON l.id=a.link_id AND l.status='accepted' AND l.relationship_type='partner'
    WHERE a.user_id=uid;
  IF sponsor IS NULL OR deletion_private.blocked(sponsor) THEN RETURN result; END IF;
  SELECT * INTO e FROM public.lotti_subscription_entitlements WHERE user_id=sponsor;

  -- a) Positiver Nachweis (max. 72 h alt; 1 min Toleranz für die Edge-Uhr): bis Periodenende + 24 h.
  IF e.paid_tier IS NOT NULL AND e.paid_verified_at <= v_now + interval '1 minute' THEN
    v_end := LEAST(e.paid_expires_at, e.paid_verified_at + interval '72 hours') + interval '24 hours';
    IF v_end > v_now THEN
      v_tier := e.paid_tier;
      v_expires := CASE WHEN e.paid_expires_at > v_now THEN LEAST(e.paid_expires_at, v_end) ELSE v_end END;
    END IF;
  END IF;
  -- b) Nachweis gerade weggefallen: höchstens 24 h Kulanz.
  IF v_tier IS NULL AND e.paid_grace_tier IS NOT NULL AND e.paid_grace_until > v_now THEN
    v_tier := e.paid_grace_tier; v_expires := e.paid_grace_until;
  END IF;

  IF v_tier IS NOT NULL THEN
    -- d) Eigenes, frisch bestätigtes Abo mit mindestens diesem Tarif: kein Familienzugang
    --    (sonst sperrt die App Upgrade/Kauf). Ein veralteter eigener Cache zählt nicht,
    --    damit im Zweifel der Familienzugang greift statt einer Paywall.
    SELECT * INTO o FROM public.lotti_subscription_entitlements WHERE user_id=uid;
    IF o.paid_tier IS NOT NULL AND o.paid_expires_at > v_now
       AND o.paid_verified_at BETWEEN v_now - interval '72 hours' AND v_now + interval '1 minute' THEN
      own_rank := COALESCE(array_position(tiers, o.paid_tier), 0);
    END IF;
    IF o.tier IS NOT NULL AND (o.expires_at IS NULL OR o.expires_at > v_now)
       AND COALESCE(o.product_id,'') NOT IN ('entl7a7b4e9838','LottiBabyAbo')
       AND o.checked_at BETWEEN v_now - interval '24 hours' AND v_now + interval '1 minute' THEN
      own_rank := GREATEST(own_rank, COALESCE(array_position(tiers, o.tier), 0));
    END IF;
    IF own_rank >= array_position(tiers, v_tier) THEN RETURN result; END IF;

    RETURN result || jsonb_build_object('status','active','sponsorId',sponsor,'tier',v_tier,
      'expiresAt',v_expires,'validUntil',LEAST(v_expires, v_now + interval '1 hour'));
  END IF;

  -- c) Kein Nachweis: Neuprüfung, ein frischer negativer Nachweis gilt 15 min.
  IF e.paid_verified_at IS NULL OR e.paid_verified_at > v_now + interval '1 minute' OR
     e.paid_verified_at <= v_now - interval '15 minutes' THEN
    RETURN result || jsonb_build_object('status','stale','sponsorId',sponsor);
  END IF;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION subscription_private.family_state(uuid) FROM PUBLIC,anon,authenticated;

-- ---------------------------------------------------------------------------
-- 5. Abgleich-Job: Neuprüfung nach 10 min
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_family_subscription_rechecks() RETURNS SETOF uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  INSERT INTO public.lotti_subscription_entitlements(user_id,source)
    SELECT user_id,'revenuecat_api' FROM subscription_private.members
    WHERE NOT deletion_private.blocked(user_id) ON CONFLICT(user_id) DO NOTHING;
  RETURN QUERY WITH candidates AS (
    SELECT e.user_id FROM public.lotti_subscription_entitlements e
    WHERE EXISTS(SELECT 1 FROM subscription_private.members m WHERE m.user_id=e.user_id)
      AND NOT deletion_private.blocked(e.user_id)
      AND (e.paid_verified_at IS NULL OR e.paid_verified_at<now()-interval '10 minutes')
      AND (e.paid_reconcile_attempted_at IS NULL OR e.paid_reconcile_attempted_at<now()-interval '1 minute')
    ORDER BY e.paid_reconcile_attempted_at NULLS FIRST,e.user_id LIMIT 20 FOR UPDATE SKIP LOCKED
  ) UPDATE public.lotti_subscription_entitlements e SET paid_reconcile_attempted_at=now()
    FROM candidates c WHERE e.user_id=c.user_id RETURNING e.user_id;
END $$;
REVOKE ALL ON FUNCTION public.claim_family_subscription_rechecks() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_family_subscription_rechecks() TO service_role;

-- ---------------------------------------------------------------------------
-- 6. Geteiltes Kontingent nur mit Gesundheits-Einwilligung des Zahlers
--    (Stand 20260924074150 + Consent-Prüfung)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION subscription_private.quota_owner(uid uuid, p_feature_key text DEFAULT 'fragLotti') RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE own_tier text; family jsonb; owner_id uuid:=uid; special text;
BEGIN
  PERFORM pg_advisory_xact_lock(72481023001);
  IF deletion_private.blocked(uid) THEN RETURN NULL; END IF;
  SELECT CASE WHEN is_admin OR paywall_access_role='premium_tester' THEN 'premium'
    WHEN paywall_access_role='lite_tester' THEN 'lite'
    WHEN paywall_access_role IN ('tester','cooperation_partner') THEN 'standard' END
    INTO special FROM public.profiles WHERE id=uid;
  own_tier:=special;
  IF special IS NULL THEN
    SELECT tier INTO own_tier FROM public.lotti_subscription_entitlements
      WHERE user_id=uid AND (expires_at IS NULL OR expires_at>clock_timestamp())
      AND COALESCE(product_id, '') NOT IN ('entl7a7b4e9838', 'LottiBabyAbo')
      AND checked_at BETWEEN clock_timestamp()-interval '24 hours' AND clock_timestamp();
    family:=subscription_private.family_state(uid);
    IF family->>'status'='active' AND
      array_position(ARRAY['lite','standard','premium'],family->>'tier')>
      COALESCE(array_position(ARRAY['lite','standard','premium'],own_tier),0) THEN
      own_tier:=family->>'tier';
      IF consent_private.processing_allowed((family->>'sponsorId')::uuid,'health') THEN
        owner_id:=(family->>'sponsorId')::uuid;
      END IF;
    END IF;
  END IF;
  IF EXISTS(SELECT 1 FROM public.subscription_plan_features
    WHERE plan_key=own_tier AND feature_key=p_feature_key AND enabled) THEN RETURN owner_id; END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION subscription_private.quota_owner(uuid,text) FROM PUBLIC,anon,authenticated;

COMMIT;
