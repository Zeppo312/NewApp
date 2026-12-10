-- Hilfsfunktion nur für die laufende Transaktion (pg_temp, verschwindet mit ROLLBACK).
-- Liefert einen Hash über alles, was das Verhalten bestehender App-Abfragen
-- bestimmt: Policies, Funktionsdefinitionen + Rechte, Spalten, Tabellenrechte,
-- Trigger und RLS-Schalter. Objekte, die eine additive Migration NEU anlegt,
-- werden über p_exclude_funcs / p_exclude_cols ausgeblendet.
create or replace function pg_temp.schema_fingerprint(
  p_exclude_funcs text[] default '{}',
  p_exclude_cols text[] default '{}'
) returns jsonb language sql as $$
  select jsonb_build_object(
    'policies', (select md5(string_agg(format('%s.%s.%s|%s|%s|%s|%s|%s', schemaname, tablename, policyname,
                   permissive, roles::text, cmd, coalesce(qual,''), coalesce(with_check,'')), E'\n'
                   order by schemaname, tablename, policyname)) from pg_policies),
    'functions', (select md5(string_agg(format('%s|%s|%s|%s', p.oid::regprocedure,
                   md5(p.prosrc), coalesce(p.proacl::text,''), coalesce(array_to_string(p.proconfig, ','),'')), E'\n'
                   order by p.oid::regprocedure::text))
                  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname in ('public','consent_private','deletion_private','subscription_private','caretaker_private','auth','storage')
                    and not (n.nspname || '.' || p.proname = any (p_exclude_funcs))),
    'columns', (select md5(string_agg(format('%s.%s.%s|%s|%s|%s', table_schema, table_name, column_name,
                   data_type, is_nullable, coalesce(column_default,'')), E'\n'
                   order by table_schema, table_name, column_name))
                from information_schema.columns
                where table_schema in ('public','storage')
                  and not (table_schema || '.' || table_name || '.' || column_name = any (p_exclude_cols))),
    'grants', (select md5(string_agg(format('%s.%s|%s', n.nspname, c.relname, coalesce(c.relacl::text,'')), E'\n'
                   order by n.nspname, c.relname))
               from pg_class c join pg_namespace n on n.oid = c.relnamespace
               where n.nspname = 'public' and c.relkind in ('r','v','m','p')),
    'triggers', (select md5(string_agg(pg_get_triggerdef(t.oid), E'\n' order by t.tgrelid::regclass::text, t.tgname))
                 from pg_trigger t where not t.tgisinternal),
    'rls', (select md5(string_agg(format('%s|%s|%s', c.oid::regclass, c.relrowsecurity, c.relforcerowsecurity), E'\n'
                   order by c.oid::regclass::text))
            from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r')
  )
$$;
