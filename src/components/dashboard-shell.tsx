import Link from "next/link";
import { ArrowLeft, LifeBuoy, LogOut, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/logo";
import { NavLinks } from "@/components/nav-links";
import { logoutAction } from "@/app/auth-actions";
import { config } from "@/server/config";
import { formatDate } from "@/shared";

export interface ShellUser {
  id: string;
  email: string;
  displayName: string | null;
  role: "user" | "super_admin";
}

export interface ShellLicense {
  locked: boolean;
  planName: string | null;
  expiresAt: string | null;
  isLifetime: boolean;
  reason: string | null;
}

export function DashboardShell({
  user,
  license,
  variant,
  children,
}: {
  user: ShellUser;
  license?: ShellLicense | null;
  variant: "user" | "admin";
  children: React.ReactNode;
}) {
  const supportText = encodeURIComponent(
    `Halo ${config.support.displayName}, saya butuh bantuan NearPay.\nEmail: ${user.email}\nUser ID: ${user.id}\nKendala: `,
  );
  const supportUrl = `https://wa.me/${config.support.whatsappNumber}?text=${supportText}`;
  const displayName = user.displayName || user.email.split("@")[0];

  const licenseCard = (() => {
    if (!license) return null;
    if (license.locked) {
      return (
        <div className="rounded-md border border-amber-500/20 bg-amber-500/[0.07] p-3">
          <p className="text-xs font-semibold text-amber-200">Lisensi belum aktif</p>
          <p className="mt-1 text-[11px] leading-relaxed text-amber-100/70">
            {license.reason === "suspended"
              ? "Lisensi sedang ditangguhkan."
              : license.reason === "revoked"
                ? "Lisensi telah dicabut."
                : "Aktifkan lisensi untuk membuka dashboard."}
          </p>
          <Link
            href="/price"
            className="mt-2.5 inline-flex text-xs font-semibold text-amber-200 underline-offset-4 hover:underline"
          >
            Lihat paket lisensi
          </Link>
        </div>
      );
    }
    return (
      <div className="rounded-md border border-emerald-500/20 bg-emerald-500/[0.06] p-3">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          {license.planName ?? "Lisensi aktif"}
        </p>
        <p className="mt-1 text-[11px] text-emerald-100/70">
          {license.isLifetime || !license.expiresAt
            ? "Berlaku selamanya"
            : `Aktif sampai ${formatDate(license.expiresAt)}`}
        </p>
      </div>
    );
  })();

  return (
    <div className="min-h-screen bg-[#0B0B0F]">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-white/[0.07] bg-[#0B0B0F] px-4 py-5 lg:flex">
        <Link href={variant === "admin" ? "/admin" : "/dashboard"} className="px-2">
          <Logo tagline />
        </Link>

        {variant === "admin" ? (
          <div className="mt-5 flex items-center gap-2 rounded-md border border-[#6C3BFF]/25 bg-[#6C3BFF]/10 px-3 py-2 text-xs font-semibold text-[#C4B5FD]">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Super Admin
          </div>
        ) : null}

        <div className="mt-6 flex-1 overflow-y-auto">
          <NavLinks variant={variant} layout="sidebar" />
        </div>

        {variant === "user" ? <div className="mb-3">{licenseCard}</div> : null}

        <div className="mb-3">
          <a
            href={supportUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="nav-link"
          >
            <LifeBuoy className="h-4 w-4" aria-hidden="true" />
            Bantuan WhatsApp
          </a>
        </div>

        {variant === "admin" ? (
          <Link href="/dashboard" className="nav-link mb-3">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Dashboard user
          </Link>
        ) : null}

        <div className="border-t border-white/[0.07] pt-3">
          <div className="px-2">
            <p className="truncate text-sm font-semibold text-white">{displayName}</p>
            <p className="truncate text-xs text-zinc-500">{user.email}</p>
          </div>
          <form action={logoutAction} className="mt-2">
            <button
              type="submit"
              className="nav-link w-full text-zinc-500 hover:text-red-300"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Keluar
            </button>
          </form>
        </div>
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#0B0B0F]/90 backdrop-blur lg:hidden">
          <div className="flex items-center justify-between px-4 py-3">
            <Link href={variant === "admin" ? "/admin" : "/dashboard"}>
              <Logo />
            </Link>
            <div className="flex items-center gap-2">
              {variant === "admin" ? (
                <span className="badge border-[#6C3BFF]/30 bg-[#6C3BFF]/10 text-[#C4B5FD]">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Admin
                </span>
              ) : null}
              <form action={logoutAction}>
                <button
                  type="submit"
                  className="btn-ghost btn-sm"
                  aria-label="Keluar"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>
            </div>
          </div>
          <div className="px-3 pb-2">
            <NavLinks variant={variant} layout="mobile" />
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
          <footer className="mt-12 flex flex-col gap-2 border-t border-white/[0.06] pt-5 text-xs text-zinc-600 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                NearPay <span className="text-[#A855F7]">Payments. Closer.</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[#A855F7]" aria-hidden="true" />
                QRIS via BinderPay
              </span>
            </p>
            <p>
              Butuh bantuan?{" "}
              <a
                href={supportUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="text-zinc-400 underline-offset-4 hover:text-white hover:underline"
              >
                WhatsApp {config.support.displayName}
              </a>
            </p>
          </footer>
        </main>
      </div>
    </div>
  );
}
