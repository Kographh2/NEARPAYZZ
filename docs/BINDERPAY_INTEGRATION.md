# BinderPay QRIS Integration

Official docs reviewed: https://binderpay.id/docs (QRIS MPM + SNAP authentication/callback sections). Re-check this source before implementation because provider docs and account configuration may change.

## Base URLs
- Sandbox: `https://api-sandbox.binderpay.id`
- Production: `https://api.binderpay.id`

## SNAP request authentication
BinderPay documents RSA-SHA256 signatures. Required headers:
- `Content-Type: application/json`
- `X-TIMESTAMP`: ISO8601
- `X-SIGNATURE`: base64 RSA-SHA256 signature
- `X-PARTNER-ID`
- `X-EXTERNAL-ID`: unique external ID
- `CHANNEL-ID`: `QRIS` for QRIS channel

Signing:
1. Hash exact minified JSON request body using SHA-256, lowercase hex.
2. Build `UPPERCASE_METHOD:endpointPath:hashedBody:timestamp`.
3. Sign string with merchant private key using RSA-SHA256.
4. Base64 encode signature.

Do not assume the private key format; support PEM and validate at startup.

## Current sandbox status (2026-12-09)
Requests to `https://api-sandbox.binderpay.id` with partner `BP293370` are rejected.
Latest raw evidence from `node scripts/binderpay-diagnostic.mjs` (report in `diagnostics/`):
- `POST /v1.0/qr/qr-mpm-generate` -> HTTP `401`, body
  `{"responseCode":"4014700","responseMessage":"Timestamp expired"}`.
- Official `binderpay-nodejs@1.0.0` sends the same canonical SNAP signature and timestamp
  and is rejected identically, so the app's signing code is not the differentiator.
- The request timestamp is generated fresh immediately before send (4 ms delay), uses
  `+07:00` without milliseconds, and is the exact string signed and sent.
- BinderPay's `Date` header differs from local UTC by about 1.5 seconds (the header only
  has one-second precision).
- The locally generated signature verifies with the matching public key
  (SHA-256 SPKI fingerprint `36b9fc37ccd51a5cff2cbf03ae63e2ebb1ff683a9873daae48617f05f59b7602`).

Per BinderPay docs, `4014700` (generate) and `4015100` (query) mean **Invalid signature**;
the "Timestamp expired" message is misleading. Most likely remaining causes:
1. The public key registered for the sandbox partner/project is not the key matching
   `private_key.pem` (fingerprint above). Confirm the registered key and that a new key ID
   was created for the correct sandbox project.
2. The sandbox project/environment used for the key does not match `X-PARTNER-ID`.
3. Sandbox IP allowlisting is enabled and this machine/Vercel egress is not listed.

`public_key.pem` must remain BinderPay's callback public key
(`https://binderpay.id/docs/binderpay-public.pem`, SHA-256 fingerprint
`0bf155373586f65fd31fa50c35e9f47a159d97b997e786e9585d39d6608f7be7`). It was previously
overwritten with NearPay's own public key, which would break callback verification. The
outbound signing key is `private_key.pem` only.

Action required: confirm the registered key fingerprint/project and IP allowlist with
BinderPay before claiming the sandbox flow works. Do not switch to production until sandbox
success, pending, failed, duplicate, and invalid-signature cases are verified.

## Generate QRIS
`POST /v1.0/qr/qr-mpm-generate`

Documented request fields:
- `partnerReferenceNo` (merchant transaction ID)
- `amount.value`
- `amount.currency` = `IDR`
- `validityPeriod` (required when `additionalInfo.isStatic=false`)
- `additionalInfo.isStatic` = false for dynamic QRIS

Example shape (use runtime values; do not hardcode):
```json
{
  "partnerReferenceNo": "NP-LIC-ORDER-UNIQUE",
  "amount": { "value": "50000.00", "currency": "IDR" },
  "validityPeriod": "2026-12-08T12:00:00+07:00",
  "additionalInfo": { "isStatic": false }
}
```

Documented response includes:
- `responseCode`, `responseMessage`
- `partnerReferenceNo`
- `qrUrl`
- `qrContent`
- `amount`
- `feeAmount`
- `additionalInfo.contractId`
- `additionalInfo.expiredAt`

Important: the docs' example response shows returned `amount.value` can differ from requested amount and includes `feeAmount`. Treat amount/fee semantics as provider-account-specific and reconcile with BinderPay before production. Never assume NearPay fee and BinderPay fee are the same thing. Do not silently change the displayed amount. Validate expected amount against the agreed provider contract and show the actual payable amount returned by the provider when appropriate.

