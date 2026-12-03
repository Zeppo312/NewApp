-- Optional zu 20270903000000: Indizes für die häufigsten Verlaufsabfragen
-- (Baby-Verlauf nach start_time sortiert), ohne Schreibsperre.
-- Diese Datei muss ueber die aktuelle Supabase CLI ausgefuehrt werden.

CREATE INDEX CONCURRENTLY IF NOT EXISTS sleep_entries_baby_start_idx
  ON public.sleep_entries (baby_id, start_time DESC);

CREATE INDEX CONCURRENTLY IF NOT EXISTS baby_care_entries_baby_type_start_idx
  ON public.baby_care_entries (baby_id, entry_type, start_time DESC);
