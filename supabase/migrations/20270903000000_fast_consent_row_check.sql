-- Schnelle Einwilligungsprüfung pro Zeile (statement timeouts, 12/2026)
--
-- Problem: Die Policy data_consent_health rief für jede gelesene Zeile
-- consent_private.row_allowed(to_jsonb(t.*)) auf. Das ist plpgsql und führt pro
-- Zeile 10–20 verschachtelte SECURITY-DEFINER-Aufrufe aus (rollout_active,
-- processing_allowed, enforced_for, has_consent, baby_info-Lookup). Gemessen
-- (live, authenticated): sleep_entries eines Babys mit 1964 Zeilen = 1,78 s,
-- 60k Buffer-Hits. Bei sleep_personalization (1 Zeile) waren es 1,39 s, weil die
-- Unterabfrage auf baby_members per Seq Scan alle ~3900 Mitgliedschaften durch
-- row_allowed schickte. Unter Last kommen diese Abfragen über 8 s
-- (statement_timeout von authenticated).
--
-- Lösung: dieselbe Regel einmal pro Statement berechnen (InitPlan) statt pro Zeile:
--   Modus "deny"  (Rollout pro Nutzer, settings.enabled = false):
--     gesperrt ist, wer enforcement_started_at hat, aber keine gültige
--     Health-Einwilligung; Babys sind gesperrt, wenn ihr Owner gesperrt ist.
--   Modus "allow" (is_enabled() = true, Einwilligung für alle Pflicht):
--     erlaubt ist nur, wer eine gültige Health-Einwilligung hat; Babys nur, wenn
--     ihr Owner existiert und erlaubt ist (fehlendes Baby/Owner = gesperrt).
-- Das entspricht exakt row_allowed/processing_allowed. Die Listen sind klein
-- (heute 0 Einträge im Deny-Modus).
--
-- USING wird umgestellt (Lesen, UPDATE/DELETE-Sichtbarkeit). WITH CHECK bleibt
-- bei row_allowed, weil dort nur geschriebene Zeilen geprüft werden.
-- row_allowed selbst bleibt unverändert bestehen (anon-Policies, WITH CHECK).

-- ALTER POLICY braucht kurz eine exklusive Sperre auf 44 Tabellen. Lieber schnell
-- scheitern und erneut ausführen, als laufende App-Abfragen hinter uns aufzustauen.
set local lock_timeout = '3s';

-- true = Allow-Listen-Modus (globale Pflicht), false = Deny-Listen-Modus
create or replace function consent_private.fast_allowlist_mode()
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select coalesce(consent_private.is_enabled(), false)
$$;

-- Deny-Modus: gesperrte Nutzer. Allow-Modus: erlaubte Nutzer.
-- Mengenbasiert (Anti-Join statt has_consent pro Nutzer), damit die Kosten pro
-- Statement auch bei tausenden eingeschriebenen Nutzern klein bleiben.
-- "granted" entspricht has_consent(user, 'health'); der Modus kommt wie bei
-- fast_allowlist_mode() aus is_enabled().
create or replace function consent_private.fast_subjects()
returns uuid[]
language sql
stable
security definer
set search_path to ''
as $$
  with s as (
    select st.document_version
    from consent_private.settings st
    where st.singleton
  ),
  granted as (
    select d.user_id
    from consent_private.decisions d
    join s on d.document_version = s.document_version
    where d.scope = 'health'
      and d.decision = 'granted'
      and d.user_id is not null
  )
  select case
    when coalesce(consent_private.is_enabled(), false) then
      (select coalesce(array_agg(g.user_id), '{}'::uuid[]) from granted g)
    else
      (select coalesce(array_agg(us.user_id), '{}'::uuid[])
       from consent_private.user_state us
       where us.enforcement_started_at is not null
         and us.user_id is not null
         and not exists (select 1 from granted g where g.user_id = us.user_id))
  end
$$;

-- Deny-Modus: Babys mit gesperrtem Owner. Allow-Modus: Babys mit erlaubtem Owner.
-- Im Deny-Modus ohne gesperrte Nutzer wird baby_info gar nicht gelesen.
create or replace function consent_private.fast_babies()
returns uuid[]
language sql
stable
security definer
set search_path to ''
as $$
  with subj as (select consent_private.fast_subjects() as ids)
  select case
    when not consent_private.fast_allowlist_mode()
         and cardinality((select ids from subj)) = 0 then '{}'::uuid[]
    else (
      select coalesce(array_agg(b.id), '{}'::uuid[])
      from public.baby_info b
      where b.id is not null
        and b.user_id is not null
        and b.user_id in (select unnest(ids) from subj)
    )
  end
$$;

revoke all on function consent_private.fast_allowlist_mode() from public;
revoke all on function consent_private.fast_subjects() from public;
revoke all on function consent_private.fast_babies() from public;
grant execute on function consent_private.fast_allowlist_mode() to authenticated;
grant execute on function consent_private.fast_subjects() to authenticated;
grant execute on function consent_private.fast_babies() to authenticated;

-- data_consent_health (USING) auf allen Tabellen umstellen. Die Subjekt-Spalten
-- sind dieselben Schlüssel, die row_allowed im jsonb prüft.
do $$
declare
  t record;
  subj text[];
  arr text;
  baby text;
  expr text;
begin
  for t in
    select p.schemaname, p.tablename
    from pg_policies p
    where p.policyname = 'data_consent_health'
      and p.schemaname = 'public'
  loop
    select array_agg(format('%I', c.column_name) order by array_position(
             array['user_id','owner_id','created_by','partner_id','shared_with_user_id'], c.column_name::text))
      into subj
      from information_schema.columns c
     where c.table_schema = t.schemaname
       and c.table_name = t.tablename
       and c.column_name in ('user_id','owner_id','created_by','partner_id','shared_with_user_id')
       and c.data_type = 'uuid';

    if exists (
      select 1 from information_schema.columns c
       where c.table_schema = t.schemaname and c.table_name = t.tablename
         and c.column_name in ('user_id','owner_id','created_by','partner_id','shared_with_user_id','baby_id')
         and c.data_type <> 'uuid'
    ) then
      raise exception 'data_consent_health: % hat Subjekt-Spalte mit Nicht-uuid-Typ', t.tablename;
    end if;

    baby := case when exists (
      select 1 from information_schema.columns c
       where c.table_schema = t.schemaname and c.table_name = t.tablename
         and c.column_name = 'baby_id'
    ) then 'baby_id' end;

    arr := case when subj is null then 'array[]::uuid[]'
                else 'array[' || array_to_string(subj, ', ') || ']::uuid[]' end;

    expr := '(select consent_private.family_allowed((select auth.uid())))'
      || ' and case when (select consent_private.fast_allowlist_mode())'
      || ' then (array_remove(' || arr || ', null) <@ (select consent_private.fast_subjects())'
      || coalesce(' and (' || baby || ' is null or ' || baby || ' = any ((select consent_private.fast_babies())::uuid[])))', ')')
      || ' else (not (' || arr || ' && (select consent_private.fast_subjects()))'
      || coalesce(' and (' || baby || ' is null or not (' || baby || ' = any ((select consent_private.fast_babies())::uuid[]))))', ')')
      || ' end';

    execute format('alter policy data_consent_health on %I.%I using (%s)',
                   t.schemaname, t.tablename, expr);
  end loop;
end $$;
