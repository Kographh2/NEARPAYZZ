import { LifeBuoy, MessageCircle, Send } from "lucide-react";
import { requireUser } from "@/server/auth";
import { config } from "@/server/config";
import {
  getOrCreateSupportRoom,
  listSupportMessages,
} from "@/server/services/support";
import { PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/action-form";
import { AutoRefresh } from "@/components/auto-refresh";
import { EmptyState } from "@/components/empty-state";
import { sendSupportMessageAction } from "./actions";
import { formatDateTime } from "@/shared";

export const metadata = { title: "Dukungan" };

export default async function SupportPage() {
  const user = await requireUser();
  const room = await getOrCreateSupportRoom(user.id);
  const messages = await listSupportMessages(room.id);
  const supportText = encodeURIComponent(
    `Halo ${config.support.displayName}, saya butuh bantuan NearPay.\nEmail: ${user.email}\nUser ID: ${user.id}\nKendala: `,
  );
  const supportUrl = `https://wa.me/${config.support.whatsappNumber}?text=${supportText}`;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <AutoRefresh intervalMs={20000} />
      <PageHeader
        eyebrow="Bantuan"
        title="Dukungan NearPay"
        description="Kirim pesan ke tim NearPay dari dashboard, atau hubungi WhatsApp untuk respons lebih cepat."
        action={
          <a
            href={supportUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="btn-secondary"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            WhatsApp
          </a>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <section className="card flex min-h-[480px] flex-col">
          <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-white">Percakapan</h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Tim NearPay membalas dari dashboard admin. Halaman ini menyegarkan
                otomatis.
              </p>
            </div>
            <span className="badge border-white/10 bg-white/5 text-zinc-400">
              {room.status === "open" ? "Terbuka" : "Ditutup"}
            </span>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto px-5 py-5">
            {messages.length === 0 ? (
              <EmptyState
                icon={LifeBuoy}
                title="Mulai percakapan"
                description="Ceritakan kendala kamu. Sertakan kode order atau external ID transaksi jika ada."
              />
            ) : (
              messages.map((message) => {
                const isUser = message.sender === "user";
                return (
                  <div
                    key={message.id}
                    className={`flex ${isUser ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-lg px-4 py-2.5 text-sm ${
                        isUser
                          ? "bg-[#6C3BFF]/20 text-zinc-100"
                          : "border border-white/10 bg-[#17171F] text-zinc-300"
                      }`}
                    >
                      <p className="whitespace-pre-wrap break-words">{message.body}</p>
                      <p className="mt-1 text-[10px] text-zinc-500">
                        {isUser ? "Kamu" : "Tim NearPay"} ·{" "}
                        {formatDateTime(message.created_at)}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="border-t border-white/[0.07] px-5 py-4">
            <ActionForm
              key={messages.length}
              action={sendSupportMessageAction}
              submitLabel="Kirim pesan"
              pendingLabel="Mengirim..."
              buttonClassName="btn-primary"
              icon={<Send className="h-4 w-4" aria-hidden="true" />}
            >
              <label htmlFor="message" className="label">
                Pesan
              </label>
              <textarea
                id="message"
                name="message"
                required
                minLength={2}
                maxLength={2000}
                rows={3}
                placeholder="Tulis pesan untuk tim NearPay..."
                className="input resize-y"
              />
            </ActionForm>
          </div>
        </section>

        <aside className="space-y-4">
          <div className="card p-5">
            <p className="text-sm font-semibold text-white">Bantuan cepat</p>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-zinc-500">
              <li>
                Sertakan kode order (NP-LIC-...) untuk masalah pembayaran lisensi.
              </li>
              <li>
                Sertakan external ID transaksi untuk masalah pembayaran QRIS
                developer.
              </li>
              <li>Jangan pernah mengirim API key, password, atau kode TOTP.</li>
              <li>Tim tidak akan meminta pembayaran di luar halaman checkout.</li>
            </ul>
          </div>
          <div className="card p-5">
            <p className="text-sm font-semibold text-white">WhatsApp</p>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500">
              {config.support.displayName}
              <br />
              {config.support.displayNumber}
            </p>
            <a
              href={supportUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="btn-secondary btn-sm mt-3 w-full"
            >
              Buka WhatsApp
            </a>
          </div>
          <div className="card p-5">
            <p className="text-xs leading-relaxed text-zinc-600">
              Jangan pernah meneruskan pesan pembayaran, OTP, atau data kartu ke siapa
              pun. NearPay tidak meminta kredensial akun melalui chat.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
