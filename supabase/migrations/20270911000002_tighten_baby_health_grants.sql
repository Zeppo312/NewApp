-- Gesundheit & Krankheits-Modus, Teil 3: Tabellenrechte für authenticated eng ziehen.
--
-- Befund nach dem Einspielen von 20270911000000 (Postcheck in Prod, 10.12.2026):
-- Supabase vergibt per ALTER DEFAULT PRIVILEGES auf neue Tabellen in public
-- ALL an authenticated. Der spaltenweise GRANT UPDATE (...) aus Teil 1 hat das
-- tabellenweite UPDATE deshalb nicht ersetzt; baby_id und user_id blieben
-- änderbar, dazu TRUNCATE/REFERENCES/TRIGGER.
--
-- RLS (WITH CHECK is_baby_member) verhinderte schon vorher das Verschieben in
-- fremde Babys. Mit diesem Schritt sind baby_id/user_id wie beabsichtigt nach
-- dem Anlegen unveränderlich, und authenticated hat nur noch, was die App nutzt.
-- Die App sendet bei UPDATE nur fachliche Spalten (lib/babyHealthData.ts).
--
-- Rückweg: nicht nötig (stellt nur den in Teil 1 beabsichtigten Stand her).
BEGIN;

SET LOCAL lock_timeout = '3s';

DO $grants$
DECLARE
  t TEXT;
  update_columns TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['baby_illness_episodes', 'baby_health_entries', 'baby_checkups'] LOOP
    IF to_regclass(format('public.%I', t)) IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '55000',
        MESSAGE = format('Health-Grants abgebrochen: Tabelle %s fehlt (erst 20270911000000 einspielen).', t);
    END IF;

    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT SELECT, INSERT, DELETE ON public.%I TO authenticated', t);

    SELECT string_agg(format('%I', c.column_name), ', ' ORDER BY c.ordinal_position)
      INTO update_columns
      FROM information_schema.columns c
     WHERE c.table_schema = 'public'
       AND c.table_name = t
       AND c.column_name NOT IN ('id', 'baby_id', 'user_id', 'created_at', 'updated_at');
    EXECUTE format('GRANT UPDATE (%s) ON public.%I TO authenticated', update_columns, t);
  END LOOP;
END
$grants$;

NOTIFY pgrst, 'reload schema';

COMMIT;
