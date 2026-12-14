# NearPay Telegram Bot

## Ownership and access
- Bot configuration and administration are controlled by Super Admin from NearPay website only.
- Regular users can access only their own linked account data.
- Do not expose admin commands to normal users.
- Admin broadcast/group controls require Super Admin session, role check, and recent TOTP verification in web dashboard.

## Account linking
1. User sends `/start`.
2. Bot explains account linking and provides dashboard deep link.
3. Backend creates cryptographically random one-time challenge with short expiry (e.g. 5 minutes).
4. Store only hash of challenge.
5. User confirms from authenticated NearPay dashboard.
6. Backend consumes challenge atomically and links Telegram ID to user.
7. Dashboard status transitions: not linked → pending → linked / failed / expired.
8. Support unlink and re-link with audit event.

Do not rely on a manually typed Telegram username; bind by immutable Telegram numeric user ID.

## User commands
- `/start`: welcome and verification.
- `/help`: usage.
- `/balance`: wallet balance.
- `/mutation`: paginated wallet ledger.
- `/transactions`: recent transactions.
- `/license`: license state and expiry.
- `/usage`: API usage summary.
- `/unlink`: unlink own Telegram account.

## Purchase from Telegram
- User selects a published license plan.
- Bot calls same `LicenseOrderService` as web.
- Backend creates QRIS through BinderPay.
- Bot sends QR image using validated `qrUrl`, with order details as text.
- Inline `Cek Pembayaran` button calls a signed internal callback/action; it only triggers server-side query.
- Provider confirmation activates license once.
- Bot edits/sends status message after backend state changes.
- Expired orders can be replaced; don't create unlimited duplicate pending orders without rate limits.

## Super Admin website controls
- Bot status and webhook health.
- Configure welcome/help copy.
- Manage allowlisted notification groups.
- Broadcast composer with preview, audience selection, confirmation, rate limit, audit log.
- Broadcast delivery starts immediately after creation: the first batch is sent in-request and the rest continues in the background or on the next cron tick.
- "Proses antrean sekarang" drains pending outbox messages manually when cron is delayed.
- Broadcast status is reconciled from its outbox messages (`sending` → `completed`/`failed`), so a finished broadcast never stays "Dalam antrean".
- View linked-user count and message delivery logs.
- Rotate bot token and webhook secret.
- Manage announcement templates.
- No bot token in client code or user-readable tables.

## Webhook security
- Configure Telegram webhook secret token.
- Validate `X-Telegram-Bot-Api-Secret-Token`.
- Validate update IDs and deduplicate.
- Rate-limit commands per user/chat.
- Escape Telegram Markdown/HTML.
- Avoid logging sensitive wallet data.
- Broadcast queue respects Telegram rate limits and handles blocked users.

## Example bot messages
Welcome:
"Selamat datang di NearPay. Hubungkan Telegram dari dashboard untuk melihat saldo, mutasi, transaksi, dan lisensi akunmu."

Payment:
"Pembayaran lisensi\nPaket: {plan_name}\nOrder: {order_code}\nNominal: {formatted_amount}\nStatus: Menunggu pembayaran\n\nScan QRIS berikut. Setelah membayar, tekan Cek Pembayaran."

Success:
"Pembayaran berhasil diverifikasi. Lisensi NearPay kamu sudah aktif sampai {expiry_or_lifetime}."
