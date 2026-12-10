-- Onboarding- und Paywall-Funnel: neue Event-Namen für public.analytics_events zulassen.
-- Nur der CHECK-Constraint wird ersetzt; Spalten, Policies, Trigger und Daten bleiben unverändert.
-- Drop und Add laufen in derselben Transaktion, damit der Constraint nie fehlt.
begin;

alter table public.analytics_events
  drop constraint analytics_events_event_name_check;

alter table public.analytics_events
  add constraint analytics_events_event_name_check check (event_name = any (array[
    -- bestehende Events
    'app_open', 'signup_completed', 'activation_screen_seen', 'first_entry_created',
    'notification_permission_prompted', 'notification_permission_granted', 'd1_return',
    'partner_invite_shown', 'partner_invite_created',
    -- Onboarding-Funnel
    'onboarding_started', 'onboarding_step_viewed', 'onboarding_step_completed', 'onboarding_step_back',
    'onboarding_save_failed', 'onboarding_completed',
    -- Paywall-Funnel
    'paywall_viewed', 'paywall_purchase_started', 'paywall_purchase_cancelled', 'paywall_purchase_completed'
  ]::text[]));

commit;