## QR image rendering
- Prefer the provider's documented `qrUrl` as the image source after validating HTTPS and allowed provider host.
- `qrContent` is QR payload text, not an image URL.
- If `qrUrl` is absent or fails host validation, `src/server/qris-display.ts` renders `qrContent` locally as a PNG data URL. The payload is used exactly as returned by the provider, never rebuilt from guessed transaction fields.
- Do not invent a QR image URL or generate a QR payload from guessed fields.
- Display payment details as normal text and include `Cek Pembayaran`.
- Button calls backend query; never mark paid from the click.
- If neither a validated `qrUrl` nor a renderable `qrContent` is available, show a retry/support state and keep query available.

## Query QRIS
`POST /v1.0/qr/qr-mpm-query`

Request:
- `originalPartnerReferenceNo`
- `serviceCode`: `"47"`
- `additionalInfo.contractId`

Response includes `latestTransactionStatus`, `transactionStatusDesc`, `paidTime`, `amount`, `feeAmount`.
Documented status `00` means success in query example. Implement a strict status mapping based on full provider docs and sandbox results.

## Cancel QRIS
`POST /v1.0/qr/qr-mpm-cancel`

Request:
- `originalPartnerReferenceNo`
- `reason`
- `additionalInfo.contractId`

Only cancel pending/eligible orders. Record provider response.

## Callback
QRIS callback endpoint path in docs: `/v1.0/qr/qr-mpm-notify` (the actual public URL can be routed internally to NearPay's webhook controller, but signature string must use the provider's registered SNAP endpoint path as configured). NearPay public callback URL: `https://api.nearpay.biz.id/v1.0/qr/qr-mpm-notify`; `/v1.0/...` on the main domain redirects 308 to the API domain.

Callback fields include:
- `originalReferenceNo`
- `originalPartnerReferenceNo`
- `latestTransactionStatus`
- `amount.value`, `amount.currency`
- `additionalInfo.contractId`, channel and optional issuer references.

Documented QRIS status mapping:
- `00` Success
- `01` Initiated
- `02` Paying
- `03` Pending
- `04` Refunded
- `05` Canceled
- `06` Failed
- `07` Not found

## Callback signature verification
BinderPay docs specify:
1. Read raw request body exactly as received.
2. Validate `X-TIMESTAMP` within ±5 minutes.
3. Hash raw body with SHA-256 lowercase hex.
4. Build `POST:{endpointPath}:{hashedBody}:{timestamp}`.
5. Verify `X-SIGNATURE` with BinderPay public key using RSA-SHA256.
6. Verify `X-PARTNER-ID` matches expected partner.
7. Deduplicate `X-EXTERNAL-ID`.
8. Process event idempotently.
9. Return HTTP 200 with QRIS response body only after successful processing; invalid signatures return non-200.

BinderPay docs show QRIS success response:
```json
{
  "responseCode": "2005200",
  "responseMessage": "success"
}
```

Provider docs mention callback retries. Implement idempotency even if retry schedule changes.

## Reconciliation
Both callback and manual query must call the same reconciliation service.
- Lock local order.
- Match partnerReferenceNo and contractId.
- Validate amount/currency and expected payment.
- Ensure order not already applied.
- Update payment state.
- Activate license once if license order.
- Emit outbox event for Telegram/web notifications.
- Store redacted provider payload.

## Production gate
Before production:
- Obtain approved merchant credentials and callback configuration.
- Confirm exact amount and fee semantics with BinderPay for NearPay account.
- Verify QR URL behavior and expiry.
- Test success, pending, failed, cancelled, expired, duplicate callback, invalid signature, amount mismatch, delayed callback.
- Never use live credentials in local examples or commit them.

## NearPay production configuration (2026-12-13)

Environment names used by `src/server/config.ts`:
- `BINDERPAY_MODE`: `production`/`live`/`prod` -> live; `sandbox`/`simulator`/`test`/`dev` -> simulator; `disabled`/`off`/`none` -> disabled. Empty in production is disabled (fail closed); empty outside production is simulator.
- `BINDERPAY_BASE_URL`: live must be `https://api.binderpay.id`; simulator uses `https://api-sandbox.binderpay.id`.
- `BINDERPAY_PARTNER_ID`: required for live.
- `BINDERPAY_CHANNEL_ID`: defaults to `QRIS`.
- Keys: `BINDERPAY_PRIVATE_KEY_PEM` or `BINDERPAY_PRIVATE_KEY_PATH` (default `private_key.pem`) for request signing; `BINDERPAY_PUBLIC_KEY_PEM` or `BINDERPAY_PUBLIC_KEY_PATH` (default `binderpay-public.pem`, fallback `public_key.pem`) for callback verification. An explicit PATH wins over the default and over the other PEM variable; it does not silently fall back. If both an inline PEM and a PATH are set, they must be identical; a mismatch is a configuration conflict and blocks readiness.

