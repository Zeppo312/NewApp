-- NOTFALL-RÜCKWEG für 20261127123835_restrict_foreign_baby_writes.sql
-- Entfernt nur die vier zusätzlichen einschränkenden Regeln; alle übrigen Regeln
-- waren davon nie betroffen. Danach ist das Schreiben für fremde Babys wieder möglich.
BEGIN;
DROP POLICY IF EXISTS baby_scope_insert ON public.baby_care_entries;
DROP POLICY IF EXISTS baby_scope_update ON public.baby_care_entries;
DROP POLICY IF EXISTS baby_scope_insert ON public.sleep_entries;
DROP POLICY IF EXISTS baby_scope_update ON public.sleep_entries;
COMMIT;
