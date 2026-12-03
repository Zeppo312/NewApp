-- Nur lesend, direkt nach display-name-apply.
select * from (values
  ('Spalte vorhanden, nullable, ohne Default',
     exists (select 1 from information_schema.columns where table_schema='public' and table_name='profiles'
             and column_name='display_name' and is_nullable='YES' and column_default is null), ''),
  ('überall NULL', not exists (select 1 from public.profiles where display_name is not null), ''),
  ('authenticated darf lesen', has_column_privilege('authenticated', 'public.profiles', 'display_name', 'select'), ''),
  ('im Register', exists (select 1 from supabase_migrations.schema_migrations where version = '20270903100001'), '')
) t(pruefung, ok, detail);
