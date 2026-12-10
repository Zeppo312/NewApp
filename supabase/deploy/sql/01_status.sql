-- Nur lesend: welcher der vorbereiteten Schritte ist live?
select * from (values
  ('20270903000000 consent fast row check',
     exists (select 1 from pg_policies where policyname = 'data_consent_health' and qual like '%fast_subjects%'),
     exists (select 1 from supabase_migrations.schema_migrations where version = '20270903000000')),
  ('20270903000001 indizes (optional)',
     to_regclass('public.sleep_entries_baby_start_idx') is not null and to_regclass('public.baby_care_entries_baby_type_start_idx') is not null,
     exists (select 1 from supabase_migrations.schema_migrations where version = '20270903000001')),
  ('20270903100000 family neutral stub',
     to_regprocedure('public.get_family_subscription_access()') is not null,
     exists (select 1 from supabase_migrations.schema_migrations where version = '20270903100000')),
  ('20270903100001 profiles.display_name (optional)',
     exists (select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='display_name'),
     exists (select 1 from supabase_migrations.schema_migrations where version = '20270903100001')),
  ('20260912185037 family security (NICHT Teil dieses Plans)',
     to_regnamespace('subscription_private') is not null,
     exists (select 1 from supabase_migrations.schema_migrations where version = '20260912185037')),
  ('20261008101424 offline sleep contract (NICHT nötig)',
     exists (select 1 from pg_proc where proname = 'sleep_sync_capability'),
     exists (select 1 from supabase_migrations.schema_migrations where version = '20261008101424'))
) as t(schritt, objekt_live, im_register);
