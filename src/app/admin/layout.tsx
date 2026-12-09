import { requireAdminRoleOnly } from "@/server/auth";
import { DashboardShell } from "@/components/dashboard-shell";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const admin = await requireAdminRoleOnly();
  return (
    <DashboardShell
      user={{
        id: admin.id,
        email: admin.email,
        displayName: admin.displayName,
        role: admin.role,
      }}
      variant="admin"
    >
      {children}
    </DashboardShell>
  );
}