Key mapping in this repo:
- `private_key.pem`: NearPay merchant private key (RSA 2048) for signing SNAP requests. Do not commit or print.
- `binderpay-public.pem` and `public_key.pem`: BinderPay callback public key (RSA 1023, SHA-256 SPKI fingerprint `0bf155373586f65fd31fa50c35e9f47a159d97b997e786e9585d39d6608f7be7`). They are the same key. Do not overwrite `public_key.pem` with the merchant public key; that breaks callback verification.
- The merchant public key derived from `private_key.pem` (SHA-256 SPKI fingerprint `36b9fc37ccd51a5cff2cbf03ae63e2ebb1ff683a9873daae48617f05f59b7602`) is the key that must be registered at BinderPay for request signature verification. It is not the same key as the callback public key.
- `scripts/binderpay-diagnostic-production.mjs` is the read-only production check. It prints presence, mode, base URL, masked partner ID, PEM validity/type/size, fingerprints (metadata only), and readiness. It never calls the API or prints key contents.
- `scripts/binderpay-diagnostic.mjs` is sandbox-only and refuses a production base URL. Do not use it to conclude that production is misconfigured.

Production readiness requires all live reasons to be empty. A 1023-bit callback key is accepted but flagged as a warning because it is nonstandard; verify with BinderPay.

## Debugging 4014700 Invalid signature

The app logs request metadata before sending and the provider response on rejection:

- `[binderpay] snap request`: endpoint, partner ID, base URL, mode, external ID, timestamp, body SHA-256, private/callback key fingerprints, key sources, channel, and signature SHA-256.
- `[binderpay] snap request rejected`: HTTP status, `responseCode`, `responseMessage`, and a hint for `4014700`.

If the log is absent, the request is not reaching the deployed app (stale build, wrong domain/route, or an older deployment). If it is present:

1. `privateKeyFingerprint` must equal the public key registered at BinderPay for the partner/project. For the current key that is `36b9fc37ccd51a5cff2cbf03ae63e2ebb1ff683a9873daae48617f05f59b7602`. The callback key is `0bf155373586f65fd31fa50c35e9f47a159d97b997e786e9585d39d6608f7be7`; do not register or use the callback key for request signing.
2. If `privateKeySource` is `path`, the deployment is using a file/PATH. Vercel should use `_PEM` with a full PEM and remove stale `_PATH` values; an explicit PATH wins and can sign with an old key.
3. Check base URL, partner ID, and channel are production/QRIS and not sandbox values.
4. If the fingerprint matches but BinderPay still returns 4014700, ask BinderPay support to confirm the registered key fingerprint, partner/project, and IP allowlist. The sandbox evidence with the official library also returned 4014700, so key/project/IP is more likely than app signing.

`node scripts/binderpay-diagnostic-production.mjs` prints fingerprints and a dashboard checklist without calling the API. Local `.env` may use `_PATH` to `private_key.pem`/`binderpay-public.pem`; Vercel should use `_PEM` with full PEM values (or ensure the files are deployed).

## Production 4014700 / 4015100 diagnosis (2026-12-14)

Production partner `BP312613` rejected both generate (`4014700`) and a read-only
query (`4015100`) with `Invalid signature`. Evidence collected:

- The official `binderpay-nodejs@1.0.0` SDK produces the exact same
  string-to-sign, timestamp, headers, and RSA-SHA256 signature as this app, and
  it was rejected with the same `4015100` response using the same key.
- A random/invalid signature receives the same rejection. Changing the
  timestamp (`+07:00`, `Z`, milliseconds), body hash encoding, method case, and
  endpoint path format did not change the result.
- Therefore the signing implementation matches BinderPay's documented and
  official implementation. The remaining cause is key/account state, not code:
  the public half of the private key deployed to the server is not the public
  key registered for the production partner/project (or the request is blocked
  by an IP allowlist).

Do not "fix" this by changing the SNAP algorithm, adding a signature fallback,
or disabling verification. Do this instead:

1. Run `npm run binderpay:public-key` in the environment that serves production
   (use the same `BINDERPAY_PRIVATE_KEY_PEM` as Vercel). It prints the derived
   public key PEM and its SHA-256 SPKI fingerprint; it never prints the private
   key.
2. In the BinderPay dashboard, open the production project/partner and compare
   the registered request public key fingerprint with the printed fingerprint.
   If different, upload the printed public key (not `binderpay-public.pem`,
   which is BinderPay's callback key).
3. Run `npm run binderpay:check`. This sends one **read-only** QRIS query with a
   dummy reference; it does not create a transaction. A `4014700`/`4015100`/`4017700`
   result still means the key is not registered for this partner/project.
   Any other provider response means the signature was accepted.
4. If the fingerprint already matches but BinderPay still rejects, ask BinderPay
   support to confirm the project/partner mapping and IP allowlist for the
   production server.

Admin/project dashboard now also shows the active `Request key fingerprint`
(SHA-256 SPKI) so production and local environments can be compared without
reading server logs. The fingerprint is derived metadata and is safe to display;
never expose or upload the private key.
