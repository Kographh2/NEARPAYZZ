# NearPay

NearPay adalah SaaS API QRIS berlisensi: pengguna membeli lisensi, membuat project, membuat QRIS dinamis lewat API, menerima settlement ke wallet, lalu menarik saldo. Pembayaran lisensi diproses lewat BinderPay dan diverifikasi server-side.

## Identitas
- Brand: NearPay
- Tagline: Payments. Closer.
- Web: `https://nearpay.biz.id`
- API: `https://api.nearpay.biz.id`
- QRIS provider: BinderPay
- Telegram: NearPay Bot, dikelola Super Admin melalui dashboard
- Kontak bantuan: `087789583465` — `Omzetara | ADMIN`

## Status implementasi
Aplikasi adalah satu project Next.js di root repo (tanpa monorepo) dan memakai **Supabase PostgreSQL sebagai satu-satunya database** — tidak ada fallback SQLite/database lokal.

Sudah tersedia:
- Auth email/password, sesi HttpOnly, middleware proteksi route, dan role `super_admin`.
- License gate: dashboard terkunci sampai lisensi aktif; halaman harga, checkout QRIS, dan aktivasi lisensi otomatis setelah pembayaran terverifikasi.
- Dashboard user: ringkasan, transaksi, wallet + penarikan, project + API key, webhook, pengaturan, Telegram linking, dukungan.
- API publik `/v1` dengan API key, lisensi server-side, rate limit, dan idempotency.
- BinderPay adapter SNAP (sign/verify + HTTP client). Callback idempotent untuk transaksi dan order lisensi.
- Ledger wallet append-only (trigger Postgres), fee platform, reservasi penarikan, dan review admin.
- Webhook outbox dengan signature HMAC, retry backoff, dan delivery log.
- Bot Telegram: linking via kode dari dashboard, perintah baca akun, broadcast admin.
- Super Admin: TOTP + recovery codes, assurance 15 menit, audit log, paket, lisensi, pembayaran, penarikan, dukungan, dan Telegram.
- Skema Supabase di `supabase/migrations/` (`0001` schema, `0002` RLS + revoke tulis ledger).
- Unit/integration tests untuk callback duplikat, signature invalid, amount mismatch, order kedaluwarsa, aktivasi idempotent, replay TOTP, isolasi user, lisensi kedaluwarsa, dan reservasi penarikan. Suite database otomatis skip jika `TEST_DATABASE_URL` tidak diisi.

Koneksi aplikasi ke Supabase sudah diverifikasi (query, transaksi, dan multi-statement berjalan lewat pooler). Belum terverifikasi: RLS dengan role anon/authenticated dan BinderPay sandbox (provider menolak signature — lihat Known gaps).

## Mulai cepat
Prasyarat:
- Node.js >= 22.
- Project Supabase dengan schema dari `supabase/migrations/` sudah diterapkan.
- Kredensial BinderPay sandbox (untuk mode live).

```bash
npm install
# isi DATABASE_URL (dan BinderPay PEM) di .env.local atau .env
npm run db:migrate   # idempotent; aman dijalankan ulang
npm run seed         # paket demo + super admin jika SUPER_ADMIN_* diisi
npm run dev
```

Buka `http://localhost:3000`. Area admin meminta enrollment TOTP di `/admin/security` sebelum halaman sensitif dapat diakses.

`DATABASE_URL` memakai connection string Supabase (session pooler), contoh:

```
postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
```

Tanpa `DATABASE_URL`, aplikasi menolak start dengan pesan bahwa database lokal tidak lagi dipakai.

## Perintah
```bash
npm run dev        # Next.js dev server (port 3000)
npm run build      # production build
npm run start      # jalankan hasil build
npm run lint
npm run typecheck
npm run test       # vitest; suite DB jalan jika TEST_DATABASE_URL diisi
npm run db:migrate # terapkan supabase/migrations ke DATABASE_URL
npm run seed
```

## Arsitektur
- Root repo — satu aplikasi Next.js App Router (UI, server actions, route handlers). Tidak ada `apps/` atau `packages/`.
- `src/shared` — konstanta, label status, formatter IDR.
- `src/server` — auth, crypto, TOTP, config, provider BinderPay, services domain.
- `src/server/db` — akses PostgreSQL (`pg` Pool), transaksi, migration runner, seed.
- `supabase/migrations` — schema produksi dan RLS.
- `supabase/migrations/0002_rls_policies.sql` — tenant isolation; dilewati otomatis saat dijalankan di Postgres tanpa `auth.uid()` (mis. database test).

