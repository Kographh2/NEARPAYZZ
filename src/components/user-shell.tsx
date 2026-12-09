import { requireUser } from "@/server/auth";
import { getLicenseState } from "@/server/services/licenses";
import { DashboardShell } from "@/components/dashboard-shell";

export async function UserShell({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const license = await getLicenseState(user.id);
  return (
    <DashboardShell
      user={{
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
      }}
      license={{
        locked: license.locked,
        planName: license.planName,
        expiresAt: license.expiresAt,
        isLifetime: license.isLifetime,
        reason: license.reason,
      }}
      variant="user"
    >
      {children}
    </DashboardShell>
  );
}
