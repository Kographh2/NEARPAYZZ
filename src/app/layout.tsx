import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "NearPay — Payments. Closer.",
    template: "%s — NearPay",
  },
  description:
    "NearPay adalah platform pembayaran dan API QRIS untuk developer: lisensi, dashboard transaksi, wallet ledger, webhook, dan notifikasi Telegram.",
  applicationName: "NearPay",
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" className="dark">
      <body>{children}</body>
    </html>
  );
}
