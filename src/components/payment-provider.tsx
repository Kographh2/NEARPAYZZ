import { FlaskConical, ShieldAlert, ShieldCheck } from "lucide-react";
import { getBinderPayConfig } from "@/server/config";

export function BinderPayBadge({ className = "" }: { className?: string }) {
  const payment = getBinderPayConfig();

  if (payment.simulator) {
    return (
      <span
        className={`badge border-amber-500/25 bg-amber-500/10 text-amber-200 ${className}`}
      >
        <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
        BinderPay simulator
      </span>
    );
  }

  if (payment.mode === "live" && payment.readyForLive) {
    return (
      <span
        className={`badge border-[#6C3BFF]/30 bg-[#6C3BFF]/10 text-[#D8B4FE] ${className}`}
      >
        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
        BinderPay live
      </span>
    );
  }

  return (
    <span
      className={`badge border-amber-500/25 bg-amber-500/10 text-amber-200 ${className}`}
    >
      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
      BinderPay belum siap
    </span>
  );
}

export function PaymentProviderNotice({ className = "" }: { className?: string }) {
  const payment = getBinderPayConfig();
  const live = payment.mode === "live" && payment.readyForLive;
  const simulator = payment.mode === "simulator";

  return (
    <div
      className={`flex flex-col gap-3 rounded-lg border border-[#6C3BFF]/20 bg-[#6C3BFF]/[0.06] p-4 sm:flex-row sm:items-start ${className}`}
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#6C3BFF]/25 bg-[#6C3BFF]/10 text-[#C4B5FD]">
        {live ? (
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
        ) : simulator ? (
          <FlaskConical className="h-4 w-4" aria-hidden="true" />
        ) : (
          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-white">
          {live
            ? "Pembayaran QRIS diproses oleh BinderPay"
            : simulator
              ? "Pembayaran QRIS memakai mode simulator"
              : "Pembayaran QRIS belum aktif"}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-zinc-400">
          {live
            ? "QRIS dibuat di server NearPay melalui BinderPay. Status lunas hanya berubah setelah callback atau query provider terverifikasi, bukan dari klik di browser."
            : simulator
              ? "QR dibuat secara lokal untuk pengembangan. Tidak ada uang nyata yang berpindah pada mode ini."
              : "Konfigurasi BinderPay belum siap. Hubungi admin NearPay sebelum mencoba membayar."}
        </p>
      </div>
      <BinderPayBadge />
    </div>
  );
}
