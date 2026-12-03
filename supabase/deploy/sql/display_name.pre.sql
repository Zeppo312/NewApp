-- Vor der Migration: alte Spaltenliste von profiles merken (für display_name.test.sql).
create temp table _star_keys on commit drop as
  select string_agg(column_name::text, ',' order by column_name) as keys
  from information_schema.columns where table_schema = 'public' and table_name = 'profiles';
