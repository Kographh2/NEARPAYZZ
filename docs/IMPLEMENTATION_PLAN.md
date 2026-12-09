# Implementation Plan

## Phase 0 — Foundation
- Monorepo, lint, typecheck, formatting, CI.
- Supabase local/dev configuration and migrations.
- Shared schema and error contracts.
- Brand tokens, typography, layout primitives.

## Phase 1 — Auth and license gate
- Register/login/reset password.
- Profile and one-project constraint.
- License plan listing.
- Dashboard locked overlay.
- Backend license middleware.
- Super Admin role seed via secure manual process.

## Phase 2 — License purchase
- Super Admin CRUD plans.
- Web order creation.
- BinderPay adapter generate/query/cancel.
- QR image and payment detail screen.
- Check payment button.
- Callback verification + reconciliation.
- Idempotent license activation.
- Telegram purchase reuses same service.

## Phase 3 — Developer API and wallet
- API key management.
- Project configuration.
- QRIS create/query/cancel.
- Transactions.
- Fee Rp100 ledger debit on successful transaction.
- Balance/history.
- Withdrawal min Rp50,000 and manual review.
- Developer webhook endpoint, event queue, retry.

## Phase 4 — Telegram
- Bot webhook and secret validation.
- Account linking challenge.
- User commands.
- License purchase.
- Notifications.
- Super Admin bot management from web.

## Phase 5 — Super Admin security and operations
- TOTP enrollment/verification.
- Recovery codes.
- Audit log.
- Payment/license/user/withdrawal monitoring.
- Compliance review.
- Broadcast and group allowlist.

## Phase 6 — QA and launch
- RLS tests.
- Payment and callback integration tests.
- Concurrency/idempotency tests.
- E2E user purchase flow web and Telegram.
- Load/rate-limit tests.
- Backup/restore drill.
- Sandbox acceptance before production.
