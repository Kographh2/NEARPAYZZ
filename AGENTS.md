# AGENTS.md — NearPay

## Tujuan
Bangun NearPay sebagai SaaS API QRIS dengan sistem lisensi. Ikuti keputusan bisnis di README dan detail teknis di `docs/`.

## Wajib sebelum coding
- Baca `README.md`, `CLAUDE.md`, `brand/BRAND_GUIDELINE.md`.
- Baca `docs/PRODUCT_SPEC.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/API_CONTRACT.md`, `docs/BINDERPAY_INTEGRATION.md`, `docs/TELEGRAM_BOT.md`, `docs/SECURITY.md`.
- Jangan mengganti brand colors, tagline, atau style tanpa instruksi.
- Jangan menambah fitur reward pada rilis pertama.

## Prinsip implementasi
- TypeScript strict; validasi input server-side.
- Semua nilai rupiah disimpan sebagai integer BIGINT (IDR), bukan floating point.
- Database ledger menjadi sumber kebenaran saldo.
- Semua proses uang, pembayaran, lisensi, dan webhook wajib idempotent.
- Jangan percaya status pembayaran dari client/browser/Telegram message.
- BinderPay callback diverifikasi menggunakan raw body, signature, timestamp, partner ID, dan external ID.
- Jangan menyimpan private key, bot token, service-role key, atau API secret di client.
- Supabase service-role hanya di server.
- Terapkan RLS tenant isolation dan test policy.
- Gunakan database transaction/RPC untuk operasi saldo dan aktivasi lisensi.
- Catat tindakan admin di audit log.
- Jangan pernah membuat endpoint admin hanya dengan menyembunyikan tombol di frontend.
- Jangan mengembalikan API key secret lagi setelah proses pembuatan awal.
- Satu user hanya satu project aktif; enforce dengan unique constraint/transaction.
- Lisensi harus diverifikasi server-side pada setiap route yang membutuhkan lisensi.

## UI
- Ikuti `brand/BRAND_GUIDELINE.md`.
- Minimalis, dark-first, rapi, cepat, responsif.
- Jangan gunakan emoji sebagai ikon UI. Gunakan Lucide.
- Hindari dashboard "AI slop": gradient berlebihan, glassmorphism berlebihan, kartu berulang, heading marketing generik.
- Loading, empty, error, success, expired, suspended, dan unauthorized states harus dirancang.
- Dashboard terkunci memakai overlay blur sebagai presentasi; keamanan sesungguhnya tetap ditegakkan backend.

## Kualitas
- Tambahkan unit, integration, dan end-to-end tests.
- Uji callback duplicate, callback invalid signature, amount mismatch, expired order, concurrent activation, replay, user isolation, expired license, dan withdrawal reservation.
- Jangan mengklaim integrasi BinderPay aktif sebelum sandbox test berhasil.
- Jangan hardcode contoh response menjadi hasil transaksi.
- Semua TODO yang membutuhkan credential/approval eksternal harus terdokumentasi.

## Workflow
- Kerjakan satu vertical slice sampai tuntas.
- Jalankan lint, typecheck, tests, build.
- Perbaiki error sebelum pindah.
- Update docs jika kontrak atau skema berubah.
