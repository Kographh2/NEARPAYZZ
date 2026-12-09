# Security and Operations

## Authentication and roles
- Supabase Auth for user sessions.
- Store role in protected server-managed profile/claims; never trust user-editable metadata.
- Super Admin requires password/session + TOTP.
- Require recent TOTP for high-risk actions: revoke license, issue manual license, change provider settings, broadcast, manage withdrawals, rotate secrets.
- Recovery codes are one-time, hashed, and shown only once.

## TOTP
- Use RFC 6238 compatible TOTP.
- Encrypt secret at rest with dedicated encryption key.
- Provide enrollment QR URI only over authenticated admin session.
- Verify code before enabling.
- Prevent replay within same time step where practical.
- Recovery codes generated securely and stored hashed.

## API keys
- High entropy random values.
- Store hash/HMAC only, using server-side pepper.
- Show plaintext once.
- Revoke and rotate.
- Never log Authorization header.

## Webhooks
- Verify BinderPay RSA-SHA256 callback.
- Validate timestamp ±5 minutes per provider documentation.
- Preserve raw body for signature verification.
- Validate partner ID.
- Deduplicate external ID.
- Use idempotent database transactions.
- Developer webhook uses HMAC-SHA256, timestamp, event ID, replay protection, retries.

## Wallet
- Append-only ledger.
- Atomic debit/credit RPC.
- Idempotency key for every posting.
- No client writes.
- Daily reconciliation and audit export.
- Withdrawal funds reserved while pending; release on rejection/cancellation; final debit on completed.

## Privacy
- Minimize stored PII.
- Encrypt payout destination details.
- Restrict support/admin access.
- Redact provider payloads and secrets.
- Define retention/deletion policy with applicable legal requirements.

## Compliance
- Review prohibited and suspicious use cases.
- Provide suspension reason and appeal/support process.
- Do not promise automatic forfeiture of user funds.
- Handle funds according to provider contract and applicable law.
