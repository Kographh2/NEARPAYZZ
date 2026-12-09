import Link from "next/link";
import {
  ArrowDownToLine,
  ArrowRight,
  Banknote,
  Wallet as WalletIcon,
} from "lucide-react";
import { requireUser } from "@/server/auth";
import { getLicenseState } from "@/server/services/licenses";
import {
  getWalletBalance,
  LEDGER_ENTRY_LABEL,
  listUserWithdrawals,
  listWalletLedger,
} from "@/server/services/wallet";
import { Alert } from "@/components/alert";
import { PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/action-form";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { createWithdrawalAction } from "./actions";
import {
  MIN_WITHDRAWAL_IDR,
  WITHDRAWAL_STATUS_LABEL,
  formatDateTime,
  formatIDR,
} from "@/shared";

export const metadata = { title: "Wallet" };

export default async function WalletPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const user = await requireUser();
  const query = await searchParams;
  const license = await getLicenseState(user.id);
  const page = Math.max(Number(query.page) || 1, 1);
  const balance = await getWalletBalance(user.id);
  const ledger = await listWalletLedger(user.id, { page, limit: 20 });
  const withdrawals = await listUserWithdrawals(user.id, 10);
  const pendingAmount = withdrawals
    .filter((item) => item.status === "pending")
    .reduce((total, item) => total + item.amount_idr, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Saldo developer"
        title="Wallet"
        description="Settlement transaksi masuk ke wallet. Biaya platform dan reservasi penarikan tercatat di ledger."
        action={
          <a href="#withdraw" className="btn-primary">
            <ArrowDownToLine className="h-4 w-4" aria-hidden="true" />
            Tarik saldo
          </a>
        }
      />

      {license.locked ? (
        <Alert variant="warning" title="Lisensi tidak aktif">
          Saldo dan penarikan tetap dapat dilihat, tetapi transaksi baru memerlukan
          lisensi aktif.{" "}
          <Link href="/price" className="link">
            Lihat paket
          </Link>
          .
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card p-5 sm:col-span-1">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-zinc-500">
            <WalletIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Saldo tersedia
          </div>
          <p className="mt-3 text-3xl font-extrabold tabular-nums text-white">
            {formatIDR(balance)}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Dihitung langsung dari ledger wallet.
          </p>
        </div>
        <div className="card p-5">
          <p className="text-xs uppercase tracking-wider text-zinc-500">
            Penarikan diproses
          </p>
          <p className="mt-3 text-2xl font-bold tabular-nums text-white">
            {formatIDR(pendingAmount)}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Saldo sudah direservasi sampai admin memproses.
          </p>
        </div>
        <div className="card p-5">
          <p className="text-xs uppercase tracking-wider text-zinc-500">
            Minimum penarikan
          </p>
          <p className="mt-3 text-2xl font-bold tabular-nums text-white">
            {formatIDR(MIN_WITHDRAWAL_IDR)}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Transfer bank diproses manual oleh admin.
          </p>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <section className="card">
          <div className="border-b border-white/[0.07] px-5 py-4">
            <h2 className="text-sm font-semibold text-white">Mutasi wallet</h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Ledger append-only adalah sumber kebenaran saldo.
            </p>
          </div>
          {ledger.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={Banknote}
                title="Belum ada mutasi"
                description="Settlement dan biaya platform akan muncul setelah transaksi QRIS berhasil dibayar."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Jenis</th>
                    <th>Nominal</th>
                    <th>Waktu</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.map((entry) => (
                    <tr key={entry.id}>
                      <td>
                        <p className="text-sm text-zinc-200">
                          {LEDGER_ENTRY_LABEL[entry.entry_type] ?? entry.entry_type}
                        </p>
                        <p className="text-[11px] text-zinc-600">
                          {entry.reference_type} · {entry.reference_id.slice(0, 8)}
                        </p>
                      </td>
                      <td
                        className={`whitespace-nowrap font-semibold tabular-nums ${
                          entry.amount_idr >= 0 ? "text-emerald-300" : "text-zinc-300"
                        }`}
                      >
                        {entry.amount_idr >= 0 ? "+" : "−"}
                        {formatIDR(Math.abs(entry.amount_idr))}
                      </td>
                      <td className="whitespace-nowrap text-xs text-zinc-500">
                        {formatDateTime(entry.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex items-center justify-between border-t border-white/[0.07] px-5 py-3">
            <p className="text-xs text-zinc-500">Halaman {page}</p>
            <div className="flex gap-2">
              {page <= 1 ? (
                <span className="btn-secondary btn-sm cursor-not-allowed opacity-40">
                  Sebelumnya
                </span>
              ) : (
                <Link href={`/dashboard/wallet?page=${page - 1}`} className="btn-secondary btn-sm">
                  Sebelumnya
                </Link>
              )}
              {ledger.length < 20 ? (
                <span className="btn-secondary btn-sm cursor-not-allowed opacity-40">
                  Berikutnya
                </span>
              ) : (
                <Link href={`/dashboard/wallet?page=${page + 1}`} className="btn-secondary btn-sm">
                  Berikutnya
                </Link>
              )}
            </div>
          </div>
        </section>

        <div className="space-y-6">
          <section className="card p-5" id="withdraw">
            <div className="flex items-center gap-2">
              <ArrowDownToLine className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-white">Tarik saldo</h2>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500">
              Permintaan akan mereservasi saldo. Jika ditolak admin, saldo dikembalikan
              otomatis lewat ledger.
            </p>
            <ActionForm
              action={createWithdrawalAction}
              submitLabel="Ajukan penarikan"
              pendingLabel="Mengajukan..."
              buttonClassName="btn-primary w-full"
              className="mt-4"
            >
              <div className="space-y-3">
                <div>
                  <label htmlFor="amount" className="label">
                    Nominal (IDR)
                  </label>
                  <input
                    id="amount"
                    name="amount"
                    type="number"
                    min={MIN_WITHDRAWAL_IDR}
                    step={1}
                    required
                    placeholder={String(MIN_WITHDRAWAL_IDR)}
                    className="input tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="bankName" className="label">
                    Bank / e-wallet
                  </label>
                  <input
                    id="bankName"
                    name="bankName"
                    type="text"
                    required
                    maxLength={60}
                    placeholder="Contoh: BCA"
                    className="input"
                  />
                </div>
                <div>
                  <label htmlFor="accountNumber" className="label">
                    Nomor rekening
                  </label>
                  <input
                    id="accountNumber"
                    name="accountNumber"
                    type="text"
                    required
                    minLength={4}
                    maxLength={40}
                    placeholder="1234567890"
                    className="input font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="accountName" className="label">
                    Nama pemilik rekening
                  </label>
                  <input
                    id="accountName"
                    name="accountName"
                    type="text"
                    required
                    maxLength={80}
                    placeholder="Nama sesuai rekening"
                    className="input"
                  />
                </div>
              </div>
            </ActionForm>
            <p className="mt-3 text-[11px] leading-relaxed text-zinc-600">
              Pastikan data rekening benar. NearPay tidak bertanggung jawab atas transfer
              ke rekening yang salah akibat data yang keliru.
            </p>
          </section>

          <section className="card">
            <div className="border-b border-white/[0.07] px-5 py-4">
              <h2 className="text-sm font-semibold text-white">Riwayat penarikan</h2>
            </div>
            {withdrawals.length === 0 ? (
              <p className="px-5 py-5 text-sm text-zinc-500">
                Belum ada permintaan penarikan.
              </p>
            ) : (
              <ul className="divide-y divide-white/[0.06]">
                {withdrawals.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-3 px-5 py-3.5">
                    <div className="min-w-0">
                      <p className="text-sm font-medium tabular-nums text-white">
                        {formatIDR(item.amount_idr)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-600">
                        {formatDateTime(item.created_at)}
                        {item.review_note ? ` · ${item.review_note}` : ""}
                      </p>
                    </div>
                    <StatusBadge
                      status={item.status}
                      label={WITHDRAWAL_STATUS_LABEL[item.status]}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <p className="flex items-center gap-2 text-xs text-zinc-600">
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        Butuh bantuan?{" "}
        <Link href="/support" className="text-zinc-400 underline-offset-4 hover:text-white hover:underline">
          Hubungi dukungan NearPay
        </Link>
        .
      </p>
    </div>
  );
}
