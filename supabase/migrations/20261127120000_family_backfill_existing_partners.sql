-- Familienabo: bestehende Partnerverknüpfungen in subscription_private.members übernehmen.
--
-- Voraussetzung: 20260912185037, 20260924074150 und 20260929074500 sind eingespielt.
-- 20260912185037 übernimmt bewusst keine Altverknüpfungen, weil sie über unsichere
-- Alt-RPCs entstanden sein konnten. Diese Migration übernimmt deshalb nur Paare,
-- die zusätzlich ein gemeinsames Baby über baby_members teilen (Stand 27.11.2026:
-- alle 55 angenommenen Paare).
--
-- Doppelte Verknüpfungen desselben Paars (Stand 27.11.2026: 4 Paare) werden auf die
-- jüngste angenommene Verknüpfung reduziert; ältere Duplikate werden auf 'rejected'
-- gesetzt. Sonst könnte ein Nutzer in der App das Duplikat trennen und der Partner
-- behielte über die übernommene Verknüpfung den Familienzugang.
--
-- Wiederholbar: bereits übernommene Nutzer werden übersprungen.
BEGIN;

DO $$ BEGIN
  IF to_regclass('subscription_private.members') IS NULL
     OR to_regprocedure('subscription_private.guard_link()') IS NULL THEN
    RAISE EXCEPTION 'Familienabo-Migration 20260912185037 zuerst einspielen';
  END IF;
END $$;

-- Gleicher Lock wie guard_link/family_state: keine parallelen Annahmen oder Prüfungen.
SELECT pg_advisory_xact_lock(72481023001);
LOCK TABLE public.account_links IN SHARE ROW EXCLUSIVE MODE;

CREATE TEMP TABLE family_backfill_ranked ON COMMIT DROP AS
SELECT l.id, l.creator_id, l.invited_id,
       row_number() OVER (
         PARTITION BY least(l.creator_id, l.invited_id), greatest(l.creator_id, l.invited_id)
         ORDER BY l.accepted_at DESC NULLS LAST, l.created_at DESC NULLS LAST, l.id DESC
       ) AS rn
FROM public.account_links l
WHERE l.status = 'accepted'
  AND l.relationship_type = 'partner'
  AND l.invited_id IS NOT NULL
  AND l.creator_id <> l.invited_id;

-- 1. Duplikate desselben Paars beenden. guard_link verlangt einen angemeldeten
--    Akteur und ist für diesen einmaligen Serverschritt kurz ausgesetzt; Audit-
--    und Löschschutz-Trigger laufen weiter.
ALTER TABLE public.account_links DISABLE TRIGGER subscription_link_guard;
UPDATE public.account_links a
   SET status = 'rejected'
  FROM family_backfill_ranked r
 WHERE a.id = r.id AND r.rn > 1 AND a.status = 'accepted';
ALTER TABLE public.account_links ENABLE TRIGGER subscription_link_guard;

-- 2. Übernehmen, wenn beide Personen genau in diesem einen Paar stecken, ein Baby
--    teilen, nicht gesperrt sind und noch keinen Familienplatz belegen.
CREATE TEMP TABLE family_backfill_eligible ON COMMIT DROP AS
WITH canonical AS (
  SELECT id, creator_id, invited_id FROM family_backfill_ranked WHERE rn = 1
), seats AS (
  SELECT uid, count(*) AS n FROM (
    SELECT creator_id AS uid FROM canonical UNION ALL SELECT invited_id FROM canonical
  ) s GROUP BY uid
)
SELECT c.id, c.creator_id, c.invited_id
FROM canonical c
WHERE (SELECT n FROM seats WHERE uid = c.creator_id) = 1
  AND (SELECT n FROM seats WHERE uid = c.invited_id) = 1
  AND EXISTS (
    SELECT 1 FROM public.baby_members m1
    JOIN public.baby_members m2 ON m2.baby_id = m1.baby_id
    WHERE m1.user_id = c.creator_id AND m2.user_id = c.invited_id)
  AND NOT deletion_private.blocked(c.creator_id)
  AND NOT deletion_private.blocked(c.invited_id)
  AND NOT EXISTS (SELECT 1 FROM subscription_private.members m
                  WHERE m.user_id IN (c.creator_id, c.invited_id));

INSERT INTO subscription_private.members (user_id, link_id)
SELECT creator_id, id FROM family_backfill_eligible
UNION ALL
SELECT invited_id, id FROM family_backfill_eligible;

-- 3. Nachweise im Migrationsprotokoll und Konsistenzprüfung.
DO $$
DECLARE
  dup int; taken int; skipped int; broken int;
BEGIN
  SELECT count(*) INTO dup FROM family_backfill_ranked WHERE rn > 1;
  SELECT count(*) INTO taken FROM family_backfill_eligible;
  SELECT count(*) INTO skipped FROM family_backfill_ranked r
   WHERE r.rn = 1 AND NOT EXISTS (SELECT 1 FROM family_backfill_eligible e WHERE e.id = r.id);
  SELECT count(*) INTO broken FROM (
    SELECT link_id FROM subscription_private.members GROUP BY link_id HAVING count(*) <> 2
  ) x;
  RAISE NOTICE 'Familienabo-Übernahme: % Paare übernommen, % Duplikate beendet, % Paare übersprungen',
    taken, dup, skipped;
  IF broken > 0 THEN
    RAISE EXCEPTION 'Inkonsistente Familienplätze: % Verknüpfungen ohne genau zwei Mitglieder', broken;
  END IF;
END $$;

COMMIT;
