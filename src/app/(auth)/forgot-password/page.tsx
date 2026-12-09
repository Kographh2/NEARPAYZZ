import Link from "next/link";
import { redirect } from "next/navigation";
import { KeyRound } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import { getCurrentUser } from "@/server/auth";
import { config } from "@/server/config";
import { forgotPasswordAction } from "@/app/auth-actions";

export const metadata = { title: "Lupa kata sandi" };

export default async function ForgotPasswordPage() {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  return (
    <>
      <div className="mb-6">
        <p className="eyebrow mb-2">Pemulihan akun</p>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Lupa kata sandi
        </h1>
        <p className="mt-1.5 text-sm text-zinc-400">
          Masukkan email akun. Kami akan membuat tautan reset yang berlaku 30 menit.
        </p>
      </div>

      <ActionForm
        action={forgotPasswordAction}
        submitLabel="Kirim tautan reset"
        pendingLabel="Memproses..."
        icon={<KeyRound className="h-4 w-4" aria-hidden="true" />}
      >
        <div>
          <label htmlFor="email" className="label">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="nama@email.com"
            className="input whitespace-pre-wrap break-all"
          />
        </div>
      </ActionForm>

      {config.isDev ? (
        <p className="mt-4 text-xs leading-relaxed text-zinc-500">
          Mode development: tautan reset ditampilkan langsung karena layanan email
          belum dikonfigurasi. Di production, integrasi email wajib diselesaikan
          sebelum rilis.
        </p>
      ) : null}

      <p className="mt-6 text-center text-sm text-zinc-500">
        Ingat kata sandi?{" "}
        <Link href="/login" className="link">
          Kembali masuk
        </Link>
      </p>
    </>
  );
}
