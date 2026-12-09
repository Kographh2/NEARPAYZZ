"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  BookOpen,
  Boxes,
  BadgeCheck,
  LayoutDashboard,
  LifeBuoy,
  MessageCircle,
  Settings,
  Wallet,
} from "lucide-react";

const USER_LINKS = [
  { href: "/dashboard", label: "Ringkasan", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/transactions", label: "Transaksi", icon: ArrowLeftRight },
  { href: "/dashboard/wallet", label: "Wallet", icon: Wallet },
  { href: "/dashboard/project", label: "Project & API", icon: Boxes },
  { href: "/price", label: "Lisensi", icon: BadgeCheck },
  { href: "/docs", label: "Dokumentasi", icon: BookOpen },
  { href: "/dashboard/settings", label: "Pengaturan", icon: Settings },
  { href: "/support", label: "Dukungan", icon: MessageCircle },
];

const ADMIN_LINKS = [
  { href: "/admin", label: "Ringkasan", icon: LayoutDashboard, exact: true },
  { href: "/admin/plans", label: "Paket lisensi", icon: BadgeCheck },
  { href: "/admin/licenses", label: "Lisensi", icon: BookOpen },
  { href: "/admin/payments", label: "Pembayaran", icon: ArrowLeftRight },
  { href: "/admin/withdrawals", label: "Penarikan", icon: Wallet },
  { href: "/admin/telegram", label: "Telegram", icon: MessageCircle },
  { href: "/admin/support", label: "Dukungan", icon: LifeBuoy },
  { href: "/admin/audit", label: "Audit log", icon: BookOpen },
  { href: "/admin/security", label: "Keamanan", icon: Settings },
];

export function NavLinks({
  variant = "user",
  layout = "sidebar",
}: {
  variant?: "user" | "admin";
  layout?: "sidebar" | "mobile";
}) {
  const pathname = usePathname();
  const links = variant === "admin" ? ADMIN_LINKS : USER_LINKS;

  return (
    <nav
      className={
        layout === "sidebar"
          ? "flex flex-col gap-1"
          : "flex gap-1 overflow-x-auto pb-1"
      }
      aria-label="Navigasi utama"
    >
      {links.map((link) => {
        const active = link.exact
          ? pathname === link.href
          : pathname.startsWith(link.href);
        const Icon = link.icon;
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={
              layout === "sidebar"
                ? `nav-link ${active ? "nav-link-active" : ""}`
                : `flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-xs font-medium ${
                    active
                      ? "bg-[#6C3BFF]/15 text-white"
                      : "text-zinc-400 hover:bg-white/5 hover:text-white"
                  }`
            }
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
