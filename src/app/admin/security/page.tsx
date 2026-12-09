import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import {
  isTotpAssuranceFresh,
  requireAdminRoleOnly,
} from "@/server/auth";
import { getAdminSecurityState } from "@/server/services/admin-security";
import { ADMIN_ASSURANCE_MINUTES } from "@/lib/constants";
import { Alert } from "@/components/alert";
import { PageHeader } from "@/components/page-header";
import { TotpEnrollmentPanel } from "./security-forms";
import { formatDateTime } from "@/shared";

export const metadata = { title: "Keamanan admin" };

export default async function AdminSecurityPage({
  searchParams,
}: {
  searchParams: Promise<{ verify?: string }>;
}) {
  const admin = await requireAdminRoleOnly();
  const state = await getAdminSecurityState(admin.id);
  const fresh = isTotpAssuranceFresh(admin.totpVerifiedAt);
  const query = await searchParams;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        eyebrow="Super Admin"
        title="Keamanan akun"
        description={`Area admin dilindungi TOTP dengan masa verifikasi ${ADMIN_ASSURANCE_MINUTES} menit.`}
        action={
          fresh ? (
            <Link href="/admin" className="btn-secondary">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Kembali ke admin
            </Link>
          ) : undefined
        }
      />

      {query.verify ? (
        <Alert variant="warning" title="Verifikasi diperlukan">
          Sesi admin perlu diverifikasi ulang sebelum mengakses data sensitif.
        </Alert>
      ) : null}

      {fresh ? (
        <Alert variant="success" title="Sesi admin terverifikasi">
          Verifikasi terakhir {formatDateTime(admin.totpVerifiedAt)}. Akses berlaku
          selama {ADMIN_ASSURANCE_MINUTES} menit sejak verifikasi.
        </Alert>
      ) : null}

      <section className="card p-6">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white">
            {state.enrolled ? "Verifikasi TOTP" : "Aktivasi TOTP"}
          </h2>
        </div>
        <div className="mt-2 grid gap-2 text-xs text-zinc-500 sm:grid-cols-3">
          <p>Status: {state.enrolled ? "Aktif" : "Belum aktif"}</p>
          <p>Diaktifkan: {formatDateTime(state.enabledAt)}</p>
          <p>Recovery codes tersisa: {state.recoveryCodesRemaining}</p>
        </div>
        <div className="mt-5 border-t border-white/[0.07] pt-5">
          <TotpEnrollmentPanel enrolled={state.enrolled} />
        </div>
      </section>

      <section className="card p-6">
        <h2 className="text-sm font-semibold text-white">Catatan keamanan</h2>
        <ul className="mt-3 space-y-2 text-xs leading-relaxed text-zinc-500">
          <li>Jangan menyimpan recovery code di tempat yang dapat diakses publik.</li>
          <li>
            Semua tindakan admin sensitif dicatat di audit log: suspend/revoke lisensi,
            penarikan, paket, dan broadcast.
          </li>
          <li>
            Kode TOTP tidak dapat dipakai dua kali (replay protection). Gunakan waktu
            perangkat yang akurat.
          </li>
          <li>
            Jika perangkat hilang, gunakan recovery code sekali pakai, lalu segera
            tinjau aktivitas admin.
          </li>
        </ul>
      </section>
    </div>
  );
}
