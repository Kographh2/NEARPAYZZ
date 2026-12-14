import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  KeyRound,
  ShieldCheck,
  Webhook,
  Zap,
} from "lucide-react";
import { getCurrentUser } from "@/server/auth";
import { Logo } from "@/components/logo";
import { config } from "@/server/config";
import { formatIDR, PLATFORM_FEE_IDR } from "@/shared";

export const metadata = { title: "Dokumentasi API" };

const SECTIONS = [
  { id: "auth", label: "Autentikasi" },
  { id: "provider", label: "Provider QRIS" },
  { id: "transactions", label: "Membuat QRIS" },
  { id: "status", label: "Cek status" },
  { id: "errors", label: "Error & idempotency" },
  { id: "webhooks", label: "Webhook" },
  { id: "wallet", label: "Saldo & penarikan" },
  { id: "limits", label: "Rate limit & fee" },
];

export default async function DocsPage() {
  const user = await getCurrentUser();

  return (
    <div className="min-h-screen bg-[#0B0B0F]">
      <header className="border-b border-white/[0.07]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/">
            <Logo tagline />
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href={user ? "/dashboard" : "/login"}
              className="btn-secondary btn-sm"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              {user ? "Dashboard" : "Masuk"}
            </Link>
            {!user ? (
              <Link href="/register" className="btn-primary btn-sm">
                Daftar
              </Link>
            ) : null}
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[220px_1fr]">
        <aside className="hidden lg:block">
          <nav className="sticky top-8 space-y-1" aria-label="Daftar isi">
            <p className="eyebrow px-3">Dokumentasi</p>
            {SECTIONS.map((section) => (
              <a key={section.id} href={`#${section.id}`} className="nav-link text-xs">
                {section.label}
              </a>
            ))}
          </nav>
        </aside>

        <main className="min-w-0 space-y-10">
          <div>
            <p className="eyebrow">Developer API</p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              NearPay API
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-400">
              API QRIS untuk membuat tagihan, memantau pembayaran, menerima webhook,
              dan menarik saldo. Semua nilai uang adalah integer IDR. Status pembayaran
              ditentukan server, bukan client.
            </p>
            <div className="mt-4 flex flex-wrap gap-2 text-[11px] text-zinc-500">
              <span className="badge border-white/10 bg-white/5">Base URL {config.apiUrl}</span>
              <span className="badge border-white/10 bg-white/5">JSON</span>
              <span className="badge border-[#6C3BFF]/30 bg-[#6C3BFF]/10 text-[#D8B4FE]">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                QRIS via BinderPay
              </span>
              <span className="badge border-emerald-500/20 bg-emerald-500/10 text-emerald-200">
                {config.binderpay.mode === "simulator"
                ? "Mode simulator (dev)"
                : config.binderpay.readyForLive
                  ? "BinderPay live siap"
                  : `BinderPay ${config.binderpay.mode} belum siap`}
              </span>
            </div>
          </div>

          <section id="auth" className="scroll-mt-8 space-y-3">
            <SectionTitle icon={KeyRound} title="Autentikasi" />
            <p className="text-sm leading-relaxed text-zinc-400">
              Gunakan API key dari menu Project & API. Key test diawali{" "}
              <code>np_test_</code>, key live diawali <code>np_live_</code>. Jangan
              pernah memakai API key di browser, aplikasi mobile yang bisa dibongkar,
              atau repository publik.
            </p>
            <pre className="code-block">{`Authorization: Bearer np_live_xxxxxxxxxxxxxxxxxxxx
Content-Type: application/json`}</pre>
            <p className="text-sm leading-relaxed text-zinc-400">
              Lisensi aktif wajib dimiliki untuk membuat QRIS baru. Akses baca transaksi
              lama dapat dibatasi setelah lisensi kedaluwarsa.
            </p>
          </section>

          <section id="provider" className="scroll-mt-8 space-y-3">
            <SectionTitle icon={ShieldCheck} title="Provider QRIS" />
            <p className="text-sm leading-relaxed text-zinc-400">
              NearPay memakai <strong className="text-white">BinderPay</strong> sebagai
              penyedia QRIS. Permintaan generate, query, dan cancel dikirim dari server
              NearPay ke BinderPay; API key dan kredensial provider tidak pernah
              dikirim ke browser.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                {
                  title: "QRIS dinamis",
                  text: "Nominal dan masa berlaku dibuat server-side sesuai transaksi.",
                },
                {
                  title: "Callback tervalidasi",
                  text: "Signature callback BinderPay diverifikasi dengan raw body dan timestamp.",
                },
                {
                  title: "Status server-side",
                  text: "Status lunas hanya berasal dari callback atau query provider.",
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="rounded-md border border-white/[0.07] bg-white/[0.02] p-3"
                >
                  <p className="text-sm font-semibold text-white">{item.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-500">
                    {item.text}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section id="transactions" className="scroll-mt-8 space-y-3">
            <SectionTitle icon={Zap} title="Membuat QRIS" />
            <p className="text-sm leading-relaxed text-zinc-400">
              <code>POST /v1/qris/create</code>. Wajib menyertakan{" "}
              <code>Idempotency-Key</code>. External ID harus unik per project; request
              dengan external ID yang sama mengembalikan transaksi yang sudah ada.
              QRIS dibuat melalui BinderPay dan statusnya diverifikasi server-side.
            </p>
            <pre className="code-block">{`curl -X POST ${config.apiUrl}/v1/qris/create \\
  -H "Authorization: Bearer $NEARPAY_API_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: order-001" \\
  -d '{
    "externalId": "order-001",
    "amount": 50000,
    "description": "Kopi Senja #001"
  }'`}</pre>
            <pre className="code-block">{`{
  "data": {
    "id": "trx_...",
    "externalId": "order-001",
    "amountIdr": 50000,
    "description": "Kopi Senja #001",
    "status": "pending",
    "qrUrl": "https://...",
    "expiresAt": "2026-12-08T10:30:00.000Z",
    "paidAt": null,
    "createdAt": "2026-12-08T10:00:00.000Z"
  }
}`}</pre>
            <p className="text-xs leading-relaxed text-zinc-500">
              Nominal minimal Rp1 dan maksimal {formatIDR(100_000_000)} per transaksi.
              QRIS berlaku 30 menit. Biaya platform {formatIDR(PLATFORM_FEE_IDR)} dicatat
              sebagai debit wallet saat pembayaran berhasil dan tidak ditambahkan ke
              nominal QRIS.
            </p>
          </section>

          <section id="status" className="scroll-mt-8 space-y-3">
            <SectionTitle icon={ShieldCheck} title="Cek status" />
            <p className="text-sm leading-relaxed text-zinc-400">
              <code>GET /v1/qris/:id</code> atau <code>GET /v1/transactions/:id</code>.
              Status: <code>pending</code>, <code>paid</code>, <code>expired</code>,{" "}
              <code>cancelled</code>, <code>failed</code>, <code>review</code>.
            </p>
            <pre className="code-block">{`curl ${config.apiUrl}/v1/qris/trx_xxx \\
  -H "Authorization: Bearer $NEARPAY_API_KEY"`}</pre>
            <p className="text-sm leading-relaxed text-zinc-400">
              Batalkan transaksi pending: <code>POST /v1/qris/:id/cancel</code>. Daftar
              transaksi: <code>GET /v1/transactions?status=paid&page=1</code>.
            </p>
          </section>

          <section id="errors" className="scroll-mt-8 space-y-3">
            <SectionTitle icon={BookOpen} title="Error & idempotency" />
            <pre className="code-block">{`{
  "error": {
    "code": "LICENSE_REQUIRED",
    "message": "Lisensi aktif diperlukan untuk operasi ini.",
    "request_id": "req_..."
  }
}`}</pre>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Kode</th>
                    <th>HTTP</th>
                    <th>Arti</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ["UNAUTHORIZED", "401", "API key tidak valid atau dicabut."],
                    ["LICENSE_REQUIRED", "403", "Lisensi tidak aktif."],
                    ["PROJECT_INACTIVE", "403", "Project ditangguhkan/dihentikan."],
                    ["INVALID_REQUEST", "400", "Body atau parameter tidak valid."],
                    ["VALIDATION_ERROR", "400", "Field wajib tidak valid atau kosong."],
                    ["INVALID_AMOUNT", "400", "Nominal bukan integer 1..100.000.000."],
                    ["IDEMPOTENCY_CONFLICT", "409", "Key dipakai dengan payload berbeda."],
                    ["INVALID_STATE", "409", "Aksi tidak valid untuk status transaksi."],
                    ["RATE_LIMITED", "429", "Terlalu banyak request."],
                    ["PROVIDER_ERROR", "502", "BinderPay sebagai provider QRIS gagal diproses."],
                  ].map(([code, http, meaning]) => (
                    <tr key={code}>
                      <td className="font-mono text-xs">{code}</td>
                      <td className="tabular-nums">{http}</td>
                      <td className="text-zinc-400">{meaning}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-sm leading-relaxed text-zinc-400">
              Idempotency key yang sama dengan payload sama mengembalikan respons awal.
              Key sama dengan payload berbeda menghasilkan HTTP 409. Key disimpan 7 hari.
            </p>
          </section>

          <section id="webhooks" className="scroll-mt-8 space-y-3">
            <SectionTitle icon={Webhook} title="Webhook" />
            <p className="text-sm leading-relaxed text-zinc-400">
              Event: <code>transaction.paid</code>, <code>transaction.expired</code>,{" "}
              <code>transaction.cancelled</code>. Setiap request berisi header:
            </p>
            <pre className="code-block">{`X-NearPay-Event: transaction.paid
X-NearPay-Event-Id: evt_...
X-NearPay-Signature: t=<unix_iso>,v1=<hex_hmac_sha256>`}</pre>
            <p className="text-sm leading-relaxed text-zinc-400">
              Verifikasi signature memakai raw body:{" "}
              <code>HMAC_SHA256(secret, timestamp + &quot;.&quot; + rawBody)</code>.
              Bandingkan secara constant-time, tolak timestamp kedaluwarsa, dan balas 2xx
              cepat. Pengiriman diulang dengan backoff hingga 5 percobaan.
            </p>
            <pre className="code-block">{`const expected = crypto
  .createHmac("sha256", process.env.NEARPAY_WEBHOOK_SECRET)
  .update(\`\${timestamp}.\${rawBody}\`)
  .digest("hex");
if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(received))) {
  return res.status(401).end();
}
res.status(200).end();`}</pre>
          </section>

          <section id="wallet" className="scroll-mt-8 space-y-3">
            <SectionTitle icon={BookOpen} title="Saldo & penarikan" />
            <p className="text-sm leading-relaxed text-zinc-400">
              <code>GET /v1/balance</code> mengembalikan saldo hasil ledger.{" "}
              <code>GET /v1/balance/history</code> menampilkan mutasi.{" "}
              <code>POST /v1/withdrawals</code> membuat reservasi saldo; minimum{" "}
              {formatIDR(50_000)}. Penarikan direview manual oleh admin.
            </p>
            <pre className="code-block">{`curl -X POST ${config.apiUrl}/v1/withdrawals \\
  -H "Authorization: Bearer $NEARPAY_API_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: wd-001" \\
  -d '{
    "amount": 50000,
    "destination": {
      "bankName": "BCA",
      "accountNumber": "1234567890",
      "accountName": "Nama Pemilik"
    }
  }'`}</pre>
          </section>

          <section id="limits" className="scroll-mt-8 space-y-3">
            <SectionTitle icon={ShieldCheck} title="Rate limit & fee" />
            <ul className="space-y-2 text-sm leading-relaxed text-zinc-400">
              <li>120 request/menit per API key; 300 request/menit per IP.</li>
              <li>Fee platform {formatIDR(PLATFORM_FEE_IDR)} per transaksi berhasil.</li>
              <li>Maksimum nominal transaksi {formatIDR(100_000_000)}.</li>
              <li>QRIS kedaluwarsa setelah 30 menit.</li>
              <li>Webhook maksimum 5 percobaan dengan exponential backoff.</li>
            </ul>
          </section>

          <footer className="border-t border-white/[0.07] pt-6 text-xs text-zinc-600">
            <p>
              QRIS diproses oleh BinderPay. Butuh bantuan?{" "}
              <Link href={user ? "/support" : "/login"} className="link">
                Hubungi dukungan NearPay
              </Link>
              . Jangan kirim API key atau kode TOTP melalui chat.
            </p>
          </footer>
        </main>
      </div>
    </div>
  );
}

function SectionTitle({
  icon: Icon,
  title,
}: {
  icon: typeof Zap;
  title: string;
}) {
  return (
    <h2 className="flex items-center gap-2 text-lg font-bold text-white">
      <Icon className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
      {title}
    </h2>
  );
}
