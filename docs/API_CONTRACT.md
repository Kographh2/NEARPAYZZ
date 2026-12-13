# API Contract (proposed v1)

All JSON errors use a stable shape:
`{ "error": { "code": "LICENSE_REQUIRED", "message": "Lisensi aktif diperlukan.", "request_id": "..." } }`

## Domains
- Main web: `https://www.nearpay.biz.id` (halaman web dan `/api/*` internal).
- API: `https://api.nearpay.biz.id` (`/v1/*`, `/v1.0/*`, `/api/cron/tick`).
- `/v1/*` di domain utama redirect 308 ke domain API. Host lain 404 di production.

## Public developer API
- `POST /v1/qris/create`
- `GET /v1/qris/:id`
- `POST /v1/qris/:id/cancel`
- `GET /v1/transactions`
- `GET /v1/transactions/:id`
- `GET /v1/balance`
- `GET /v1/balance/history`
- `POST /v1/withdrawals`
- `GET /v1/withdrawals`
- `GET /v1/project`
- `GET /v1/usage`

Authentication: `Authorization: Bearer np_live_...` or test key. Require active license for all new billable operations. Query access to existing transactions may follow retention/support rules after expiry.

## Platform web/internal API
- `GET /api/license/me`
- `GET /api/license/plans`
- `POST /api/license/orders`
- `GET /api/license/orders/:id`
- `POST /api/license/orders/:id/check`
- `POST /api/telegram/link-challenge`
- `POST /api/telegram/link-confirm`
- `POST /api/admin/license-plans`
- `POST /api/admin/licenses`
- `POST /api/admin/licenses/:id/suspend`
- `POST /api/admin/licenses/:id/revoke`
- `POST /api/admin/telegram/broadcast`
- `POST /api/admin/telegram/groups`
- `POST /api/admin/totp/enroll`
- `POST /api/admin/totp/verify`

## Provider webhooks
- `POST /v1/webhooks/binderpay/qris`
- `POST /v1/webhooks/telegram`

## Idempotency
- Require `Idempotency-Key` for create/payment/withdrawal operations.
- Store request hash and response.
- Same key + same payload returns original result.
- Same key + different payload returns conflict.
- Provider callback `X-EXTERNAL-ID` and internal provider reference must be deduplicated.

## Fee accounting
When a developer QRIS transaction is confirmed successful:
- Validate paid amount and provider reference.
- Record customer transaction amount as the requested payment amount (provider-specific amount semantics must be reconciled; never assume blindly).
- Add one ledger debit of Rp100 for the developer platform fee.
- Do not increase customer QRIS amount by Rp100.
- If developer balance cannot cover the fee, apply a documented policy (e.g. negative wallet/hold new QR generation) rather than silently skipping fee. Product owner must choose final overdraft policy before launch.
- Reward feature absent in v1.

## API docs
Generate OpenAPI 3.1 from schemas. Document authentication, errors, idempotency, rate limits, status enums, webhook signatures, and examples.
