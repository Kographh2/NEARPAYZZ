import Link from "next/link";
import {
  ArrowLeftRight,
  ArrowRight,
  Boxes,
  CircleDollarSign,
  Plus,
} from "lucide-react";
import { requireUser } from "@/server/auth";
import { getLicenseState } from "@/server/services/licenses";
import { getUserProject } from "@/server/services/projects";
import {
  getUserTransactionStats,
  listProjectTransactions,
} from "@/server/services/transactions";
import { LicenseGate } from "@/components/license-gate";
import { PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/action-form";
import { BinderPayBadge } from "@/components/payment-provider";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState } from "@/components/empty-state";
import { createTransactionAction } from "./actions";
import {
  TRANSACTION_STATUSES,
  TRANSACTION_STATUS_LABEL,
  formatDateTime,
  formatIDR,
  type TransactionStatus,
} from "@/shared";

export const metadata = { title: "Transaksi" };

const FILTERS = ["all", ...TRANSACTION_STATUSES] as const;

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; error?: string }>;
}) {
  const user = await requireUser();
  const query = await searchParams;
  const license = await getLicenseState(user.id);
  const project = await getUserProject(user.id);

  const status: TransactionStatus | "all" =
    query.status && (TRANSACTION_STATUSES as readonly string[]).includes(query.status)
      ? (query.status as TransactionStatus)
      : "all";
  const page = Math.max(Number(query.page) || 1, 1);

  const data =
    project && !license.locked
      ? await listProjectTransactions(project.id, { status, page, limit: 20 })
      : { rows: [], total: 0 };
  const stats = await getUserTransactionStats(user.id);
  const totalPages = Math.max(Math.ceil(data.total / 20), 1);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Developer"
        title="Transaksi QRIS"
        description="Buat QRIS uji coba dan pantau status pembayaran dari dashboard."
        action={
          <Link href="/docs#transactions" className="btn-secondary">
            Panduan API
          </Link>
        }
      />

      {query.error ? (
        <div className="rounded-md border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {query.error}
        </div>
      ) : null}

      {license.locked ? (
        <LicenseGate license={license} />
      ) : !project ? (
        <EmptyState
          icon={Boxes}
          title="Buat project terlebih dahulu"
          description="Setiap transaksi terhubung ke satu project. Buat project dan API key sebelum membuat QRIS."
          action={
            <Link href="/dashboard/project" className="btn-primary">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Buat project
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <SummaryCard label="Transaksi hari ini" value={String(stats.today)} />
            <SummaryCard label="Berhasil bulan ini" value={String(stats.paidMonth)} />
            <SummaryCard
              label="Volume bulan ini"
              value={formatIDR(stats.volumeMonth)}
            />
          </div>

          <section className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CircleDollarSign className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-white">Buat QRIS uji</h2>
              </div>
              <BinderPayBadge />
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              Ini membuat transaksi QRIS pada project {project.name} melalui BinderPay.
              Biaya platform Rp100 dicatat otomatis saat pembayaran berhasil.
            </p>
            <ActionForm
              action={createTransactionAction}
              submitLabel="Buat QRIS"
              pendingLabel="Membuat QRIS..."
              buttonClassName="btn-primary"
              icon={<Plus className="h-4 w-4" aria-hidden="true" />}
              className="mt-4"
            >
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="amount" className="label">
                    Nominal (IDR)
                  </label>
                  <input
                    id="amount"
                    name="amount"
                    type="number"
                    min={1}
                    max={100_000_000}
                    step={1}
                    required
                    placeholder="50000"
                    className="input tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="externalId" className="label">
                    External ID (opsional)
                  </label>
                  <input
                    id="externalId"
                    name="externalId"
                    type="text"
                    maxLength={64}
                    placeholder="Otomatis"
                    className="input font-mono text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="description" className="label">
                    Deskripsi (opsional)
                  </label>
                  <input
                    id="description"
                    name="description"
                    type="text"
                    maxLength={200}
                    placeholder="Uji pembayaran"
                    className="input"
                  />
                </div>
              </div>
            </ActionForm>
          </section>

          <section className="card">
            <div className="flex flex-col gap-3 border-b border-white/[0.07] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <h2 className="text-sm font-semibold text-white">Riwayat transaksi</h2>
              <div className="flex flex-wrap gap-1.5">
                {FILTERS.map((filter) => (
                  <Link
                    key={filter}
                    href={`/dashboard/transactions?status=${filter}`}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      status === filter
                        ? "bg-white/[0.08] text-white"
                        : "text-zinc-500 hover:bg-white/5 hover:text-zinc-300"
                    }`}
                  >
                    {filter === "all" ? "Semua" : TRANSACTION_STATUS_LABEL[filter]}
                  </Link>
                ))}
              </div>
            </div>

            {data.rows.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={ArrowLeftRight}
                  title={status === "all" ? "Belum ada transaksi" : "Tidak ada transaksi"}
                  description={
                    status === "all"
                      ? "Buat QRIS uji di atas untuk melihat alur pembayaran end-to-end."
                      : "Tidak ada transaksi dengan status ini."
                  }
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>External ID</th>
                      <th>Nominal</th>
                      <th>Status</th>
                      <th>Dibuat</th>
                      <th aria-label="Aksi" />
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((txn) => (
                      <tr key={txn.id}>
                        <td>
                          <Link
                            href={`/dashboard/transactions/${txn.id}`}
                            className="font-mono text-xs text-zinc-200 underline-offset-4 hover:text-white hover:underline"
                          >
                            {txn.external_id}
                          </Link>
                          {txn.description ? (
                            <p className="mt-0.5 max-w-[220px] truncate text-[11px] text-zinc-600">
                              {txn.description}
                            </p>
                          ) : null}
                        </td>
                        <td className="whitespace-nowrap tabular-nums">
                          {formatIDR(txn.amount_idr)}
                        </td>
                        <td>
                          <StatusBadge status={txn.status} />
                        </td>
                        <td className="whitespace-nowrap text-xs text-zinc-500">
                          {formatDateTime(txn.created_at)}
                        </td>
                        <td className="text-right">
                          <Link
                            href={`/dashboard/transactions/${txn.id}`}
                            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-400 hover:text-white"
                          >
                            Detail
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {totalPages > 1 ? (
              <div className="flex items-center justify-between border-t border-white/[0.07] px-4 py-3 sm:px-5">
                <p className="text-xs text-zinc-500">
                  Halaman {page} dari {totalPages}
                </p>
                <div className="flex gap-2">
                  <PageLink
                    disabled={page <= 1}
                    href={`/dashboard/transactions?status=${status}&page=${page - 1}`}
                  >
                    Sebelumnya
                  </PageLink>
                  <PageLink
                    disabled={page >= totalPages}
                    href={`/dashboard/transactions?status=${status}&page=${page + 1}`}
                  >
                    Berikutnya
                  </PageLink>
                </div>
              </div>
            ) : null}
          </section>
        </>
      )}
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-4">
      <p className="text-xs uppercase tracking-wider text-zinc-500">{label}</p>
      <p className="mt-1.5 text-xl font-bold tabular-nums text-white">{value}</p>
    </div>
  );
}

function PageLink({
  href,
  disabled,
  children,
}: {
  href: string;
  disabled: boolean;
  children: React.ReactNode;
}) {
  if (disabled) {
    return (
      <span className="btn-secondary btn-sm cursor-not-allowed opacity-40">{children}</span>
    );
  }
  return (
    <Link href={href} className="btn-secondary btn-sm">
      {children}
    </Link>
  );
}
