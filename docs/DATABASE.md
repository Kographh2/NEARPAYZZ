# Database Model

NearPay uses Supabase PostgreSQL only. The application data layer (`src/server/db`) connects with `pg` using `DATABASE_URL`; there is no SQLite/local fallback.

Use UUID primary keys except where provider IDs or Telegram IDs must be preserved. Use `timestamptz`. Monetary values are integer IDR `bigint`. Never use floating-point for currency.

## Migrations
- `supabase/migrations/0001_initial_schema.sql` — full schema, constraints, indexes, append-only ledger trigger.
- `supabase/migrations/0002_rls_policies.sql` — enable RLS + least-privilege policies, revoke ledger writes from anon/authenticated.
- Apply with `npm run db:migrate` (uses `DATABASE_URL`) or `supabase db push`. Migrations are idempotent (`if not exists`).
- The migration runner skips `0002` automatically on Postgres instances without `auth.uid()` (e.g., a plain test database).

## Core tables
- `users`: `id` uuid, email unique, password_hash, timestamps.
- `profiles`: `id` references `users.id`, display_name, phone, role (`user`,`super_admin`).
- `sessions`: token_hash unique, totp_verified_at, expires_at.
- `password_reset_tokens`: token_hash unique, expires_at, consumed_at.
- `projects`: owner_user_id unique, name, slug, status, environment, timestamps.
- `api_keys`: project_id, name, prefix unique, secret_hash, environment, last_used_at, revoked_at.
- `license_plans`: name, description, price_idr, duration_type (`days`,`lifetime`), duration_days, feature_flags jsonb, is_active 0/1, sort_order.
- `licenses`: user_id, plan_id, status, starts_at, expires_at, duration_snapshot, price_snapshot_idr, feature_snapshot jsonb, activated_from_order_id unique, reason.
- `license_orders`: order_code unique, user_id, plan_id, plan_snapshot jsonb, amount_idr, channel (`web`,`telegram`), status, provider_reference unique, provider_external_id unique, provider_contract_id, provider_payload_redacted, qr_url, qr_content, expires_at, paid_at, license_id.
- `license_events`: license_id, actor_user_id, event_type, reason, metadata jsonb.
- `transactions`: project_id, user_id, external_id, provider_reference unique, provider_external_id unique, amount_idr, status, provider_payload_redacted, qr_url, qr_content, expires_at, paid_at; unique project_id+external_id.
- `wallets`: user_id primary key, currency `IDR`, cached_balance_idr (projection only), timestamps.
- `wallet_ledger`: user_id, entry_type, amount_idr signed, reference_type, reference_id, idempotency_key unique, metadata jsonb, created_at. Append-only.
- `withdrawal_requests`: user_id, amount_idr (check >= 50000), status, destination_encrypted, reviewer_id, review_note, paid_at.
- `webhook_endpoints`: project_id unique, url, secret_encrypted, enabled 0/1, subscribed_events jsonb.
- `webhook_events`: project_id, event_type, payload jsonb, idempotency_key unique.
- `webhook_deliveries`: event_id, attempt, status, response_code, next_attempt_at, last_error.
- `provider_events`: provider, external_id unique, event_type, raw_payload_redacted, signature_valid 0/1, processed_at.
- `telegram_users`: telegram_user_id unique, user_id unique, username, linked_at, is_blocked 0/1.
- `telegram_verifications`: user_id, telegram_user_id, code_hash, expires_at, consumed_at.
- `telegram_updates`: update_id primary key (webhook dedupe).
- `telegram_messages`: telegram_user_id, direction, message_type, status, metadata.
- `telegram_broadcasts`: created_by, message, audience, status, scheduled_at.
- `telegram_groups`: chat_id unique, title, enabled 0/1, purpose.
- `telegram_bot_settings`: key primary key, encrypted_value, updated_by.
- `admin_totp`: admin_user_id primary key, encrypted_secret, enabled_at, last_verified_at, last_totp_step.
- `admin_recovery_codes`: admin_user_id, code_hash unique, used_at.
- `admin_audit_logs`: actor_id, action, target_type, target_id, metadata, ip.
- `support_rooms`: user_id unique, status (`open`,`closed`).
- `support_messages`: room_id, sender (`user`,`admin`), sender_id, body.
- `idempotency_keys`: scope, idempotency_key, request_hash, response_status, response_body; unique scope+key.
- `api_usage_daily`: api_key_id, day date, request_count; primary key api_key_id+day.
- `app_meta`: key primary key, value.

## Database invariants
- One project per user enforced with unique index on `projects.owner_user_id`.
- One license per order enforced with unique `licenses.activated_from_order_id`.
- Provider callback external ID unique.
- Ledger idempotency key unique.
- Wallet ledger rows cannot be updated/deleted: triggers `wallet_ledger_append_only_update`/`_delete` call `nearpay_reject_ledger_mutation()`.
- Client roles cannot write wallet ledger entries: `0002` revokes insert/update/delete from anon/authenticated.
- License activation is a transaction in the trusted backend with `FOR UPDATE` and unique constraints.
- Payment reconciliation locks the order/transaction row (`FOR UPDATE`) and validates expected amount, currency, and reference.
- Withdrawal reservation and release are atomic ledger entries.
- RLS policies scope rows by `auth.uid()`. App auth uses custom sessions, so `auth.uid()` is only non-null for direct Supabase JWT clients; treat RLS as defense-in-depth, not the primary authz layer.
- Admin access uses server-verified role + TOTP assurance; never rely on user-editable metadata.

## Operational notes
- `PG_POOL_MAX` defaults to 5; keep it small when using a Supabase pooler.
- `PGSSL_NO_VERIFY=true` hanya jika chain sertifikat provider tidak dapat diverifikasi (kasus Supabase pooler di project ini). Aplikasi juga otomatis fallback ke `rejectUnauthorized:false` untuk host `.supabase.com`/`.supabase.co` jika verifikasi TLS gagal dengan `SELF_SIGNED_CERT_IN_CHAIN`, dan menulis warning ke log. Untuk TLS penuh, sediakan CA/SSL yang benar daripada mematikan verifikasi.
- Back up before destructive changes; no migration deletes data.
