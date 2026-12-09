import Link from "next/link";
import {
  ArrowDownToLine,
  ArrowRight,
  BadgeCheck,
  MessageCircle,
  ReceiptText,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import { requireAdminAssured } from "@/server/auth";
import {
  getAdminDashboardStats,
  listAdminLicenseOrders,
  listAdminLicenses,
} from "@/server/services/admin";
import { listAllWithdrawals } from "@/server/services/wallet";
import { listSupportRooms } from "@/server/services/support";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState } from "@/components/empty-state";
import {
  LICENSE_ORDER_STATUS_LABEL,
  WITHDRAWAL_STATUS_LABEL,
  formatDateTime,
  formatIDR,
} from "@/shared";

export const metadata = { title: "Ringkasan admin" };

export default async function AdminOverviewPage() {
  await requireAdminAssured();
  const stats = await getAdminDashboardStats();
  const orders = await listAdminLicenseOrders(6);
  const licenses = await listAdminLicenses(5);
  const withdrawals = (await listAllWithdrawals(20)).filter(
    (item) => item.status === "pending",
  );
  const supportRooms = (await listSupportRooms()).filter(
    (room) => room.message_count > 0,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Super Admin"
        title="Ringkasan platform"
        description="Pantau pendapatan lisensi, transaksi QRIS, penarikan, dan dukungan pengguna."
        action={
          <span className="badge border-emerald-500/25 bg-emerald-500/10 text-emerald-200">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Sesi terverifikasi
          </span>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Pendapatan lisensi"
          value={formatIDR(stats.revenue)}
          hint={`${stats.paidOrders} order lunas`}
          icon={ReceiptText}
        />
        <StatCard
          label="Lisensi aktif"
          value={String(stats.activeLicenses)}
          hint={`${stats.users} total user`}
          icon={BadgeCheck}
        />
        <StatCard
          label="Volume transaksi"
          value={formatIDR(stats.transactionVolume)}
          hint={`${stats.transactionsPaid} transaksi berhasil`}
          icon={Users}
        />
        <StatCard
          label="Penarikan tertunda"
          value={formatIDR(stats.pendingWithdrawalAmount)}
          hint={`${stats.pendingWithdrawals} permintaan menunggu`}
          icon={ArrowDownToLine}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <section className="card xl:col-span-2">
          <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-white">Order lisensi terbaru</h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                {stats.pendingOrders} order pending menunggu pembayaran.
              </p>
            </div>
            <Link
              href="/admin/payments"
              className="text-xs font-medium text-zinc-400 hover:text-white"
            >
              Semua pembayaran
            </Link>
          </div>
          {orders.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={ReceiptText}
                title="Belum ada order"
                description="Order lisensi dari halaman harga akan muncul di sini."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Kode</th>
                    <th>User</th>
                    <th>Nominal</th>
                    <th>Status</th>
                    <th>Dibuat</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => (
                    <tr key={order.id}>
                      <td className="font-mono text-xs">{order.order_code}</td>
                      <td className="max-w-[200px] truncate text-xs text-zinc-400">
                        {order.user_email}
                      </td>
                      <td className="whitespace-nowrap tabular-nums">
                        {formatIDR(order.amount_idr)}
                      </td>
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

        <section className="card">
          <div className="border-b border-white/[0.07] px-5 py-4">
            <h2 className="text-sm font-semibold text-white">Perlu tindakan</h2>
          </div>
          <div className="divide-y divide-white/[0.06]">
            <Link
              href="/admin/withdrawals"
              className="flex items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-white/[0.02]"
            >
              <div className="flex items-center gap-3">
                <Wallet className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
                <div>
                  <p className="text-sm text-zinc-200">Penarikan pending</p>
                  <p className="text-[11px] text-zinc-600">
                    {withdrawals.length} permintaan
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-zinc-600" aria-hidden="true" />
            </Link>
            <Link
              href="/admin/support"
              className="flex items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-white/[0.02]"
            >
              <div className="flex items-center gap-3">
                <MessageCircle className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
                <div>
                  <p className="text-sm text-zinc-200">Percakapan dukungan</p>
                  <p className="text-[11px] text-zinc-600">
                    {supportRooms.length} room berisi pesan
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-zinc-600" aria-hidden="true" />
            </Link>
            <Link
              href="/admin/licenses"
              className="flex items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-white/[0.02]"
            >
              <div className="flex items-center gap-3">
                <BadgeCheck className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
                <div>
                  <p className="text-sm text-zinc-200">Lisensi terbaru</p>
                  <p className="text-[11px] text-zinc-600">
                    {licenses.length} lisensi terakhir
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-zinc-600" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>

      <section className="card">
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
          <h2 className="text-sm font-semibold text-white">Lisensi terbaru</h2>
          <Link
            href="/admin/licenses"
            className="text-xs font-medium text-zinc-400 hover:text-white"
          >
            Kelola lisensi
          </Link>
        </div>
        {licenses.length === 0 ? (
          <p className="px-5 py-5 text-sm text-zinc-500">Belum ada lisensi.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Paket</th>
                  <th>Status</th>
                  <th>Mulai</th>
                  <th>Berakhir</th>
                </tr>
              </thead>
              <tbody>
                {licenses.map((license) => (
                  <tr key={license.id}>
                    <td className="max-w-[220px] truncate text-xs text-zinc-400">
                      {license.user_email}
                    </td>
                    <td>{license.plan_name}</td>
                    <td>
                      <StatusBadge status={license.status} />
                    </td>
                    <td className="whitespace-nowrap text-xs text-zinc-500">
                      {formatDateTime(license.starts_at)}
                    </td>
                    <td className="whitespace-nowrap text-xs text-zinc-500">
                      {license.expires_at ? formatDateTime(license.expires_at) : "Lifetime"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {withdrawals.length > 0 ? (
        <section className="card">
          <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
            <h2 className="text-sm font-semibold text-white">Penarikan menunggu review</h2>
            <Link
              href="/admin/withdrawals"
              className="text-xs font-medium text-zinc-400 hover:text-white"
            >
              Proses
            </Link>
          </div>
          <ul className="divide-y divide-white/[0.06]">
            {withdrawals.slice(0, 5).map((item) => (
              <li key={item.id} className="flex items-center justify-between px-5 py-3.5">
                <div>
                  <p className="text-sm tabular-nums text-white">
                    {formatIDR(item.amount_idr)}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    {item.user_email} · {formatDateTime(item.created_at)}
                  </p>
                </div>
                <StatusBadge
                  status={item.status}
                  label={WITHDRAWAL_STATUS_LABEL[item.status]}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
