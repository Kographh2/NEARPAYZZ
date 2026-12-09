import { BadgeCheck, ShieldAlert } from "lucide-react";
import { requireAdminAssured } from "@/server/auth";
import { listAdminLicenses } from "@/server/services/admin";
import { listAllPlans } from "@/server/services/licenses";
import { PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/action-form";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState } from "@/components/empty-state";
import { formatDateTime, formatIDR } from "@/shared";
import { licenseDecisionAction, manualIssueLicenseAction } from "../actions";

export const metadata = { title: "Lisensi" };

export default async function AdminLicensesPage() {
  await requireAdminAssured();
  const licenses = await listAdminLicenses(100);
  const plans = await listAllPlans();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Super Admin"
        title="Lisensi"
        description="Terbitkan lisensi manual, tangguhkan, atau cabut akses user. Semua tindakan tercatat di audit log."
      />

      <section className="card p-5">
        <h2 className="text-sm font-semibold text-white">Terbitkan lisensi manual</h2>
        <p className="mt-1 text-xs text-zinc-500">
          Gunakan untuk kompensasi, uji internal, atau penyelesaian kasus pembayaran.
        </p>
        <ActionForm
          action={manualIssueLicenseAction}
          submitLabel="Terbitkan lisensi"
          pendingLabel="Menerbitkan..."
          buttonClassName="btn-primary"
          className="mt-4"
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="issueEmail" className="label">
                Email user
              </label>
              <input
                id="issueEmail"
                name="email"
                type="email"
                required
                placeholder="user@example.com"
                className="input"
              />
            </div>
            <div>
              <label htmlFor="issuePlan" className="label">
                Paket
              </label>
              <select id="issuePlan" name="planId" required className="input">
                <option value="">Pilih paket</option>
                {plans.map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.name} — {formatIDR(plan.price_idr)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="issueNote" className="label">
                Catatan alasan
              </label>
              <input
                id="issueNote"
                name="note"
                type="text"
                required
                minLength={3}
                placeholder="Contoh: kompensasi gangguan"
                className="input"
              />
            </div>
          </div>
        </ActionForm>
      </section>

      {licenses.length === 0 ? (
        <EmptyState
          icon={BadgeCheck}
          title="Belum ada lisensi"
          description="Lisensi akan muncul setelah pembayaran terverifikasi atau penerbitan manual."
        />
      ) : (
        <div className="space-y-3">
          {licenses.map((license) => (
            <section key={license.id} className="card p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-semibold text-white">
                      {license.user_email}
                    </p>
                    <StatusBadge status={license.status} />
                    <span className="badge border-white/10 bg-white/5 text-zinc-400">
                      {license.plan_name}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-500">
                    Mulai {formatDateTime(license.starts_at)} ·{" "}
                    {license.expires_at
                      ? `Berakhir ${formatDateTime(license.expires_at)}`
                      : "Lifetime"}
                  </p>
                  {license.reason ? (
                    <p className="mt-1 text-xs text-amber-200/80">
                      Alasan: {license.reason}
                    </p>
                  ) : null}
                </div>
                <p className="font-mono text-[10px] text-zinc-600">{license.id}</p>
              </div>

              {license.status === "active" ? (
                <details className="mt-4 border-t border-white/[0.07] pt-4">
                  <summary className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-red-300 hover:text-red-200">
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    Tangguhkan / cabut lisensi
                  </summary>
                  <ActionForm
                    action={licenseDecisionAction}
                    submitLabel="Terapkan tindakan"
                    pendingLabel="Memproses..."
                    buttonClassName="btn-danger"
                    hidden={{ licenseId: license.id }}
                    className="mt-4"
                  >
                    <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
                      <div>
                        <label className="label" htmlFor={`decision-${license.id}`}>
                          Tindakan
                        </label>
                        <select
                          id={`decision-${license.id}`}
                          name="decision"
                          className="input"
                          defaultValue="suspend"
                        >
                          <option value="suspend">Tangguhkan</option>
                          <option value="revoke">Cabut permanen</option>
                        </select>
                      </div>
                      <div>
                        <label className="label" htmlFor={`reason-${license.id}`}>
                          Alasan (wajib)
                        </label>
                        <input
                          id={`reason-${license.id}`}
                          name="reason"
                          type="text"
                          required
                          minLength={3}
                          placeholder="Alasan tindakan admin"
                          className="input"
                        />
                      </div>
                    </div>
                  </ActionForm>
                </details>
              ) : null}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
