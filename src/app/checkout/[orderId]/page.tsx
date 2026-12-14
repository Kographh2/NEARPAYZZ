import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  QrCode,
  RefreshCw,
  ScanLine,
  ShieldCheck,
} from "lucide-react";
import { requireUser } from "@/server/auth";
import {
  getLicenseOrderForUser,
  getLicenseState,
} from "@/server/services/licenses";
import { isSimulatorMode } from "@/server/providers/binderpay";
import { config } from "@/server/config";
import { resolveQrImageSrc } from "@/server/qris-display";
import { Alert } from "@/components/alert";
import { BinderPayBadge } from "@/components/payment-provider";
import { CopyButton } from "@/components/copy-button";
import { Countdown } from "@/components/countdown";
import { StatusBadge } from "@/components/status-badge";
import { SubmitButton } from "@/components/submit-button";
import {
  cancelOrderAction,
  checkPaymentAction,
  simulatePaymentAction,
} from "./actions";
import {
  LICENSE_ORDER_STATUS_LABEL,
  formatDate,
  formatDateTime,
  formatIDR,
} from "@/shared";

export const metadata = { title: "Pembayaran lisensi" };

export default async function CheckoutPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<{ checked?: string; error?: string; simulated?: string }>;
}) {
  const user = await requireUser();
  const { orderId } = await params;
  const query = await searchParams;
  const order = await getLicenseOrderForUser(orderId, user.id);
  if (!order) notFound();

  const license = await getLicenseState(user.id);
  const isPastExpiry =
    order.status === "pending" &&
    order.expires_at !== null &&
    order.expires_at <= new Date().toISOString();
  const effectiveStatus = isPastExpiry ? "expired" : order.status;
  const qrSrc = await resolveQrImageSrc({
    qrUrl: order.qr_url,
    qrContent: order.qr_content,
    status: effectiveStatus,
  });
  const canSimulate =
    config.isDev && isSimulatorMode() && effectiveStatus === "pending";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link
          href={effectiveStatus === "paid" ? "/dashboard" : "/price"}
          className="inline-flex items-center gap-2 text-sm text-zinc-400 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {effectiveStatus === "paid" ? "Kembali ke dashboard" : "Kembali ke harga"}
        </Link>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <BinderPayBadge />
          <StatusBadge
            status={effectiveStatus}
            label={LICENSE_ORDER_STATUS_LABEL[effectiveStatus]}
          />
        </div>
      </div>

      {query.error ? <Alert variant="danger">{query.error}</Alert> : null}
      {query.checked === "pending" ? (
        <Alert variant="info" title="Pembayaran belum terkonfirmasi">
          Sistem belum menerima konfirmasi pembayaran. Jika kamu sudah membayar,
          tunggu beberapa saat lalu tekan Cek Pembayaran lagi.
        </Alert>
      ) : null}
      {query.checked === "review" ? (
        <Alert variant="warning" title="Pembayaran perlu ditinjau">
          Nominal atau status pembayaran tidak cocok. Admin NearPay akan meninjau
          order ini. Jangan membuat pembayaran ulang sebelum menghubungi dukungan.
        </Alert>
      ) : null}
      {query.checked === "expired" ? (
        <Alert variant="warning" title="Order kedaluwarsa">
          QRIS ini sudah tidak berlaku. Buat order baru dari halaman harga lisensi.
        </Alert>
      ) : null}
      {query.checked === "cancelled" ? (
        <Alert variant="info" title="Order dibatalkan">
          Order ini telah dibatalkan dan tidak dapat mengaktifkan lisensi.
        </Alert>
      ) : null}

      {effectiveStatus === "paid" ? (
        <section className="card overflow-hidden">
          <div className="hero-glow border-b border-white/[0.07] px-6 py-10 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-emerald-400/30 bg-emerald-500/15 text-emerald-300">
              <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
            </span>
            <h1 className="mt-4 text-2xl font-bold tracking-tight text-white">
              Pembayaran berhasil diverifikasi
            </h1>
            <p className="mt-2 text-sm text-zinc-400">
              Lisensi NearPay kamu sudah aktif
              {license.isLifetime || !license.expiresAt
                ? " selamanya."
                : ` sampai ${formatDate(license.expiresAt)}.`}
            </p>
            <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-emerald-200/80">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Pembayaran diverifikasi server-side melalui BinderPay.
            </p>
            {query.simulated ? (
              <p className="mt-2 text-xs text-amber-200/80">
                Aktivasi ini berasal dari simulasi provider development, bukan
                pembayaran nyata.
              </p>
            ) : null}
          </div>
          <div className="grid gap-4 px-6 py-6 sm:grid-cols-2">
            <DetailRow label="Paket" value={order.plan_snapshot.name} />
            <DetailRow label="Nominal" value={formatIDR(order.amount_idr)} />
            <DetailRow label="Provider QRIS" value="BinderPay" />
            <DetailRow label="Kode order" value={order.order_code} mono />
            <DetailRow label="Dibayar" value={formatDateTime(order.paid_at)} />
          </div>
          <div className="flex flex-col gap-3 border-t border-white/[0.07] px-6 py-5 sm:flex-row">
            <Link href="/dashboard" className="btn-primary">
              Buka dashboard
            </Link>
            <Link href="/dashboard/project" className="btn-secondary">
              Siapkan project & API key
            </Link>
          </div>
        </section>
      ) : effectiveStatus === "pending" ? (
        <div className="grid gap-6 lg:grid-cols-[1.05fr_1fr]">
          <section className="card p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <ScanLine className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
              Scan QRIS untuk membayar
            </div>
            <div className="mt-5 flex justify-center">
              {qrSrc ? (
                <img
                  src={qrSrc}
                  alt={`QRIS pembayaran ${order.order_code}`}
                  width={288}
                  height={288}
                  className="h-72 w-72 rounded-md border border-white/10 bg-white object-contain p-2"
                />
              ) : (
                <div className="flex h-72 w-72 flex-col items-center justify-center rounded-md border border-dashed border-white/15 bg-white/[0.02] px-6 text-center">
                  <QrCode className="h-8 w-8 text-zinc-500" aria-hidden="true" />
                  <p className="mt-3 text-sm font-medium text-zinc-300">
                    QRIS belum dapat ditampilkan
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    Muat ulang halaman untuk mengambil QR terbaru. Jika masih kosong,
                    gunakan Cek Pembayaran atau hubungi dukungan.
                  </p>
                  <Link
                    href={`/checkout/${order.id}`}
                    className="btn-secondary btn-sm mt-4"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Muat ulang
                  </Link>
                </div>
              )}
            </div>
            <p className="mt-4 text-center text-xs leading-relaxed text-zinc-500">
              QRIS dibuat oleh BinderPay. Bayar tepat sesuai nominal; NearPay tidak
              menambahkan biaya platform ke nominal QRIS ini.
            </p>
            {isSimulatorMode() && config.isDev ? (
              <p className="mt-3 rounded-md border border-amber-500/20 bg-amber-500/[0.06] px-3 py-2 text-center text-[11px] text-amber-200/80">
                Mode simulator aktif — QR ini bukan QRIS produksi.
              </p>
            ) : null}
          </section>

          <section className="card p-6">
            <h2 className="text-sm font-semibold text-white">Detail pembayaran</h2>
            <div className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-zinc-500">Paket</span>
                <span className="font-medium text-white">{order.plan_snapshot.name}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-zinc-500">Nominal</span>
                <span className="text-lg font-bold tabular-nums text-white">
                  {formatIDR(order.amount_idr)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-zinc-500">Provider QRIS</span>
                <span className="inline-flex items-center gap-1.5 font-medium text-white">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#A855F7]" aria-hidden="true" />
                  BinderPay
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-zinc-500">Kode order</span>
                <span className="flex items-center gap-2">
                  <span className="font-mono text-xs text-zinc-300">
                    {order.order_code}
                  </span>
                  <CopyButton value={order.order_code} label="" />
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-zinc-500">Batas bayar</span>
                <Countdown expiresAt={order.expires_at} className="text-zinc-300" />
              </div>
            </div>

            <div className="mt-5 space-y-2">
              <form action={checkPaymentAction}>
                <input type="hidden" name="orderId" value={order.id} />
                <SubmitButton className="btn-primary w-full" pendingText="Mengecek ke provider...">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Cek Pembayaran
                </SubmitButton>
              </form>

              {canSimulate ? (
                <form action={simulatePaymentAction}>
                  <input type="hidden" name="orderId" value={order.id} />
                  <SubmitButton
                    className="btn-secondary w-full"
                    pendingText="Memproses simulasi..."
                  >
                    Simulasikan pembayaran (sandbox)
                  </SubmitButton>
                </form>
              ) : null}

              <form action={cancelOrderAction}>
                <input type="hidden" name="orderId" value={order.id} />
                <SubmitButton
                  className="btn-ghost w-full text-zinc-500"
                  pendingText="Membatalkan..."
                >
                  Batalkan order
                </SubmitButton>
              </form>
            </div>

            <p className="mt-4 text-[11px] leading-relaxed text-zinc-600">
              Cek Pembayaran menanyakan status ke server NearPay, lalu server memeriksa
              BinderPay. Status lunas tidak pernah ditentukan oleh klik di browser.
            </p>
          </section>

          <section className="card p-6 lg:col-span-2">
            <h2 className="text-sm font-semibold text-white">Setelah membayar</h2>
            <ol className="mt-3 grid gap-3 text-sm text-zinc-400 sm:grid-cols-3">
              <li className="rounded-md border border-white/[0.07] bg-white/[0.02] p-3">
                <span className="text-xs font-semibold text-[#A855F7]">01</span>
                <p className="mt-1">
                  Bayar QRIS dari aplikasi bank atau e-wallet yang mendukung QRIS.
                </p>
              </li>
              <li className="rounded-md border border-white/[0.07] bg-white/[0.02] p-3">
                <span className="text-xs font-semibold text-[#A855F7]">02</span>
                <p className="mt-1">
                  Tekan Cek Pembayaran. Server memverifikasi melalui callback atau
                  query BinderPay.
                </p>
              </li>
              <li className="rounded-md border border-white/[0.07] bg-white/[0.02] p-3">
                <span className="text-xs font-semibold text-[#A855F7]">03</span>
                <p className="mt-1">
                  Lisensi aktif otomatis satu kali. Dashboard langsung terbuka.
                </p>
              </li>
            </ol>
          </section>
        </div>
      ) : (
        <section className="card p-6">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
            <div>
              <h1 className="text-lg font-bold text-white">
                {effectiveStatus === "review"
                  ? "Pembayaran perlu ditinjau"
                  : effectiveStatus === "cancelled"
                    ? "Order dibatalkan"
                    : effectiveStatus === "failed"
                      ? "Pembayaran gagal"
                      : "Order kedaluwarsa"}
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                {effectiveStatus === "review"
                  ? "Nominal, currency, atau referensi pembayaran tidak cocok. Admin akan meninjau order ini sebelum lisensi diaktifkan."
                  : "Order ini tidak dapat mengaktifkan lisensi. Buat order baru untuk melanjutkan pembelian."}
              </p>
              {order.failure_reason ? (
                <p className="mt-3 rounded-md border border-white/10 bg-white/[0.02] px-3 py-2 text-xs text-zinc-400">
                  Catatan sistem: {order.failure_reason}
                </p>
              ) : null}
            </div>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <DetailRow label="Paket" value={order.plan_snapshot.name} />
            <DetailRow label="Nominal" value={formatIDR(order.amount_idr)} />
            <DetailRow label="Kode order" value={order.order_code} mono />
            <DetailRow label="Status" value={LICENSE_ORDER_STATUS_LABEL[effectiveStatus]} />
          </div>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link href="/price" className="btn-primary">
              <BadgeCheck className="h-4 w-4" aria-hidden="true" />
              Buat order baru
            </Link>
            <Link href="/support" className="btn-secondary">
              Hubungi dukungan
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}

function DetailRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-white/[0.05] pb-2.5 last:border-0">
      <span className="text-sm text-zinc-500">{label}</span>
      <span
        className={`text-sm font-medium text-white ${mono ? "font-mono text-xs" : "tabular-nums"}`}
      >
        {value}
      </span>
    </div>
  );
}
