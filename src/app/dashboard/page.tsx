import Link from "next/link";
import {
  ArrowLeftRight,
  ArrowUpRight,
  BadgeCheck,
  Boxes,
  KeyRound,
  LifeBuoy,
  LockKeyhole,
  Plus,
  ShieldCheck,
  Wallet,
  Webhook,
} from "lucide-react";
import { requireUser } from "@/server/auth";
import {
  getLicenseState,
  getPendingLicenseOrder,
} from "@/server/services/licenses";
import { getUserProject, listApiKeys, getApiUsage } from "@/server/services/projects";
import { getWalletBalance, listWalletLedger } from "@/server/services/wallet";
import {
  getUserTransactionStats,
  listUserRecentTransactions,
} from "@/server/services/transactions";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState } from "@/components/empty-state";
import { formatDateTime, formatIDR } from "@/shared";

export const metadata = { title: "Ringkasan" };

export default async function DashboardPage() {
  const user = await requireUser();
  const license = await getLicenseState(user.id);
  const project = await getUserProject(user.id);
  const pendingOrder = await getPendingLicenseOrder(user.id);
  const balance = await getWalletBalance(user.id);
  const stats = await getUserTransactionStats(user.id);
  const recent = await listUserRecentTransactions(user.id, 5);
  const ledger = await listWalletLedger(user.id, { limit: 3 });
  let apiToday = 0;
  if (project && !license.locked) {
    const keys = (await listApiKeys(project.id)).filter((key) => !key.revoked_at);
    for (const key of keys) {
      apiToday += (await getApiUsage(key.id)).today;
    }
  }

  const firstName = (user.displayName || user.email).split(" ")[0];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Dashboard developer"
        title={`Halo, ${firstName}`}
        description="Pantau lisensi, transaksi, dan saldo wallet NearPay kamu."
        action={
          <Link href="/price" className="btn-secondary">
            <BadgeCheck className="h-4 w-4" aria-hidden="true" />
            {license.locked ? "Aktifkan lisensi" : "Perpanjang lisensi"}
          </Link>
        }
      />

      {license.locked ? (
        <section className="card overflow-hidden">
          <div className="hero-glow px-6 py-10 text-center sm:px-10">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-md border border-[#6C3BFF]/30 bg-[#6C3BFF]/10 text-[#C4B5FD]">
              <LockKeyhole className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="mt-4 text-xl font-bold text-white">
              {license.reason === "suspended"
                ? "Akses dashboard ditangguhkan"
                : license.reason === "revoked"
                  ? "Lisensi kamu telah dicabut"
                  : "Dashboard terkunci"}
            </h2>
            <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-zinc-400">
              {license.reason === "suspended"
                ? "Lisensi akun sedang ditangguhkan. Hubungi dukungan NearPay untuk informasi lebih lanjut."
                : license.reason === "revoked"
                  ? "Lisensi akun telah dicabut. Hubungi dukungan NearPay jika kamu membutuhkan klarifikasi."
                  : "Aktifkan lisensi untuk membuka transaksi QRIS, wallet, API key, dan webhook developer."}
            </p>
            <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
              {license.reason === "suspended" || license.reason === "revoked" ? (
                <Link href="/support" className="btn-secondary">
                  Hubungi dukungan
                </Link>
              ) : (
                <Link href="/price" className="btn-primary">
                  <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                  Lihat paket lisensi
                </Link>
              )}
              {pendingOrder ? (
                <Link
                  href={`/checkout/${pendingOrder.id}`}
                  className="btn-secondary"
                >
                  Lanjutkan pembayaran {pendingOrder.order_code}
                </Link>
              ) : null}
            </div>
            <p className="mt-5 inline-flex items-center gap-1.5 text-xs text-zinc-500">
              <ShieldCheck className="h-3.5 w-3.5 text-[#A855F7]" aria-hidden="true" />
              Pembayaran QRIS dan lisensi diproses oleh BinderPay.
            </p>
          </div>
          <div className="grid gap-4 border-t border-white/[0.07] p-6 sm:grid-cols-2 xl:grid-cols-4">
            {[
              {
                icon: ArrowLeftRight,
                title: "Transaksi QRIS",
                text: "Buat QRIS dinamis lewat API atau dashboard dan pantau statusnya.",
              },
              {
                icon: Wallet,
                title: "Wallet & settlement",
                text: "Settlement masuk ke ledger, fee platform tercatat transparan.",
              },
              {
                icon: KeyRound,
                title: "API key & webhook",
                text: "Kelola kredensial server dan event pembayaran untuk aplikasi kamu.",
              },
              {
                icon: LifeBuoy,
                title: "Dukungan NearPay",
                text: "Tim NearPay siap membantu lewat dashboard atau WhatsApp.",
              },
            ].map((feature) => (
              <div key={feature.title} className="rounded-md border border-white/[0.07] bg-white/[0.02] p-4">
                <feature.icon className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
                <p className="mt-3 text-sm font-semibold text-white">{feature.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-zinc-500">
                  {feature.text}
                </p>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Saldo wallet"
              value={formatIDR(balance)}
              hint="Saldo tersedia untuk penarikan"
              icon={Wallet}
            />
            <StatCard
              label="Transaksi hari ini"
              value={String(stats.today)}
              hint={`${stats.month} transaksi bulan ini`}
              icon={ArrowLeftRight}
            />
            <StatCard
              label="Volume bulan ini"
              value={formatIDR(stats.volumeMonth)}
              hint={`${stats.paidMonth} transaksi berhasil`}
              icon={ArrowUpRight}
            />
            <StatCard
              label="API request hari ini"
              value={String(apiToday)}
              hint={project ? `Project ${project.name}` : "Belum ada project"}
              icon={KeyRound}
            />
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <section className="card xl:col-span-2">
              <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
                <h2 className="text-sm font-semibold text-white">Transaksi terakhir</h2>
                <Link
                  href="/dashboard/transactions"
                  className="text-xs font-medium text-zinc-400 underline-offset-4 hover:text-white hover:underline"
                >
                  Lihat semua
                </Link>
              </div>
              {recent.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    icon={ArrowLeftRight}
                    title="Belum ada transaksi"
                    description="Transaksi akan muncul setelah kamu membuat QRIS lewat API atau membuat QRIS uji di dashboard."
                    action={
                      <Link href="/dashboard/transactions" className="btn-secondary btn-sm">
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Buat QRIS uji
                      </Link>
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
                      </tr>
                    </thead>
                    <tbody>
                      {recent.map((txn) => (
                        <tr key={txn.id}>
                          <td className="font-mono text-xs">{txn.external_id}</td>
                          <td className="tabular-nums">{formatIDR(txn.amount_idr)}</td>
                          <td>
                            <StatusBadge status={txn.status} />
                          </td>
                          <td className="whitespace-nowrap text-xs text-zinc-500">
                            {formatDateTime(txn.created_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="card p-5">
              <h2 className="text-sm font-semibold text-white">Mutasi wallet terakhir</h2>
              {ledger.length === 0 ? (
                <p className="mt-3 text-sm text-zinc-500">
                  Belum ada mutasi. Fee platform Rp100 dan settlement transaksi akan
                  tercatat di sini.
                </p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {ledger.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-center justify-between gap-3 border-b border-white/[0.05] pb-3 last:border-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-zinc-300">
                          {entry.entry_type === "platform_fee"
                            ? "Biaya platform"
                            : entry.entry_type === "qris_settlement"
                              ? "Settlement QRIS"
                              : entry.entry_type}
                        </p>
                        <p className="text-[11px] text-zinc-600">
                          {formatDateTime(entry.created_at)}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold tabular-nums ${
                          entry.amount_idr >= 0 ? "text-emerald-300" : "text-zinc-300"
                        }`}
                      >
                        {entry.amount_idr >= 0 ? "+" : "-"}
                        {formatIDR(Math.abs(entry.amount_idr))}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <Link
                href="/dashboard/wallet"
                className="mt-4 inline-flex text-xs font-medium text-zinc-400 underline-offset-4 hover:text-white hover:underline"
              >
                Buka wallet
              </Link>
            </section>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <QuickAction
              href="/dashboard/transactions"
              icon={ArrowLeftRight}
              title="Transaksi QRIS"
              description="Buat QRIS uji dan pantau pembayaran."
            />
            <QuickAction
              href="/dashboard/project"
              icon={Boxes}
              title="Project & API key"
              description={project ? project.name : "Buat project pertama kamu."}
            />
            <QuickAction
              href="/dashboard/project#webhook"
              icon={Webhook}
              title="Webhook developer"
              description="Konfigurasi event dan signature."
            />
            <QuickAction
              href="/docs"
              icon={KeyRound}
              title="Dokumentasi API"
              description="Endpoint, error, dan idempotency."
            />
          </div>
        </>
      )}
    </div>
  );
}

function QuickAction({
  href,
  icon: Icon,
  title,
  description,
}: {
  href: string;
  icon: typeof ArrowLeftRight;
  title: string;
  description: string;
}) {
  return (
    <Link href={href} className="card group p-5 transition-colors hover:bg-[#17171F]">
      <span className="flex h-9 w-9 items-center justify-center rounded-md border border-white/10 bg-white/[0.03] text-zinc-400 group-hover:text-white">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <p className="mt-3 text-sm font-semibold text-white">{title}</p>
      <p className="mt-1 text-xs leading-relaxed text-zinc-500">{description}</p>
    </Link>
  );
}
