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
  XCircle,
} from "lucide-react";
import { requireUser } from "@/server/auth";
import { getLicenseState } from "@/server/services/licenses";
import { getUserProject } from "@/server/services/projects";
import { getTransactionForUser } from "@/server/services/transactions";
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
  cancelTransactionAction,
  checkTransactionAction,
  simulateTransactionAction,
} from "../actions";
import {
  TRANSACTION_STATUS_LABEL,
  formatDateTime,
  formatIDR,
} from "@/shared";

export const metadata = { title: "Detail transaksi" };

export default async function TransactionDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ transactionId: string }>;
  searchParams: Promise<{ checked?: string; error?: string; simulated?: string }>;
}) {
  const user = await requireUser();
  const { transactionId } = await params;
  const query = await searchParams;
  const txn = await getTransactionForUser(transactionId, user.id);
  if (!txn) notFound();
  const project = await getUserProject(user.id);
  const license = await getLicenseState(user.id);

  const isPastExpiry =
    txn.status === "pending" &&
    txn.expires_at !== null &&
    txn.expires_at <= new Date().toISOString();
  const effectiveStatus = isPastExpiry ? "expired" : txn.status;
  const qrSrc = await resolveQrImageSrc({
    qrUrl: txn.qr_url,
    qrContent: txn.qr_content,
    status: effectiveStatus,
  });
  const canSimulate =
    config.isDev && isSimulatorMode() && effectiveStatus === "pending";
  const canAct = effectiveStatus === "pending" && !license.locked;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link
          href="/dashboard/transactions"
          className="inline-flex items-center gap-2 text-sm text-zinc-400 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Semua transaksi
        </Link>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <BinderPayBadge />
          <StatusBadge
            status={effectiveStatus}
            label={TRANSACTION_STATUS_LABEL[effectiveStatus]}
          />
        </div>
      </div>

      {query.error ? <Alert variant="danger">{query.error}</Alert> : null}
      {query.checked === "1" && effectiveStatus === "pending" ? (
        <Alert variant="info" title="Belum ada pembayaran">
          Provider belum mengonfirmasi pembayaran. Jika kamu sudah membayar, tunggu
          beberapa saat lalu cek lagi.
        </Alert>
      ) : null}
      {query.simulated ? (
        <Alert variant="warning" title="Simulasi development">
          Pembayaran ini berasal dari simulator, bukan uang nyata. Gunakan hanya untuk
          pengujian.
        </Alert>
      ) : null}
      {license.locked ? (
        <Alert variant="warning" title="Lisensi tidak aktif">
          Kamu dapat melihat detail transaksi, tetapi pembuatan dan aksi transaksi
          baru memerlukan lisensi aktif.
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
        <section className="card p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <ScanLine className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
            QRIS transaksi
          </div>
          <div className="mt-5 flex justify-center">
            {qrSrc ? (
              <img
                src={qrSrc}
                alt={`QRIS ${txn.external_id}`}
                width={288}
                height={288}
                className="h-72 w-72 rounded-md border border-white/10 bg-white object-contain p-2"
              />
            ) : (
              <div className="flex h-72 w-72 flex-col items-center justify-center rounded-md border border-dashed border-white/15 bg-white/[0.02] px-6 text-center">
                <QrCode className="h-8 w-8 text-zinc-500" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium text-zinc-300">
                  {effectiveStatus === "pending"
                    ? "QRIS belum dapat ditampilkan"
                    : "QRIS sudah tidak aktif"}
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  {effectiveStatus === "pending"
                    ? "Muat ulang halaman atau hubungi dukungan. Jangan membuat QR manual dari data transaksi."
                    : "Transaksi ini tidak lagi menerima pembayaran."}
                </p>
                {effectiveStatus === "pending" ? (
                  <Link
                    href={`/dashboard/transactions/${txn.id}`}
                    className="btn-secondary btn-sm mt-4"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Muat ulang
                  </Link>
                ) : null}
              </div>
            )}
          </div>
          {effectiveStatus === "pending" ? (
            <p className="mt-4 text-center text-xs text-zinc-500">
              QRIS dibuat oleh BinderPay. Berlaku sampai{" "}
              <Countdown expiresAt={txn.expires_at} className="text-zinc-300" />
            </p>
          ) : effectiveStatus === "paid" ? (
            <div className="mt-4 flex items-center justify-center gap-2 text-sm text-emerald-300">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Dibayar {formatDateTime(txn.paid_at)} · diverifikasi BinderPay
            </div>
          ) : null}
          {isSimulatorMode() && config.isDev ? (
            <p className="mt-3 rounded-md border border-amber-500/20 bg-amber-500/[0.06] px-3 py-2 text-center text-[11px] text-amber-200/80">
              Mode simulator aktif — QR bukan QRIS produksi.
            </p>
          ) : null}
        </section>

        <section className="card flex flex-col p-6">
          <h1 className="text-sm font-semibold text-white">Ringkasan</h1>
          <div className="mt-4 space-y-3">
            <DetailRow label="Nominal" value={formatIDR(txn.amount_idr)} strong />
            <DetailRow label="External ID" value={txn.external_id} mono copy />
            <DetailRow label="Referensi" value={txn.provider_reference} mono copy />
            <DetailRow label="Provider QRIS" value="BinderPay" />
            <DetailRow label="Project" value={project?.name ?? "-"} />
            <DetailRow label="Dibuat" value={formatDateTime(txn.created_at)} />
            <DetailRow label="Kedaluwarsa" value={formatDateTime(txn.expires_at)} />
            {txn.description ? (
              <DetailRow label="Deskripsi" value={txn.description} />
            ) : null}
          </div>

          {effectiveStatus === "paid" ? (
            <div className="mt-5 rounded-md border border-emerald-500/20 bg-emerald-500/[0.06] px-4 py-3 text-xs leading-relaxed text-emerald-100/80">
              Dana settlement {formatIDR(txn.amount_idr)} masuk ke wallet, lalu biaya
              platform Rp100 dicatat sebagai debit. Kedua entri ledger bersifat
              idempotent.
            </div>
          ) : null}

          {license.locked ? (
            <div className="mt-5">
              <Link href="/price" className="btn-primary w-full">
                <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                Aktifkan lisensi
              </Link>
            </div>
          ) : canAct ? (
            <div className="mt-auto space-y-2 pt-6">
              <form action={checkTransactionAction}>
                <input type="hidden" name="transactionId" value={txn.id} />
                <SubmitButton className="btn-primary w-full" pendingText="Mengecek provider...">
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Cek Pembayaran
                </SubmitButton>
              </form>
              {canSimulate ? (
                <form action={simulateTransactionAction}>
                  <input type="hidden" name="transactionId" value={txn.id} />
                  <SubmitButton className="btn-secondary w-full" pendingText="Memproses...">
                    Simulasikan pembayaran (sandbox)
                  </SubmitButton>
                </form>
              ) : null}
              <form action={cancelTransactionAction}>
                <input type="hidden" name="transactionId" value={txn.id} />
                <SubmitButton
                  className="btn-ghost w-full text-zinc-500"
                  pendingText="Membatalkan..."
                >
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  Batalkan transaksi
                </SubmitButton>
              </form>
            </div>
          ) : (
            <div className="mt-auto pt-6">
              <Link href="/dashboard/transactions" className="btn-secondary w-full">
                Kembali ke daftar
              </Link>
            </div>
          )}
        </section>
      </div>

      <section className="card p-6">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#A855F7]" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold text-white">Status dari server</h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500">
              Status pembayaran hanya berubah setelah callback BinderPay tervalidasi
              atau query status server berhasil. Klik tombol di browser tidak pernah
              menjadi bukti pembayaran.
            </p>
          </div>
        </div>
        {effectiveStatus === "review" || txn.status === "review" ? (
          <div className="mt-4 flex items-start gap-3 rounded-md border border-amber-500/20 bg-amber-500/[0.06] px-4 py-3 text-xs text-amber-100/80">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            Transaksi ini ditandai untuk review admin. Jangan membuat pembayaran ulang
            untuk external ID yang sama.
          </div>
        ) : null}
      </section>
    </div>
  );
}

function DetailRow({
  label,
  value,
  mono = false,
  strong = false,
  copy = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
  strong?: boolean;
  copy?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-white/[0.05] pb-2.5 last:border-0">
      <span className="text-xs text-zinc-500">{label}</span>
      <span className="flex min-w-0 items-center gap-2">
        <span
          className={`truncate text-right ${
            strong ? "text-base font-bold tabular-nums text-white" : "text-sm text-zinc-200"
          } ${mono ? "font-mono text-xs" : ""}`}
        >
          {value}
        </span>
        {copy ? <CopyButton value={value} label="" /> : null}
      </span>
    </div>
  );
}
