# NearPay — Brand Guideline v1.0

**Tagline:** Payments. Closer.

Dokumen ini diturunkan dari gambar brand guideline yang diberikan user (`nearpay-brand-guideline-reference.webp`). Gambar tersebut menjadi referensi visual utama untuk implementasi.

## 1. Brand essence
NearPay adalah platform pembayaran dan developer API. Karakter brand:
- Modern, dekat, cepat, aman, dan developer-friendly.
- Tegas dan profesional, tetapi tidak kaku.
- Digital-first dengan aksen ungu yang kuat.
- Dark-first untuk aplikasi dashboard.

## 2. Logo
Logo pada referensi terdiri dari:
- Simbol abstrak berbentuk pita/N berwarna ungu dengan highlight/gradient.
- Aksen sparkle kecil di kanan atas simbol.
- Wordmark `NearPay`: "Near" putih, "Pay" ungu.
- Tagline `Payments. Closer.` menggunakan huruf tipis dengan tracking lebar.

### Variasi yang ditunjukkan
- Horizontal: simbol di kiri, wordmark di kanan.
- Vertical: simbol di atas, wordmark di bawah.
- App icon: simbol di dalam rounded-square gelap.
- Symbol-only: untuk favicon, avatar, dan compact UI.

### Aturan
- Gunakan file logo master/vector yang disetujui brand owner bila tersedia.
- Gambar referensi di folder ini adalah moodboard/brand sheet, bukan file logo transparan siap pakai.
- Jangan crop screenshot menjadi logo final untuk produksi.
- Jangan mengganti bentuk simbol, proporsi, warna, atau wordmark secara kreatif tanpa persetujuan.
- Jangan menambahkan outline, drop shadow berat, bevel, atau efek 3D baru.
- Jangan meletakkan logo di atas latar dengan kontras rendah.
- Jangan memiringkan atau meregangkan logo.
- Clear space minimum: tinggi simbol di sekeliling logo sebagai ruang aman.
- Minimum size pada referensi: 24px untuk lockup kecil; untuk penggunaan digital, pastikan wordmark masih terbaca. Symbol-only boleh lebih kecil jika jelas.

## 3. Color palette
Nilai di bawah dibaca dari brand sheet yang diberikan.

| Token | Hex | Penggunaan |
|---|---|---|
| Primary Purple | `#6C3BFF` | CTA, active state, link, highlight |
| Secondary Purple | `#A855F7` | Gradient accent, decorative highlight |
| Dark | `#0B0B0F` | Main background |
| Gray | `#6B7280` | Muted text, secondary UI |
| White | `#FFFFFF` | Main text on dark |

### Color usage
- Primary action: `#6C3BFF`.
- Secondary accent: `#A855F7`.
- Background utama: `#0B0B0F`.
- Surface dapat memakai turunan gelap seperti `#111116` dan `#17171F`, tetap jaga kontras.
- Text utama: `#FFFFFF`.
- Text sekunder: gunakan gray yang cukup terang untuk memenuhi kontras.
- Jangan gunakan ungu untuk seluruh teks panjang.
- Jangan menjadikan gradient sebagai background setiap card.

### Gradient
Gradient ungu boleh dipakai terbatas untuk:
- Hero brand section.
- CTA utama tertentu.
- Decorative abstract wave.
- Highlight logo/brand visual.

Contoh arah gradient: `#6C3BFF` ke `#A855F7`. Jangan gunakan gradient pada semua komponen.

## 4. Typography
Typeface referensi: **Plus Jakarta Sans**.

Gunakan:
- Bold: judul/angka utama.
- Medium: label dan navigasi.
- Regular: body copy.
- Tracking agak lebar hanya untuk tagline atau eyebrow kecil.

Hierarchy rekomendasi:
- Display: 40–56px desktop, 32–40px mobile.
- H1: 32–40px.
- H2: 24–30px.
- H3: 18–22px.
- Body: 14–16px.
- Caption: 12–13px.

Pastikan fallback font sistem tersedia.

## 5. UI style
- Dark-first.
- Layout bersih dan lapang.
- Border halus, bukan glow berlebihan.
- Radius konsisten (8–14px).
- Shadow sangat halus dan fungsional.
- Gunakan Lucide icons, stroke konsisten.
- Jangan gunakan emoji sebagai ikon.
- Gunakan tabel untuk data operasional.
- Angka uang dan ID gunakan tabular numerals.
- Hindari kartu statistik yang tidak punya fungsi.
- Prioritaskan keterbacaan, bukan dekorasi.

## 6. Buttons
- Primary: solid `#6C3BFF`, white text.
- Secondary: dark surface + border.
- Destructive: semantic red, bukan ungu.
- Disabled: kontras cukup tetapi jelas nonaktif.
- Focus ring terlihat dan accessible.

## 7. Brand elements
Motif yang terlihat pada brand sheet:
- Abstract purple ribbon/wave.
- Sparkle empat sudut.
- Rounded dark panels.
Gunakan sebagai elemen dekoratif terbatas, jangan sampai mengganggu data dashboard.

## 8. Usage examples
Brand cocok untuk:
- Dashboard developer.
- Halaman harga lisensi.
- QRIS checkout.
- Telegram bot avatar.
- API docs.
- Status transaksi dan notifikasi.

## 9. Copywriting
Tagline resmi: **Payments. Closer.**

Gunakan bahasa Indonesia yang natural untuk UI. Hindari copy generik seperti "Revolusi masa depan pembayaran". Contoh:
- "Kelola pembayaran dari satu tempat."
- "Lisensi kamu aktif."
- "Pembayaran sedang diverifikasi."
- "Belum ada transaksi."
- "Hubungkan Telegram untuk cek mutasi lebih cepat."

## 10. Accessibility
- Kontras teks wajib diperiksa.
- Jangan hanya mengandalkan warna untuk status.
- Focus states harus jelas.
- Form memiliki label.
- Dialog dan overlay dapat diakses keyboard.
- Respect reduced motion.

## 11. Asset checklist
- [x] Brand sheet reference supplied by owner.
- [ ] Approved vector master logo (SVG/PDF).
- [ ] Horizontal transparent logo export.
- [ ] Vertical logo export.
- [ ] App icon export.
- [ ] Favicon set.
- [ ] Social preview assets.

Jangan membuat logo final dari screenshot tanpa approval aset master.
