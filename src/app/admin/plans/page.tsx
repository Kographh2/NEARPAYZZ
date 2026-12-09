import { BadgeCheck, Plus } from "lucide-react";
import { requireAdminAssured } from "@/server/auth";
import { listAllPlans, type LicensePlan } from "@/server/services/licenses";
import { PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/action-form";
import { StatusBadge } from "@/components/status-badge";
import { createPlanAction, updatePlanAction } from "../actions";
import { formatIDR } from "@/shared";

export const metadata = { title: "Paket lisensi" };

const FEATURES = [
  { key: "api", label: "Akses API QRIS" },
  { key: "webhooks", label: "Webhook" },
  { key: "transactions", label: "Dashboard transaksi" },
  { key: "support", label: "Dukungan prioritas" },
] as const;

export default async function AdminPlansPage() {
  await requireAdminAssured();
  const plans = await listAllPlans();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Super Admin"
        title="Paket lisensi"
        description="Atur harga, durasi, fitur, dan status paket yang tampil di halaman harga."
      />

      <section className="card p-5">
        <div className="flex items-center gap-2">
          <Plus className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white">Tambah paket</h2>
        </div>
        <ActionForm
          action={createPlanAction}
          submitLabel="Buat paket"
          pendingLabel="Membuat..."
          buttonClassName="btn-primary"
          className="mt-4"
        >
          <PlanFields />
        </ActionForm>
      </section>

      <div className="space-y-4">
        {plans.map((plan) => (
          <section key={plan.id} className="card p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <BadgeCheck className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-white">{plan.name}</h3>
                  <StatusBadge
                    status={plan.is_active ? "active" : "expired"}
                    label={plan.is_active ? "Aktif" : "Nonaktif"}
                  />
                </div>
                <p className="mt-1 text-xs text-zinc-500">
                  {formatIDR(plan.price_idr)} ·{" "}
                  {plan.duration_type === "lifetime"
                    ? "Lifetime"
                    : `${plan.duration_days} hari`}{" "}
                  · urutan {plan.sort_order}
                </p>
                {plan.description ? (
                  <p className="mt-1 max-w-xl text-xs text-zinc-600">{plan.description}</p>
                ) : null}
              </div>
            </div>

            <details className="mt-4 border-t border-white/[0.07] pt-4">
              <summary className="cursor-pointer text-xs font-medium text-zinc-400 hover:text-white">
                Edit paket
              </summary>
              <ActionForm
                action={updatePlanAction}
                submitLabel="Simpan perubahan"
                pendingLabel="Menyimpan..."
                buttonClassName="btn-secondary"
                hidden={{ planId: plan.id }}
                className="mt-4"
              >
                <PlanFields plan={plan} />
              </ActionForm>
            </details>
          </section>
        ))}
        {plans.length === 0 ? (
          <p className="card p-5 text-sm text-zinc-500">Belum ada paket lisensi.</p>
        ) : null}
      </div>
    </div>
  );
}

function PlanFields({ plan }: { plan?: LicensePlan }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={plan ? `name-${plan.id}` : "name"}>
            Nama paket
          </label>
          <input
            id={plan ? `name-${plan.id}` : "name"}
            name="name"
            type="text"
            required
            minLength={2}
            maxLength={60}
            defaultValue={plan?.name ?? ""}
            className="input"
          />
        </div>
        <div>
          <label className="label" htmlFor={plan ? `price-${plan.id}` : "price"}>
            Harga (IDR)
          </label>
          <input
            id={plan ? `price-${plan.id}` : "price"}
            name="priceIdr"
            type="number"
            required
            min={0}
            step={1}
            defaultValue={plan?.price_idr ?? 0}
            className="input tabular-nums"
          />
        </div>
      </div>

      <div>
        <label className="label" htmlFor={plan ? `desc-${plan.id}` : "desc"}>
          Deskripsi
        </label>
        <textarea
          id={plan ? `desc-${plan.id}` : "desc"}
          name="description"
          rows={2}
          maxLength={300}
          defaultValue={plan?.description ?? ""}
          className="input resize-y"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor={plan ? `duration-${plan.id}` : "duration"}>
            Tipe durasi
          </label>
          <select
            id={plan ? `duration-${plan.id}` : "duration"}
            name="durationType"
            defaultValue={plan?.duration_type ?? "days"}
            className="input"
          >
            <option value="days">Hari</option>
            <option value="lifetime">Lifetime</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor={plan ? `days-${plan.id}` : "days"}>
            Durasi hari
          </label>
          <input
            id={plan ? `days-${plan.id}` : "days"}
            name="durationDays"
            type="number"
            min={1}
            step={1}
            defaultValue={plan?.duration_days ?? 30}
            className="input tabular-nums"
          />
        </div>
        <div>
          <label className="label" htmlFor={plan ? `sort-${plan.id}` : "sort"}>
            Urutan tampil
          </label>
          <input
            id={plan ? `sort-${plan.id}` : "sort"}
            name="sortOrder"
            type="number"
            required
            step={1}
            defaultValue={plan?.sort_order ?? 0}
            className="input tabular-nums"
          />
        </div>
      </div>

      <fieldset>
        <legend className="label">Fitur</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {FEATURES.map((feature) => (
            <label
              key={feature.key}
              className="flex items-center gap-2 rounded-md border border-white/10 bg-[#0B0B0F] px-3 py-2 text-xs text-zinc-300"
            >
              <input
                type="checkbox"
                name={`feature_${feature.key}`}
                defaultChecked={Boolean(plan?.feature_flags[feature.key])}
                className="h-3.5 w-3.5 accent-[#6C3BFF]"
              />
              {feature.label}
            </label>
          ))}
        </div>
      </fieldset>

      <label className="flex items-center gap-2 text-sm text-zinc-300">
        <input
          type="checkbox"
          name="isActive"
          defaultChecked={plan ? plan.is_active === 1 : true}
          className="h-4 w-4 accent-[#6C3BFF]"
        />
        Tampilkan dan izinkan pembelian paket ini
      </label>
    </div>
  );
}
