import { Bot, Megaphone, Radio, RefreshCw, Send, Webhook } from "lucide-react";
import { requireAdminAssured } from "@/server/auth";
import { config } from "@/server/config";
import {
  countLinkedTelegramUsers,
  getBotSetting,
  listBroadcasts,
  listTelegramGroups,
  getBotOutbox,
  reconcileBroadcastStatuses,
} from "@/server/services/telegram";
import { PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/action-form";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState } from "@/components/empty-state";
import { formatDateTime } from "@/shared";
import {
  addTelegramGroupAction,
  broadcastAction,
  saveBotSettingsAction,
  toggleTelegramGroupAction,
} from "../actions";
import {
  processTelegramQueueAction,
  setTelegramWebhookAction,
} from "./actions";

export const metadata = { title: "Telegram" };

export default async function AdminTelegramPage() {
  await requireAdminAssured();
  await reconcileBroadcastStatuses();
  const welcome = await getBotSetting("welcome_text");
  const help = await getBotSetting("help_text");
  const groups = await listTelegramGroups();
  const broadcasts = await listBroadcasts(10);
  const outbox = await getBotOutbox(15);
  const linkedUsers = await countLinkedTelegramUsers();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Super Admin"
        title="Bot Telegram"
        description="Kelola teks bot, grup notifikasi, dan broadcast ke user yang sudah terhubung."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card p-5">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-zinc-500">
            <Bot className="h-3.5 w-3.5" aria-hidden="true" />
            Status bot
          </div>
          <p className="mt-2 text-sm font-semibold text-white">
            {config.telegram.botToken ? "Token terkonfigurasi" : "Token belum diisi"}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {config.telegram.botUsername
              ? `@${config.telegram.botUsername}`
              : "Isi TELEGRAM_BOT_USERNAME untuk deep link."}
          </p>
        </div>
        <div className="card p-5">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-zinc-500">
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            User terhubung
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-white">{linkedUsers}</p>
        </div>
        <div className="card p-5">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-zinc-500">
            <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
            Broadcast
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-white">
            {broadcasts.length}
          </p>
        </div>
      </div>

      {!config.telegram.botToken ? (
        <div className="rounded-md border border-amber-500/25 bg-amber-500/[0.06] px-4 py-3 text-sm text-amber-100/80">
          Bot belum aktif. Isi `TELEGRAM_BOT_TOKEN` dan `TELEGRAM_BOT_USERNAME` di
          environment, lalu gunakan tombol Set Webhook Otomatis di bawah.
        </div>
      ) : null}

      <section className="card p-5">
        <div className="flex items-center gap-2">
          <Webhook className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white">Webhook Telegram</h2>
        </div>
        <p className="mt-1 text-xs text-zinc-500">
          Daftarkan otomatis endpoint{" "}
          <code className="text-zinc-400">/v1/webhooks/telegram</code> ke Telegram
          memakai secret token server. URL diambil dari{" "}
          <code className="text-zinc-400">NEXT_PUBLIC_API_URL</code>.
        </p>
        <p className="mt-1 font-mono text-xs text-zinc-400">
          {config.apiUrl}/v1/webhooks/telegram
        </p>
        <ActionForm
          action={setTelegramWebhookAction}
          submitLabel="Set Webhook Otomatis"
          pendingLabel="Mendaftarkan..."
          buttonClassName="btn-primary"
          className="mt-4"
          icon={<Webhook className="h-4 w-4" aria-hidden="true" />}
        />
      </section>

      <section className="card p-5">
        <h2 className="text-sm font-semibold text-white">Teks bot</h2>
        <ActionForm
          action={saveBotSettingsAction}
          submitLabel="Simpan teks"
          pendingLabel="Menyimpan..."
          buttonClassName="btn-primary"
          className="mt-4"
        >
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <label htmlFor="welcome" className="label">
                Pesan sambutan
              </label>
              <textarea
                id="welcome"
                name="welcome"
                rows={5}
                required
                minLength={5}
                maxLength={2000}
                defaultValue={welcome}
                className="input resize-y"
              />
            </div>
            <div>
              <label htmlFor="help" className="label">
                Pesan bantuan / daftar perintah
              </label>
              <textarea
                id="help"
                name="help"
                rows={5}
                required
                minLength={5}
                maxLength={2000}
                defaultValue={help}
                className="input resize-y"
              />
            </div>
          </div>
        </ActionForm>
      </section>

      <section id="groups" className="card p-5">
        <h2 className="text-sm font-semibold text-white">Grup notifikasi</h2>
        <p className="mt-1 text-xs text-zinc-500">
          Daftarkan chat ID grup (format <code className="text-zinc-400">-100xxxxxxxxxx</code>)
          untuk notifikasi operasional.
        </p>
        <ActionForm
          action={addTelegramGroupAction}
          submitLabel="Tambah grup"
          pendingLabel="Menambah..."
          buttonClassName="btn-secondary"
          className="mt-4"
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="chatId" className="label">
                Chat ID
              </label>
              <input
                id="chatId"
                name="chatId"
                type="text"
                required
                placeholder="-1001234567890"
                className="input font-mono"
              />
            </div>
            <div>
              <label htmlFor="title" className="label">
                Nama grup
              </label>
              <input id="title" name="title" type="text" required className="input" />
            </div>
            <div>
              <label htmlFor="purpose" className="label">
                Tujuan (opsional)
              </label>
              <input
                id="purpose"
                name="purpose"
                type="text"
                placeholder="Notifikasi pembayaran"
                className="input"
              />
            </div>
          </div>
        </ActionForm>

        <div className="mt-5 border-t border-white/[0.07] pt-4">
          {groups.length === 0 ? (
            <p className="text-sm text-zinc-500">Belum ada grup terdaftar.</p>
          ) : (
            <ul className="divide-y divide-white/[0.06]">
              {groups.map((group) => (
                <li
                  key={group.id}
                  className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm text-zinc-200">{group.title}</p>
                    <p className="font-mono text-xs text-zinc-600">{group.chat_id}</p>
                    {group.purpose ? (
                      <p className="text-xs text-zinc-500">{group.purpose}</p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge
                      status={group.enabled ? "active" : "expired"}
                      label={group.enabled ? "Aktif" : "Nonaktif"}
                    />
                    <form action={toggleTelegramGroupAction}>
                      <input type="hidden" name="groupId" value={group.id} />
                      <input
                        type="hidden"
                        name="enabled"
                        value={group.enabled ? "0" : "1"}
                      />
                      <button type="submit" className="btn-secondary !px-3 !py-1.5 text-xs">
                        {group.enabled ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-sm font-semibold text-white">Broadcast</h2>
        <p className="mt-1 text-xs text-zinc-500">
          Pesan langsung diproses setelah dibuat. Sisa antrean diproses otomatis
          oleh cron; gunakan tombol di bawah jika ada pesan yang masih menunggu.
          Hanya untuk user yang sudah menghubungkan Telegram.
        </p>
        <ActionForm
          action={broadcastAction}
          submitLabel="Kirim broadcast"
          pendingLabel="Mengirim..."
          buttonClassName="btn-primary"
          className="mt-4"
        >
          <div>
            <label htmlFor="broadcast" className="label">
              Pesan broadcast
            </label>
            <textarea
              id="broadcast"
              name="message"
              rows={4}
              required
              minLength={5}
              maxLength={3000}
              placeholder="Tulis pengumuman untuk semua user terhubung..."
              className="input resize-y"
            />
          </div>
        </ActionForm>

        <div className="mt-4 border-t border-white/[0.07] pt-4">
          <p className="text-xs text-zinc-400">
            Proses antrean manual
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
            Memproses pesan keluar yang masih berstatus dalam antrean, termasuk
            notifikasi lisensi yang tertunda.
          </p>
          <ActionForm
            action={processTelegramQueueAction}
            submitLabel="Proses antrean sekarang"
            pendingLabel="Memproses..."
            buttonClassName="btn-secondary"
            icon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
          />
        </div>

        <div className="mt-5 border-t border-white/[0.07] pt-4">
          {broadcasts.length === 0 ? (
            <p className="text-sm text-zinc-500">Belum ada broadcast.</p>
          ) : (
            <ul className="space-y-2">
              {broadcasts.map((item) => (
                <li
                  key={item.id}
                  className="rounded-md border border-white/10 bg-[#0B0B0F] px-3 py-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge status={item.status} />
                    <span className="text-[10px] text-zinc-600">
                      {formatDateTime(item.created_at)}
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-zinc-300">
                    {item.message}
                  </p>
                  <p className="mt-1.5 text-[11px] text-zinc-500">
                    {item.total === 0
                      ? "Tidak ada penerima"
                      : `${item.sent}/${item.total} terkirim`}
                    {item.failed > 0 ? ` · ${item.failed} gagal` : ""}
                    {item.queued > 0 ? ` · ${item.queued} dalam antrean` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="card">
        <div className="flex items-center gap-2 border-b border-white/[0.07] px-5 py-4">
          <Send className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white">Outbox terbaru</h2>
        </div>
        {outbox.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={Send}
              title="Outbox kosong"
              description="Notifikasi lisensi dan broadcast akan tampil di sini."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Jenis</th>
                  <th>Chat</th>
                  <th>Status</th>
                  <th>Waktu</th>
                </tr>
              </thead>
              <tbody>
                {outbox.map((item) => (
                  <tr key={item.id}>
                    <td className="text-xs text-zinc-300">{item.message_type}</td>
                    <td className="max-w-[180px] truncate font-mono text-xs text-zinc-500">
                      {item.telegram_user_id ?? "-"}
                    </td>
                    <td>
                      <StatusBadge status={item.status} />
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