Semua nominal uang disimpan sebagai integer IDR (`bigint`). Saldo adalah hasil agregasi ledger, bukan nilai yang dipercaya dari client.

## API publik `/v1`
Autentikasi: `Authorization: Bearer np_test_...` atau `np_live_...`. Lisensi aktif wajib untuk operasi baru. Operasi create/cancel/withdrawal mewajibkan header `Idempotency-Key`.

- `POST /v1/qris/create`
- `GET /v1/qris/:id` (`?check=true` untuk query provider saat live)
- `POST /v1/qris/:id/cancel`
- `GET /v1/transactions`
- `GET /v1/transactions/:id`
- `GET /v1/balance`
- `GET /v1/balance/history`
- `POST /v1/withdrawals`
- `GET /v1/withdrawals`
- `GET /v1/project`
- `GET /v1/usage`

Error selalu berbentuk:

```json
{ "error": { "code": "LICENSE_REQUIRED", "message": "Lisensi aktif diperlukan.", "request_id": "..." } }
```

Dokumentasi interaktif untuk developer tersedia di `/docs`.

## Callback, Telegram, dan cron
BinderPay callback:
- URL kanonik: `POST /v1/webhooks/binderpay/qris`
- Alias sesuai path SNAP provider: `POST /v1.0/qr/qr-mpm-notify`
- Signature diverifikasi memakai path callback terdaftar (`/v1.0/qr/qr-mpm-notify`), timestamp ±5 menit, partner ID, dan dedupe `X-EXTERNAL-ID`.
- Mode simulator menerima callback tanpa signature hanya untuk pengembangan lokal.

Telegram webhook:
- Set webhook Telegram ke `https://api.nearpay.biz.id/v1/webhooks/telegram` dengan `secret_token` yang sama dengan `TELEGRAM_WEBHOOK_SECRET`.
- Perintah user: `/start [KODE]`, `/help`, `/balance`, `/mutation`, `/transactions`, `/license`, `/usage`, `/unlink`.

Cron (wajib di production):
- `GET`/`POST /api/cron/tick` dengan `Authorization: Bearer $CRON_SECRET`.
- Menjalankan: expire order/transaksi/lisensi, retry webhook, kirim outbox Telegram, cleanup idempotency key.
- Broadcast mengirim batch pertama langsung saat dibuat; sisa antrean diproses di background atau cron. Admin juga bisa memakai tombol **Proses antrean sekarang** di `/admin/telegram`.
- `vercel.json` default harian (`0 0 * * *`) agar aman di Vercel Hobby. Untuk tick tiap menit, gunakan Vercel Pro Cron atau scheduler eksternal (GitHub Actions/server cron).

## Deployment (Vercel + Supabase)
1. Push repo ke GitHub, import di Vercel. **Root Directory = root repo** (bukan subfolder), framework Next.js, Node 20/22.
2. Set environment variables di Vercel untuk production dan preview (atau salin dari `.env` untuk lokal). Wajib: `DATABASE_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_API_URL`, `API_KEY_PEPPER`, `APP_ENCRYPTION_KEY`, `TOTP_ENCRYPTION_KEY`, `CRON_SECRET`, `WEBHOOK_SIGNING_SECRET`, `BINDERPAY_PARTNER_ID`.
   Untuk Supabase pooler, set `PGSSL_NO_VERIFY=true` (atau biarkan unset; aplikasi otomatis fallback ke TLS tanpa verifikasi untuk host `.supabase.com` saat verifikasi gagal, dan menulis warning ke log).
3. Terapkan migrasi: `npm run db:migrate` dari mesin lokal dengan `DATABASE_URL` produksi, atau `supabase db push`.
4. Untuk BinderPay di Vercel, isi `BINDERPAY_PRIVATE_KEY_PEM`/`BINDERPAY_PUBLIC_KEY_PEM` dengan isi PEM asli dan escape newline sebagai `\n` (file `.pem` tidak ikut ter-deploy).
5. Daftarkan callback BinderPay ke `https://api.nearpay.biz.id/v1.0/qr/qr-mpm-notify` dan pastikan domain publik HTTPS.
6. Middleware memisahkan domain: domain utama untuk halaman web dan `/api/*` internal; domain API untuk `/v1/*`, `/v1.0/*`, dan `/api/cron/tick`. `/v1/*` di domain utama redirect 308 ke domain API; host lain 404 di production. Pastikan kedua domain terattach di Vercel dan `NEXT_PUBLIC_APP_URL`/`NEXT_PUBLIC_API_URL` sesuai.
7. `pg` sudah ditandai `serverExternalPackages`; pool dibatasi `PG_POOL_MAX` (default 5) untuk menghindari kehabisan koneksi pooler.

