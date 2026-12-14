import Link from "next/link";
import { BadgeCheck, LockKeyhole, ShieldCheck } from "lucide-react";
import type { LicenseState } from "@/server/services/licenses";

export function LicenseGate({
  license,
  description = "Aktifkan lisensi NearPay untuk membuka transaksi QRIS, project, dan API key.",
}: {
  license: LicenseState;
  description?: string;
}) {
  if (!license.locked) return null;
  const blocked = license.reason === "suspended" || license.reason === "revoked";
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-md border border-[#6C3BFF]/30 bg-[#6C3BFF]/10 text-[#C4B5FD]">
        <LockKeyhole className="h-5 w-5" aria-hidden="true" />
      </span>
      <h2 className="mt-4 text-lg font-bold text-white">Fitur terkunci</h2>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-zinc-400">
        {blocked
          ? license.reason === "suspended"
            ? "Lisensi akun sedang ditangguhkan oleh admin. Hubungi dukungan NearPay untuk klarifikasi."
            : "Lisensi akun telah dicabut. Hubungi dukungan NearPay jika kamu membutuhkan bantuan."
          : description}
      </p>
      {blocked ? (
        <Link href="/support" className="btn-secondary mt-5">
          Hubungi dukungan
        </Link>
      ) : (
        <Link href="/price" className="btn-primary mt-5">
          <BadgeCheck className="h-4 w-4" aria-hidden="true" />
          Lihat paket lisensi
        </Link>
      )}
      <p className="mt-4 inline-flex items-center gap-1.5 text-[11px] text-zinc-500">
        <ShieldCheck className="h-3.5 w-3.5 text-[#A855F7]" aria-hidden="true" />
        Pembayaran lisensi diproses oleh BinderPay.
      </p>
    </div>
  );
}
