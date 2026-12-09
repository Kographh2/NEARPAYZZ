import { ArrowDownToLine, Landmark } from "lucide-react";
import { requireAdminAssured } from "@/server/auth";
import {
  listAllWithdrawals,
  withdrawalStatusLabel,
} from "@/server/services/wallet";
import { PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/action-form";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState } from "@/components/empty-state";
import { formatDateTime, formatIDR } from "@/shared";
import { withdrawalDecisionAction } from "../actions";

export const metadata = { title: "Penarikan" };

export default async function AdminWithdrawalsPage() {
  await requireAdminAssured();
  const withdrawals = await listAllWithdrawals(100);
  const pending = withdrawals.filter((item) => item.status === "pending");
  const history = withdrawals.filter((item) => item.status !== "pending");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Super Admin"
        title="Penarikan saldo"
        description="Proses transfer manual ke rekening developer, lalu tandai selesai. Penolakan mengembalikan saldo lewat ledger."
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="card p-5">
          <p className="text-xs uppercase tracking-wider text-zinc-500">
            Menunggu review
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-white">
            {pending.length}
          </p>
        </div>
        <div className="card p-5">
          <p className="text-xs uppercase tracking-wider text-zinc-500">
            Total nilai pending
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-white">
            {formatIDR(pending.reduce((total, item) => total + item.amount_idr, 0))}
          </p>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-white">Menunggu review</h2>
        {pending.length === 0 ? (
          <EmptyState
            icon={ArrowDownToLine}
            title="Tidak ada penarikan pending"
            description="Permintaan baru dari developer akan muncul di sini."
          />
        ) : (
          pending.map((item) => (
            <div key={item.id} className="card p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-lg font-bold tabular-nums text-white">
                    {formatIDR(item.amount_idr)}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    {item.user_email} · {formatDateTime(item.created_at)}
                  </p>
                </div>
                <StatusBadge status={item.status} label={withdrawalStatusLabel(item.status)} />
              </div>

              <div className="mt-4 grid gap-3 rounded-md border border-white/10 bg-[#0B0B0F] p-3 text-xs sm:grid-cols-3">
                <p>
                  <span className="text-zinc-500">Bank: </span>
                  <span className="text-zinc-200">{item.destination?.bankName ?? "-"}</span>
                </p>
                <p>
                  <span className="text-zinc-500">No. rekening: </span>
                  <span className="font-mono text-zinc-200">
                    {item.destination?.accountNumber ?? "-"}
                  </span>
                </p>
                <p>
                  <span className="text-zinc-500">Nama: </span>
                  <span className="text-zinc-200">{item.destination?.accountName ?? "-"}</span>
                </p>
              </div>

              <div className="mt-4 border-t border-white/[0.07] pt-4">
                <ActionForm
                  action={withdrawalDecisionAction}
                  submitLabel="Proses keputusan"
                  pendingLabel="Memproses..."
                  buttonClassName="btn-primary"
                  hidden={{ withdrawalId: item.id }}
                >
                  <div className="grid gap-3 sm:grid-cols-[200px_1fr]">
                    <div>
                      <label
                        htmlFor={`decision-${item.id}`}
                        className="label"
                      >
                        Keputusan
                      </label>
                      <select
                        id={`decision-${item.id}`}
                        name="decision"
                        defaultValue="complete"
                        className="input"
                      >
                        <option value="complete">Tandai selesai (sudah transfer)</option>
                        <option value="reject">Tolak & kembalikan saldo</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor={`note-${item.id}`} className="label">
                        Catatan / referensi transfer
                      </label>
                      <input
                        id={`note-${item.id}`}
                        name="note"
                        type="text"
                        maxLength={200}
                        placeholder="Wajib untuk penolakan"
                        className="input"
                      />
                    </div>
                  </div>
                </ActionForm>
              </div>
            </div>
          ))
        )}
      </section>

      <section className="card">
        <div className="flex items-center gap-2 border-b border-white/[0.07] px-5 py-4">
          <Landmark className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white">Riwayat</h2>
        </div>
        {history.length === 0 ? (
          <p className="px-5 py-5 text-sm text-zinc-500">Belum ada riwayat penarikan.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Nominal</th>
                  <th>Status</th>
                  <th>Catatan</th>
                  <th>Dibuat</th>
                </tr>
              </thead>
              <tbody>
                {history.map((item) => (
                  <tr key={item.id}>
                    <td className="max-w-[220px] truncate text-xs text-zinc-400">
                      {item.user_email}
                    </td>
                    <td className="whitespace-nowrap tabular-nums">
                      {formatIDR(item.amount_idr)}
                    </td>
                    <td>
                      <StatusBadge
                        status={item.status}
                        label={withdrawalStatusLabel(item.status)}
                      />
                    </td>
                    <td className="max-w-[240px] truncate text-xs text-zinc-500">
                      {item.review_note ?? "-"}
                    </td>
                    <td className="whitespace-nowrap text-xs text-zinc-500">
                      {formatDateTime(item.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
