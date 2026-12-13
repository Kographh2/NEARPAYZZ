# Architecture

## Stack (implemented)
- Single Next.js app at the repo root; no monorepo workspaces.
- Web: Next.js App Router + TypeScript strict.
- API: Next route handlers (one canonical app; `/v1` public API + provider/Telegram webhooks).
- UI: Tailwind CSS + accessible component primitives + Lucide.
- Database: Supabase PostgreSQL only (`pg` Pool, no local DB). Migrations live in `supabase/migrations`.
- Auth: custom email/password sessions in the current build (Supabase Auth not wired); RLS policies are defense-in-depth for direct Supabase client access.
- Telegram: Telegram Bot API webhook.
- Validation: Zod.
- Tests: Vitest + integration tests + Playwright.
- OpenAPI for public API documentation.

## Domains
- `nearpay.biz.id`: web dashboard, price, docs, super-admin.
- `api.nearpay.biz.id`: public developer API and internal provider/Telegram webhooks.
- Middleware memisahkan keduanya: domain utama untuk halaman web dan `/api/*` internal; domain API untuk `/v1/*`, `/v1.0/*`, dan `/api/cron/tick`. `/v1/*` di domain utama redirect 308 ke domain API; host lain 404 di production.
- Telegram webhook route hosted on API domain.

## Main modules
1. Auth/profile.
2. License plan/order/entitlement.
3. BinderPay adapter.
4. Payment orchestration.
5. Project/API key.
6. QRIS transaction.
7. Wallet ledger/withdrawal.
8. Developer webhook delivery.
9. Telegram account linking and commands.
10. Super Admin/TOTP/audit.
11. Support/live chat.
12. Compliance review.

## Payment architecture
- `PaymentOrderService` is shared by web and Telegram.
- Channel is metadata (`web` or `telegram`) only.
- Order is created in DB before provider request.
- Provider request is idempotent using unique external reference.
- Provider response is persisted; callback is mapped to internal order.
- Query endpoint calls BinderPay from server.
- Callback and query both feed the same `PaymentReconciliationService`.
- Activation runs in a DB transaction with unique constraints.
- Never call provider from browser or Telegram client.

## API key architecture
- Prefixes: `np_test_` and `np_live_`.
- Generate high entropy secret once.
- Store HMAC/hash using server pepper; display secret once.
- Resolve key by prefix then constant-time compare.
- Scope key to single project.
- Rate limit by key and IP.
- Support idempotency keys for create operations.

## Telegram architecture
- Webhook secret token validation.
- Store Telegram user ID as BIGINT/string-safe representation.
- One Telegram identity may link to one NearPay account unless product explicitly allows multi-link.
- One-time random verification challenge with TTL and hashed code.
- Commands call the same domain services as web/API.
- Admin-only configuration endpoints require authenticated Super Admin + TOTP freshness.
- Broadcast jobs queue with rate limiting and delivery tracking.

## Reliability
- Use DB outbox pattern for webhook delivery, Telegram notifications, and payment side effects.
- Retry with exponential backoff and max attempts.
- Store provider events and raw callback metadata for audit, but redact secrets/PII.
- Scheduled jobs: license expiry reconciliation, pending payment expiry, webhook retries, withdrawal review reminders.
