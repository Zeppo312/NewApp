-- Nur lesend, direkt nach family-apply und nach dem ersten Abgleich wiederholen.
-- Ausgabe ohne personenbezogene Daten (nur Zähler).
select pruefung, ok, detail from (values
  (1, 'Register: alle 5 Familien-Migrationen',
     (select count(*) = 5 from supabase_migrations.schema_migrations
       where version in ('20260912185037','20260924074150','20260929074500','20261127120000','20270907000000')), ''),
  (2, 'Trigger subscription_link_guard aktiv',
     exists (select 1 from pg_trigger where tgname = 'subscription_link_guard' and tgenabled = 'O'), ''),
  (3, 'Trigger subscription_paid_grace aktiv',
     exists (select 1 from pg_trigger where tgname = 'subscription_paid_grace' and tgenabled = 'O'), ''),
  (4, 'account_links: nur neue Policies + account_deletion_deny',
     (select count(*) = 0 from pg_policies where schemaname = 'public' and tablename = 'account_links'
        and policyname not in ('subscription_link_read','subscription_link_insert','subscription_link_end',
                               'subscription_link_delete','account_deletion_deny')),
     (select string_agg(policyname, ', ') from pg_policies where schemaname = 'public' and tablename = 'account_links')),
  (5, 'anon hat keine Rechte auf account_links',
     not has_table_privilege('anon', 'public.account_links', 'select,insert,update,delete'), ''),
  (6, 'authenticated darf status nicht beim Insert setzen',
     not has_column_privilege('authenticated', 'public.account_links', 'status', 'insert'), ''),
  (7, 'RPC: authenticated ja, anon nein',
     has_function_privilege('authenticated', 'public.get_family_subscription_access()', 'execute')
     and not has_function_privilege('anon', 'public.get_family_subscription_access()', 'execute'), ''),
  (8, 'Familienplätze: jede Verknüpfung genau 2',
     (select count(*) = 0 from (select link_id from subscription_private.members group by 1 having count(*) <> 2) x),
     (select count(*) || ' Plätze / ' || count(distinct link_id) || ' Paare' from subscription_private.members)),
  (9, 'Mitglieder mit frischem Nachweis (< 15 min) - nach Abgleich ~alle',
     true,
     (select count(*) filter (where e.paid_verified_at > now() - interval '15 minutes') || ' von ' || count(*)
        || ', davon zahlend ' || count(*) filter (where e.paid_tier is not null)
        from subscription_private.members m left join public.lotti_subscription_entitlements e using (user_id))),
  (10, 'Kulanz aktiv (paid_grace_until > jetzt)', true,
     (select count(*)::text from public.lotti_subscription_entitlements where paid_grace_until > now())),
  (11, 'Cronjob Familien-Abgleich eingeplant',
     exists (select 1 from cron.job where command ilike '%reconcile-family-subscriptions%' and active),
     coalesce((select schedule from cron.job where command ilike '%reconcile-family-subscriptions%' limit 1), 'fehlt')),
  (12, 'Vault-Secrets für Cron vorhanden (nur Namen)',
     (select count(*) = 2 from vault.secrets where name in ('supabase_url','subscription_reconcile_secret')), ''),
  (13, 'Cron-Läufe letzte Stunde ok / fehlgeschlagen', true,
     coalesce((select count(*) filter (where d.status = 'succeeded') || ' / ' || count(*) filter (where d.status <> 'succeeded')
        from cron.job_run_details d join cron.job j using (jobid)
       where j.command ilike '%reconcile-family-subscriptions%' and d.start_time > now() - interval '1 hour'), '-')),
  (14, 'Frag-Lotti-Constraint unverändert (ask_lotti, advisor)',
     (select pg_get_constraintdef(oid) like '%ask_lotti%advisor%' from pg_constraint
       where conname = 'lotti_ai_usage_buckets_feature_check'), '')
) t(nr, pruefung, ok, detail)
order by nr;

-- Status-Verteilung (family_state sperrt kurz global; nur bei geringer Last ausführen)
select s->>'status' as status, count(*) as anzahl
from (select subscription_private.family_state(m.user_id) s from subscription_private.members m) x
group by 1 order by 1;
