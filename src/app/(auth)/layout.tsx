import { CheckCircle2 } from "lucide-react";
import { Logo } from "@/components/logo";

const FEATURES = [
  "Satu API QRIS untuk semua kebutuhan pembayaran.",
  "Dashboard transaksi, wallet, dan webhook developer.",
  "QRIS dan pembayaran lisensi diproses oleh BinderPay.",
  "Lisensi fleksibel dengan aktivasi otomatis.",
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="auth-grid-bg relative hidden flex-col justify-between border-r border-white/[0.06] p-10 lg:flex xl:p-14">
        <Logo tagline />
        <div className="max-w-md">
          <p className="eyebrow mb-4">Platform QRIS developer</p>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight text-white">
            Kelola pembayaran dari satu tempat.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-zinc-400">
            NearPay menghubungkan QRIS, lisensi, wallet ledger, dan webhook dalam
            satu dashboard yang tenang dan cepat.
          </p>
          <ul className="mt-8 space-y-3">
            {FEATURES.map((feature) => (
              <li key={feature} className="flex items-start gap-3 text-sm text-zinc-300">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#A855F7]"
                  aria-hidden="true"
                />
                {feature}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-zinc-600">
          NearPay — Payments. Closer. · nearpay.biz.id
        </p>
      </aside>

      <main className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden">
            <Logo tagline />
          </div>
          <div className="card p-6 sm:p-8">{children}</div>
          <p className="mt-6 text-center text-xs text-zinc-600">
            Butuh bantuan? Hubungi Omzetara | ADMIN via WhatsApp 087789583465.
          </p>
        </div>
      </main>
    </div>
  );
}
