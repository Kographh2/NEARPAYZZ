import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Check,
  CircleDollarSign,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { requireUser } from "@/server/auth";
import {
  daysRemainingLabel,
  getLicenseState,
  getPendingLicenseOrder,
  listActivePlans,
} from "@/server/services/licenses";
import { Alert } from "@/components/alert";
import { PageHeader } from "@/components/page-header";
import { PaymentProviderNotice } from "@/components/payment-provider";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState } from "@/components/empty-state";
import { SubmitButton } from "@/components/submit-button";
import { createLicenseOrderAction } from "./actions";
import { featureFlagLabels, formatDate, formatIDR } from "@/shared";

export const metadata = { title: "Harga lisensi" };

export default async function PricePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const license = await getLicenseState(user.id);
  const plans = await listActivePlans();
  const pendingOrder = await getPendingLicenseOrder(user.id);

  const blocked = license.reason === "suspended" || license.reason === "revoked";
  const canPurchase = !blocked && !(license.locked === false && license.isLifetime);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Lisensi NearPay"
        title="Pilih paket lisensi"
        description="Satu lisensi membuka dashboard developer, API QRIS, wallet, webhook, dan dukungan sesuai paket."
        action={
          <Link href="/dashboard" className="btn-secondary">
            Kembali ke dashboard
          </Link>
        }
      />

      {params.error ? <Alert variant="danger">{params.error}</Alert> : null}

      {blocked ? (
        <Alert variant="danger" title="Pembelian dinonaktifkan sementara">
          Akses lisensi akun sedang {license.reason === "suspended" ? "ditangguhkan" : "dicabut"}.
          Hubungi dukungan NearPay sebelum melakukan pembelian baru.
        </Alert>
      ) : null}

      {!license.locked ? (
        <div className="card flex flex-col justify-between gap-4 border-emerald-500/20 bg-emerald-500/[0.04] p-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-md border border-emerald-500/25 bg-emerald-500/10 text-emerald-300">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-white">
                Lisensi {license.planName} aktif
              </p>
              <p className="mt-0.5 text-xs text-emerald-200/80">
                {license.isLifetime || !license.expiresAt
                  ? "Berlaku selamanya."
                  : `Aktif sampai ${formatDate(license.expiresAt)} (${daysRemainingLabel(
                      license.expiresAt,
                    )}).`}
              </p>
            </div>
          </div>
          {license.isLifetime ? (
            <StatusBadge status="active" label="Lifetime" />
          ) : (
            <p className="text-xs text-zinc-500">
              Pembelian berikutnya menambah durasi dari tanggal expired saat ini.
            </p>
          )}
        </div>
      ) : null}

      {pendingOrder ? (
        <Alert variant="info" title="Ada pembayaran tertunda">
          Order {pendingOrder.order_code} sebesar {formatIDR(pendingOrder.amount_idr)}{" "}
          belum diselesaikan.{" "}
          <Link href={`/checkout/${pendingOrder.id}`} className="link">
            Lanjutkan pembayaran
          </Link>
          .
        </Alert>
      ) : null}

      <PaymentProviderNotice />

      {plans.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="Belum ada paket aktif"
          description="Super Admin belum menerbitkan paket lisensi. Silakan hubungi dukungan NearPay."
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          {plans.map((plan, index) => {
            const features = featureFlagLabels(plan.feature_flags);
            const isLifetimePlan = plan.duration_type === "lifetime";
            return (
              <div
                key={plan.id}
                className={`card relative flex flex-col p-6 ${
                  index === 1 ? "border-[#6C3BFF]/40 bg-[#14121D]" : ""
                }`}
              >
                {index === 1 ? (
                  <span className="absolute right-5 top-5 rounded-full border border-[#A855F7]/30 bg-[#6C3BFF]/15 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#D8B4FE]">
                    Direkomendasikan
                  </span>
                ) : null}
                <div className="flex items-center gap-2 text-[#A855F7]">
                  <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                  <span className="text-xs font-semibold uppercase tracking-wider">
                    {isLifetimePlan ? "Lifetime" : `${plan.duration_days} hari`}
                  </span>
                </div>
                <h2 className="mt-3 text-xl font-bold text-white">{plan.name}</h2>
                <p className="mt-1 min-h-[40px] text-sm leading-relaxed text-zinc-400">
                  {plan.description ?? "Akses fitur NearPay sesuai ketentuan paket."}
                </p>
                <p className="mt-4 text-3xl font-extrabold tracking-tight text-white">
                  {formatIDR(plan.price_idr)}
                  <span className="ml-1 text-xs font-medium text-zinc-500">
                    {isLifetimePlan ? "sekali bayar" : "/ periode"}
                  </span>
                </p>

                <ul className="mt-5 flex-1 space-y-2.5 border-t border-white/[0.07] pt-5">
                  {features.length > 0 ? (
                    features.map((feature) => (
                      <li
                        key={feature}
                        className="flex items-start gap-2.5 text-sm text-zinc-300"
                      >
                        <Check
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#A855F7]"
                          aria-hidden="true"
                        />
                        {feature}
                      </li>
                    ))
                  ) : (
                    <li className="flex items-start gap-2.5 text-sm text-zinc-300">
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#A855F7]"
                        aria-hidden="true"
                      />
                      Akses dashboard developer
                    </li>
                  )}
                  <li className="flex items-start gap-2.5 text-sm text-zinc-300">
                    <Check
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#A855F7]"
                      aria-hidden="true"
                    />
                    Aktivasi otomatis setelah pembayaran terverifikasi
                  </li>
                </ul>

                {canPurchase ? (
                  <form action={createLicenseOrderAction} className="mt-6">
                    <input type="hidden" name="planId" value={plan.id} />
                    <SubmitButton
                      className={`w-full ${index === 1 ? "btn-primary" : "btn-secondary"}`}
                      pendingText="Menyiapkan QRIS BinderPay..."
                    >
                      Beli {plan.name}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </SubmitButton>
                    <p className="mt-2 text-center text-[11px] text-zinc-600">
                      QRIS BinderPay · lisensi aktif otomatis
                    </p>
                  </form>
                ) : (
                  <button type="button" disabled className="btn-secondary mt-6 w-full">
                    {license.isLifetime
                      ? "Lifetime sudah aktif"
                      : "Pembelian tidak tersedia"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-3">
        {[
          {
            icon: CircleDollarSign,
            title: "QRIS via BinderPay",
            text: "QRIS dibuat server-side oleh BinderPay. Nominal mengikuti harga paket yang berlaku.",
          },
          {
            icon: ShieldCheck,
            title: "Verifikasi server",
            text: "Lisensi hanya aktif setelah callback atau query pembayaran terverifikasi. Klik tombol tidak pernah dianggap lunas.",
          },
          {
            icon: BadgeCheck,
            title: "Snapshot terkunci",
            text: "Harga dan durasi paket disimpan sebagai snapshot saat order dibuat, sehingga perubahan paket tidak memengaruhi order kamu.",
          },
        ].map((item) => (
          <div key={item.title} className="card p-5">
            <item.icon className="h-5 w-5 text-[#A855F7]" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-white">{item.title}</p>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500">{item.text}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
