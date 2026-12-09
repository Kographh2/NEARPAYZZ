import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { requireAdminAssured } from "@/server/auth";
import {
  getSupportRoomForAdmin,
  listSupportMessages,
} from "@/server/services/support";
import { PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/action-form";
import { AutoRefresh } from "@/components/auto-refresh";
import { formatDateTime } from "@/shared";
import { adminSupportReplyAction } from "../../actions";

export default async function AdminSupportRoomPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  await requireAdminAssured();
  const { roomId } = await params;
  const room = await getSupportRoomForAdmin(roomId);
  if (!room) notFound();
  const messages = await listSupportMessages(room.id);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        eyebrow="Dukungan"
        title={room.user_email}
        description={`Room ${room.id.slice(0, 8)} · ${messages.length} pesan · dibuat ${formatDateTime(room.created_at)}`}
        action={
          <Link href="/admin/support" className="btn-secondary">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Semua percakapan
          </Link>
        }
      />

      <div className="card">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-12 text-center">
            <MessageCircle className="h-8 w-8 text-zinc-700" aria-hidden="true" />
            <p className="text-sm text-zinc-400">Belum ada pesan di room ini.</p>
          </div>
        ) : (
          <ul className="max-h-[28rem] space-y-3 overflow-y-auto p-5">
            {messages.map((message) => (
              <li
                key={message.id}
                className={`max-w-[85%] rounded-md border px-3.5 py-2.5 text-sm ${
                  message.sender === "admin"
                    ? "ml-auto border-[#6C3BFF]/25 bg-[#6C3BFF]/10 text-zinc-100"
                    : "border-white/10 bg-white/[0.03] text-zinc-200"
                }`}
              >
                <p className="whitespace-pre-wrap break-words leading-relaxed">
                  {message.body}
                </p>
                <p className="mt-1.5 text-[10px] uppercase tracking-wider text-zinc-500">
                  {message.sender === "admin" ? "Admin" : "User"} ·{" "}
                  {formatDateTime(message.created_at)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <section className="card p-5">
        <h2 className="text-sm font-semibold text-white">Balas sebagai admin</h2>
        <ActionForm
          action={adminSupportReplyAction}
          submitLabel="Kirim balasan"
          pendingLabel="Mengirim..."
          buttonClassName="btn-primary"
          hidden={{ roomId: room.id }}
          className="mt-3"
        >
          <div>
            <label htmlFor="reply" className="label">
              Pesan
            </label>
            <textarea
              id="reply"
              name="message"
              required
              minLength={2}
              maxLength={2000}
              rows={3}
              placeholder="Tulis balasan untuk user..."
              className="input resize-y"
            />
          </div>
        </ActionForm>
      </section>

      <AutoRefresh intervalMs={20000} />
    </div>
  );
}
