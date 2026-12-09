import Link from "next/link";
import { ChevronRight, MessageCircle } from "lucide-react";
import { requireAdminAssured } from "@/server/auth";
import { listSupportRooms } from "@/server/services/support";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { formatDateTime } from "@/shared";

export const metadata = { title: "Dukungan" };

export default async function AdminSupportPage() {
  await requireAdminAssured();
  const rooms = await listSupportRooms();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Super Admin"
        title="Dukungan pengguna"
        description="Balas percakapan dari dashboard user. Semua pesan tersimpan sebagai riwayat tiket."
      />

      {rooms.length === 0 ? (
        <EmptyState
          icon={MessageCircle}
          title="Belum ada percakapan"
          description="Room dukungan dibuat otomatis saat user mengirim pesan pertamanya."
        />
      ) : (
        <section className="card divide-y divide-white/[0.06]">
          {rooms.map((room) => (
            <Link
              key={room.id}
              href={`/admin/support/${room.id}`}
              className="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-white/[0.02]"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/[0.03]">
                <MessageCircle className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-sm font-medium text-white">
                    {room.display_name ?? room.user_email}
                  </p>
                  <span className="badge border-white/10 bg-white/5 text-zinc-400">
                    {room.message_count} pesan
                  </span>
                </div>
                <p className="mt-0.5 truncate text-xs text-zinc-500">
                  {room.last_message ?? "Belum ada pesan"}
                </p>
              </div>
              <div className="hidden text-right text-xs text-zinc-600 sm:block">
                {formatDateTime(room.updated_at)}
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-zinc-600" aria-hidden="true" />
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}
