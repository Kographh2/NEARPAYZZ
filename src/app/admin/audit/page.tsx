import { ScrollText } from "lucide-react";
import { requireAdminAssured } from "@/server/auth";
import { listAdminAudit } from "@/server/services/admin";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { formatDateTime } from "@/shared";

export const metadata = { title: "Audit log" };

export default async function AdminAuditPage() {
  await requireAdminAssured();
  const entries = await listAdminAudit(150);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Super Admin"
        title="Audit log"
        description="Jejak tindakan admin: perubahan paket, lisensi, penarikan, Telegram, dan verifikasi keamanan."
      />

      {entries.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title="Belum ada catatan"
          description="Tindakan admin akan tercatat otomatis di sini."
        />
      ) : (
        <section className="card overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Waktu</th>
                <th>Admin</th>
                <th>Aksi</th>
                <th>Target</th>
                <th>Metadata</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td className="whitespace-nowrap text-xs text-zinc-500">
                    {formatDateTime(entry.created_at)}
                  </td>
                  <td className="max-w-[180px] truncate text-xs text-zinc-400">
                    {entry.actor_email ?? "sistem"}
                  </td>
                  <td className="whitespace-nowrap font-mono text-xs text-zinc-200">
                    {entry.action}
                  </td>
                  <td className="max-w-[200px] truncate font-mono text-[10px] text-zinc-500">
                    {entry.target_type ? `${entry.target_type}:` : ""}
                    {entry.target_id ?? "-"}
                  </td>
                  <td className="max-w-[320px] truncate font-mono text-[10px] text-zinc-600">
                    {Object.keys(entry.metadata).length > 0
                      ? JSON.stringify(entry.metadata)
                      : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
