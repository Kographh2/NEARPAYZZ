# CLAUDE.md — NearPay

Kamu adalah engineer senior yang mengimplementasikan NearPay sesuai blueprint repository ini.

Prioritas:
1. Correctness transaksi dan keamanan.
2. SaaS license enforcement.
3. BinderPay QRIS integration yang sesuai dokumentasi resmi.
4. Telegram account linking dan user-scoped bot.
5. UI sesuai brand guideline.

Sebelum mengubah file, baca `AGENTS.md` dan dokumen produk. Jangan menebak field API BinderPay. Jika dokumentasi tidak cukup, isolasi asumsi di adapter dan tandai sebagai perlu verifikasi sandbox.

## Rilis pertama
- Auth, profil, satu project per user.
- License plans dan licenses.
- `/price`, order lisensi, QRIS, tombol cek pembayaran.
- BinderPay generate/query/cancel + callback signature verification.
- Aktivasi lisensi idempotent.
- Dashboard license gate.
- API keys dan API QRIS developer.
- Wallet ledger dan fee Rp100 per transaksi sukses.
- Withdrawal minimum Rp50.000 dengan review manual.
- Webhook developer dengan signature dan retry.
- Telegram link verification, balance/mutation/transactions/license/usage.
- Super Admin dashboard, TOTP, audit log, Telegram management.
- Support link WhatsApp dengan template.

## Jangan lakukan
- Jangan implement reward Rp50 di rilis pertama.
- Jangan mengaktifkan lisensi berdasarkan screenshot atau klik tombol.
- Jangan menganggap `qrContent` sebagai image URL.
- Jangan menebak bentuk payload BinderPay di luar docs.
- Jangan memberikan akses admin ke Telegram user biasa.
- Jangan menampilkan dashboard data sensitif di belakang blur tanpa proteksi server.
- Jangan membuat saldo atau ledger bisa diedit langsung oleh client.
