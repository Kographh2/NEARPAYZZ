import { ReceiptText } from "lucide-react";
import { requireAdminAssured } from "@/server/auth";
import { listAdminLicenseOrders } from "@/server/services/admin";
import { PageHeader } from "@/components/page-header";
import { BinderPayBadge } from "@/components/payment-provider";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState } from "@/components/empty-state";
import {
  LICENSE_ORDER_STATUS_LABEL,
  formatDateTime,
  formatIDR,
} from "@/shared";

export const metadata = { title: "Pembayaran" };

export default async function AdminPaymentsPage() {
  await requireAdminAssured();
  const orders = await listAdminLicenseOrders(100);
  const paid = orders.filter((order) => order.status === "paid");
  const revenue = paid.reduce((total, order) => total + order.amount_idr, 0);
  const review = orders.filter((order) => order.status === "review");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Super Admin"
        title="Pembayaran lisensi"
        description="Riwayat order lisensi dari web dan Telegram. Pembayaran QRIS diproses BinderPay; status paid hanya berasal dari verifikasi provider."
        action={<BinderPayBadge />}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card p-5">
          <p className="text-xs uppercase tracking-wider text-zinc-500">
            Pendapatan terverifikasi
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-white">
            {formatIDR(revenue)}
          </p>
        </div>
        <div className="card p-5">
          <p className="text-xs uppercase tracking-wider text-zinc-500">Order lunas</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-white">{paid.length}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs uppercase tracking-wider text-zinc-500">Perlu review</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-amber-200">
            {review.length}
          </p>
        </div>
      </div>

      {review.length > 0 ? (
        <div className="rounded-md border border-amber-500/25 bg-amber-500/[0.06] px-4 py-3 text-sm text-amber-100/80">
          {review.length} order ditandai review karena nominal/status tidak cocok.
          Periksa manual di provider sebelum mengaktifkan lisensi.
        </div>
      ) : null}

      <section className="card">
        <div className="border-b border-white/[0.07] px-5 py-4">
          <h2 className="text-sm font-semibold text-white">Semua order</h2>
        </div>
        {orders.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={ReceiptText}
              title="Belum ada pembayaran"
              description="Order lisensi akan muncul di sini setelah user memilih paket."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Kode order</th>
                  <th>User</th>
                  <th>Paket</th>
                  <th>Nominal</th>
                  <th>Channel</th>
                  <th>Status</th>
                  <th>Dibuat</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td className="font-mono text-xs">{order.order_code}</td>
                    <td className="max-w-[220px] truncate text-xs text-zinc-400">
                      {order.user_email}
                    </td>
                    <td className="text-zinc-300">{order.plan_name}</td>
                    <td className="whitespace-nowrap tabular-nums">
                      {formatIDR(order.amount_idr)}
                    </td>
                    <td className="text-xs uppercase text-zinc-500">{order.channel}</td>
                    <td>
                      <StatusBadge
                        status={order.status}
                        label={
                          LICENSE_ORDER_STATUS_LABEL[
                            order.status as keyof typeof LICENSE_ORDER_STATUS_LABEL
                          ] ?? order.status
                        }
                      />
                    </td>
                    <td className="whitespace-nowrap text-xs text-zinc-500">
                      {formatDateTime(order.created_at)}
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
