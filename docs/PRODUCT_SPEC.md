# Product Specification — NearPay

## Product
NearPay adalah SaaS untuk developer yang membutuhkan API QRIS, dashboard transaksi, wallet ledger, webhook, dan notifikasi Telegram. Akses fitur berlisensi hanya tersedia setelah lisensi aktif.

## Roles
- `user`: pemilik satu project.
- `super_admin`: kontrol penuh platform; wajib TOTP.
- `support_admin` tidak termasuk default rilis pertama; jangan buat role ini tanpa persetujuan.
- Telegram user: bukan role admin; hanya akses data akun yang sudah terhubung.

## User journey
1. Register/login.
2. Masuk ke dashboard route.
3. Jika belum punya lisensi aktif, render dashboard preview di belakang overlay blur dan CTA `/price`.
4. Pilih license plan.
5. Buat order dari website atau Telegram.
6. BinderPay generate QRIS.
7. User bayar.
8. Callback/query terverifikasi.
9. Backend mengaktifkan lisensi sekali.
10. Dashboard dan API access terbuka.

## License rules
- Plan configurable oleh Super Admin: name, description, price, duration type (`days`/`lifetime`), duration days, feature flags, active state, sort order.
- Simpan snapshot plan saat order dibuat dan saat lisensi diterbitkan.
- Perubahan harga/durasi plan tidak mengubah lisensi yang sudah terbit.
- Satu lisensi terikat ke satu user.
- User dapat membeli perpanjangan. Kebijakan stacking: tambahkan durasi dari tanggal expired saat ini jika masih aktif; jika expired, mulai dari waktu aktivasi pembayaran. Lifetime tidak ditambah.
- Status: pending, active, expired, suspended, revoked, cancelled.
- Suspended/revoked harus punya reason, actor, timestamp, audit entry.
- Jangan hapus transaksi/lisensi untuk menyamarkan histori.

## License gate
- UI blur hanya visual.
- Semua API protected route memanggil `requireActiveLicense`.
- User tanpa lisensi aktif hanya boleh mengakses auth/profile, `/price`, checkout, billing status, support, dan license info.
- API developer key ditolak jika license tidak active.
- Saat lisensi expired, hentikan request baru yang berlisensi; transaksi yang sudah dibuat tetap harus dapat di-query/di-webhook sesuai aturan settlement.
- Jangan mengunci halaman pembayaran/renewal.

## Billing
- Website dan Telegram menggunakan service order yang sama.
- QRIS dibuat di backend melalui BinderPay.
- Render `qrUrl` sebagai gambar remote setelah domain/URL divalidasi; jika tidak tersedia, render `qrContent` dari provider menjadi QR lokal (payload apa adanya, bukan URL gambar).
- Simpan `qrContent` hanya untuk kebutuhan yang benar-benar diperlukan; jangan menganggap itu URL gambar.
- Tampilkan detail order sebagai teks dan tombol `Cek Pembayaran`.
- Tombol hanya memicu query server-side; tidak menandakan lunas.
- Webhook signature dan query status adalah sumber verifikasi.
- Mismatch amount/currency/reference harus ditandai review; jangan aktifkan otomatis.
- Expired/cancelled payment tidak dapat mengaktifkan lisensi.

## Wallet and fee
- Platform fee: Rp100 untuk setiap pembayaran transaksi developer yang sukses.
- Fee dibebankan ke saldo developer, bukan ditambahkan ke nominal QRIS customer.
- Reward Rp50 tidak ada pada versi pertama; jangan membuat tabel/logic reward aktif.
- Minimum withdrawal: Rp50.000.
- Ledger append-only; saldo bukan field yang diedit client.
- Withdrawal manual review, reserve funds saat pending, release jika rejected/cancelled, debit final saat completed.

## Project
- Satu project aktif per user, enforce database unique constraint/transaction.
- Project wajib disetujui sebelum live usage jika kebijakan compliance mengharuskannya.
- Prohibited use review: suspend project/account sesuai kebijakan dan hukum yang berlaku. Jangan otomatis menyita dana; proses dana mengikuti kewajiban provider dan hukum.

## Support
- WhatsApp: `087789583465` display name `Omzetara | ADMIN`.
- Template chat menyertakan email, user ID, kategori kendala; jangan sertakan password/API secret.
- In-app live chat disediakan.

## Out of scope v1
- Reward Rp50.
- Multi-project per user.
- Subscription auto-renewal.
- Public landing page marketing; `/` diarahkan ke dashboard atau login sesuai auth.
- Telegram admin commands dari akun user biasa.
