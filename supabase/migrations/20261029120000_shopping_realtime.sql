-- Einkaufsliste und Vorräte live zwischen verknüpften Eltern synchronisieren.
-- Realtime wertet die bestehenden "linked parents"-RLS-Policies aus, sodass
-- jeder Client nur Events zu gemeinsam sichtbaren Zeilen erhält.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'shopping_list_items'
  ) then
    alter publication supabase_realtime add table public.shopping_list_items;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'inventory_items'
  ) then
    alter publication supabase_realtime add table public.inventory_items;
  end if;
end;
$$;