## Tests
```bash
npm run test
# Dengan database test terpisah:
$env:TEST_DATABASE_URL="postgresql://..."; npm run test
```
`bootstrapDb()` menerapkan migrasi dan seed ke `TEST_DATABASE_URL`. Jangan arahkan ke database produksi.

## Model uang
- Settlement transaksi sukses menambah `amount_idr` ke ledger.
- Fee platform Rp100 dicatat sebagai debit wallet terpisah; nominal QRIS pembeli tidak dinaikkan.
- Penarikan minimum Rp50.000, membuat entri `withdrawal_reserve`; penolakan admin mengembalikan saldo lewat `withdrawal_release`.
- Ledger append-only; trigger `nearpay_reject_ledger_mutation` menolak update/delete.
- Kebijakan saldo negatif/fee belum dipilih product owner; saat ini fee tetap dicatat sehingga saldo dapat negatif. Ini harus diputuskan sebelum launch.

## Keamanan
- API key hanya ditampilkan sekali; server menyimpan HMAC hash.
- Service-role/private key/bot token tidak pernah dikirim ke client.
- TOTP admin wajib, dengan replay protection dan recovery code sekali pakai.
- Semua tindakan admin sensitif masuk audit log.
- Webhook outbound ditandatangani per endpoint; verifikasi memakai raw body.
- Password di-hash dengan scrypt; sesi disimpan sebagai hash token.
- Rate limit API: 120/menit per key dan 300/menit per IP. Limiter saat ini in-memory (per instance).
- RLS Supabase aktif untuk tabel aplikasi; anon/authenticated tidak bisa menulis `wallet_ledger`.

## Known gaps / TODO production
1. **RLS Supabase belum diuji** dengan role anon/authenticated. Aplikasi terhubung sebagai role database utama (bypass RLS), jadi policy belum tervalidasi lewat Supabase client biasa.
2. **BinderPay sandbox belum lolos autentikasi.** Request SNAP ke `https://api-sandbox.binderpay.id` selalu dibalas HTTP 401 `4015100` (invalid signature/timestamp). Perlu konfirmasi pasangan private key ↔ partner `BP293370`, masa berlaku kredensial, dan kemungkinan IP allowlist. Semantik `amount`/`feeAmount` provider juga harus dikonfirmasi.
3. **Telegram** memerlukan bot token, username, dan webhook secret. Pembelian lisensi dari Telegram belum diimplementasikan (web sudah).
4. **Email** belum terhubung; reset password menampilkan tautan di development. Integrasi email transaksional masih TODO.
5. **Kebijakan fee saat saldo tidak cukup** (overdraft/hold QR baru) belum diputuskan.
6. **Rate limiter durable** (Redis/DB) diperlukan untuk deployment multi-instance.
7. **OpenAPI 3.1** belum digenerate; kontrak saat ini ada di `docs/API_CONTRACT.md` dan `/docs`.
8. Deployment, DNS, scheduler, backup, monitoring, dan rotasi secret belum dikonfigurasi.

## Keputusan bisnis yang dikunci
1. SaaS wajib lisensi. Setelah register/login, dashboard terkunci sampai membeli lisensi.
2. User diarahkan ke `/price`.
3. Paket lisensi dan masa aktif dikonfigurasi Super Admin (hari atau lifetime).
4. Pembelian lisensi tersedia dari website dan Telegram.
5. Kedua kanal memakai order/payment service yang sama.
6. Telegram Bot dikendalikan Super Admin; user hanya melihat data akunnya sendiri.
7. Lisensi diterbitkan otomatis setelah BinderPay mengonfirmasi pembayaran lunas.
8. Reward Rp50 tidak boleh diimplementasikan di versi pertama.
9. Fee platform Rp100 dipotong dari saldo developer per transaksi sukses; nominal QRIS tidak dinaikkan.
10. Minimum withdrawal Rp50.000.
11. Satu user hanya boleh memiliki satu project aktif.
12. Super Admin wajib TOTP authenticator + recovery codes.
