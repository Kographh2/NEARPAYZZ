-- Supabase-only migration: enable RLS and add least-privilege policies.
-- The application connects with the Postgres owner/service role and bypasses RLS;
-- these policies protect anon/authenticated access through Supabase APIs.

alter table public.users enable row level security;
alter table public.profiles enable row level security;
alter table public.sessions enable row level security;
alter table public.password_reset_tokens enable row level security;
alter table public.license_plans enable row level security;
alter table public.projects enable row level security;
alter table public.api_keys enable row level security;
alter table public.license_orders enable row level security;
alter table public.licenses enable row level security;
alter table public.license_events enable row level security;
alter table public.wallets enable row level security;
alter table public.wallet_ledger enable row level security;
alter table public.transactions enable row level security;
alter table public.withdrawal_requests enable row level security;
alter table public.webhook_endpoints enable row level security;
alter table public.webhook_events enable row level security;
alter table public.webhook_deliveries enable row level security;
alter table public.provider_events enable row level security;
alter table public.telegram_users enable row level security;
alter table public.telegram_verifications enable row level security;
alter table public.telegram_updates enable row level security;
alter table public.telegram_messages enable row level security;
alter table public.telegram_broadcasts enable row level security;
alter table public.telegram_groups enable row level security;
alter table public.telegram_bot_settings enable row level security;
alter table public.admin_totp enable row level security;
alter table public.admin_recovery_codes enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.support_rooms enable row level security;
alter table public.support_messages enable row level security;
alter table public.idempotency_keys enable row level security;
alter table public.api_usage_daily enable row level security;
alter table public.app_meta enable row level security;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
for select to authenticated
using (id = auth.uid());

drop policy if exists projects_select_own on public.projects;
create policy projects_select_own on public.projects
for select to authenticated
using (owner_user_id = auth.uid());

drop policy if exists api_keys_select_own on public.api_keys;
create policy api_keys_select_own on public.api_keys
for select to authenticated
using (
  exists (
    select 1 from public.projects p
    where p.id = api_keys.project_id and p.owner_user_id = auth.uid()
  )
);

drop policy if exists wallets_select_own on public.wallets;
create policy wallets_select_own on public.wallets
for select to authenticated
using (user_id = auth.uid());

drop policy if exists wallet_ledger_select_own on public.wallet_ledger;
create policy wallet_ledger_select_own on public.wallet_ledger
for select to authenticated
using (user_id = auth.uid());

drop policy if exists transactions_select_own on public.transactions;
create policy transactions_select_own on public.transactions
for select to authenticated
using (user_id = auth.uid());

drop policy if exists withdrawal_requests_select_own on public.withdrawal_requests;
create policy withdrawal_requests_select_own on public.withdrawal_requests
for select to authenticated
using (user_id = auth.uid());

drop policy if exists license_orders_select_own on public.license_orders;
create policy license_orders_select_own on public.license_orders
for select to authenticated
using (user_id = auth.uid());

drop policy if exists licenses_select_own on public.licenses;
create policy licenses_select_own on public.licenses
for select to authenticated
using (user_id = auth.uid());

drop policy if exists license_events_select_own on public.license_events;
create policy license_events_select_own on public.license_events
for select to authenticated
using (
  exists (
    select 1 from public.licenses l
    where l.id = license_events.license_id and l.user_id = auth.uid()
  )
);

drop policy if exists support_rooms_select_own on public.support_rooms;
create policy support_rooms_select_own on public.support_rooms
for select to authenticated
using (user_id = auth.uid());

drop policy if exists support_messages_select_own on public.support_messages;
create policy support_messages_select_own on public.support_messages
for select to authenticated
using (
  exists (
    select 1 from public.support_rooms r
    where r.id = support_messages.room_id and r.user_id = auth.uid()
  )
);

drop policy if exists telegram_users_select_own on public.telegram_users;
create policy telegram_users_select_own on public.telegram_users
for select to authenticated
using (user_id = auth.uid());

drop policy if exists license_plans_select_active on public.license_plans;
create policy license_plans_select_active on public.license_plans
for select to anon, authenticated
using (is_active = 1);

revoke insert, update, delete on public.wallet_ledger from anon;
revoke insert, update, delete on public.wallet_ledger from authenticated;
