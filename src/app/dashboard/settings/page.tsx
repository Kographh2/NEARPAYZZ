import Link from "next/link";
import { KeyRound, Send, ShieldCheck, UserRound } from "lucide-react";
import { requireUser } from "@/server/auth";
import { getLicenseState, getUserLicenseOrders } from "@/server/services/licenses";
import { getTelegramLinkStatus } from "@/server/services/telegram";
import { PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/action-form";
import { Alert } from "@/components/alert";
import { StatusBadge } from "@/components/status-badge";
import { TelegramLinkPanel } from "./settings-forms";
import { changePasswordAction, updateProfileAction } from "./actions";
import {
  LICENSE_ORDER_STATUS_LABEL,
  formatDate,
  formatDateTime,
  formatIDR,
} from "@/shared";

export const metadata = { title: "Pengaturan" };

export default async function SettingsPage() {
  const user = await requireUser();
  const license = await getLicenseState(user.id);
  const orders = await getUserLicenseOrders(user.id, 10);
  const telegram = await getTelegramLinkStatus(user.id);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Akun"
        title="Pengaturan"
        description="Kelola profil, keamanan akun, integrasi Telegram, dan riwayat lisensi."
      />

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card p-6">
          <div className="flex items-center gap-2">
            <UserRound className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-white">Profil</h2>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Email akun tidak dapat diubah pada rilis ini.
          </p>
          <div className="mt-4 rounded-md border border-white/10 bg-[#0B0B0F] px-3 py-2 text-sm text-zinc-300">
            {user.email}
          </div>
          <ActionForm
            action={updateProfileAction}
            submitLabel="Simpan profil"
            pendingLabel="Menyimpan..."
            buttonClassName="btn-primary"
            className="mt-4"
          >
            <div className="space-y-3">
              <div>
                <label htmlFor="displayName" className="label">
                  Nama tampilan
                </label>
                <input
                  id="displayName"
                  name="displayName"
                  type="text"
                  maxLength={80}
                  defaultValue={user.displayName ?? ""}
                  placeholder="Nama kamu"
                  className="input"
                />
              </div>
              <div>
                <label htmlFor="phone" className="label">
                  Nomor telepon (opsional)
                </label>
                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  maxLength={24}
                  defaultValue={user.phone ?? ""}
                  placeholder="08xxxxxxxxxx"
                  className="input"
                />
              </div>
            </div>
          </ActionForm>
        </section>

        <section className="card p-6">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-white">Kata sandi</h2>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Ganti kata sandi akan mengeluarkan semua sesi lain, kecuali sesi ini.
          </p>
          <ActionForm
            action={changePasswordAction}
            submitLabel="Perbarui kata sandi"
            pendingLabel="Memperbarui..."
            buttonClassName="btn-secondary"
            className="mt-4"
          >
            <div className="space-y-3">
              <div>
                <label htmlFor="currentPassword" className="label">
                  Kata sandi saat ini
                </label>
                <input
                  id="currentPassword"
                  name="currentPassword"
                  type="password"
                  autoComplete="current-password"
                  required
                  className="input"
                />
              </div>
              <div>
                <label htmlFor="newPassword" className="label">
                  Kata sandi baru
                </label>
                <input
                  id="newPassword"
                  name="newPassword"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  className="input"
                />
                <p className="mt-1 text-[11px] text-zinc-600">
                  Minimal 8 karakter, mengandung huruf dan angka.
                </p>
              </div>
              <div>
                <label htmlFor="confirmPassword" className="label">
                  Ulangi kata sandi baru
                </label>
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  className="input"
                />
              </div>
            </div>
          </ActionForm>
        </section>
      </div>

      <section className="card p-6">
        <div className="flex items-center gap-2">
          <Send className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white">Telegram</h2>
        </div>
        <div className="mt-3">
          <TelegramLinkPanel
            linked={telegram.linked}
            username={telegram.username}
            linkedAt={telegram.linkedAt}
          />
        </div>
        {telegram.pendingChallenge ? (
          <p className="mt-3 text-xs text-zinc-500">
            Ada kode tautan aktif sampai{" "}
            {formatDateTime(telegram.pendingChallenge.expiresAt)}. Buat kode baru untuk
            menggantinya.
          </p>
        ) : null}
      </section>

      <section className="card">
        <div className="flex flex-col gap-3 border-b border-white/[0.07] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
              Lisensi & pembayaran
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              {license.locked
                ? "Lisensi belum aktif."
                : license.isLifetime || !license.expiresAt
                  ? `${license.planName} aktif selamanya.`
                  : `${license.planName} aktif sampai ${formatDate(license.expiresAt)}.`}
            </p>
          </div>
          <Link href="/price" className="btn-secondary btn-sm">
            {license.locked ? "Aktifkan lisensi" : "Perpanjang"}
          </Link>
        </div>

        {orders.length === 0 ? (
          <p className="px-5 py-5 text-sm text-zinc-500">Belum ada order lisensi.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Paket</th>
                  <th>Nominal</th>
                  <th>Status</th>
                  <th>Dibuat</th>
                  <th aria-label="Aksi" />
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td className="font-mono text-xs">{order.order_code}</td>
                    <td className="text-zinc-300">{order.plan_snapshot.name}</td>
                    <td className="whitespace-nowrap tabular-nums">
                      {formatIDR(order.amount_idr)}
                    </td>
                    <td>
                      <StatusBadge
                        status={order.status}
                        label={LICENSE_ORDER_STATUS_LABEL[order.status]}
                      />
                    </td>
                    <td className="whitespace-nowrap text-xs text-zinc-500">
                      {formatDateTime(order.created_at)}
                    </td>
                    <td className="text-right">
                      {order.status === "pending" ? (
                        <Link
                          href={`/checkout/${order.id}`}
                          className="text-xs font-medium text-[#A855F7] hover:text-white"
                        >
                          Lanjutkan
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {license.locked && license.reason !== "suspended" && license.reason !== "revoked" ? (
        <Alert variant="info" title="Lisensi tidak aktif">
          Beberapa fitur dashboard terkunci sampai lisensi aktif.{" "}
          <Link href="/price" className="link">
            Pilih paket lisensi
          </Link>
          .
        </Alert>
      ) : null}
    </div>
  );
}
