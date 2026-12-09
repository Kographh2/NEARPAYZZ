import Link from "next/link";
import { KeyRound } from "lucide-react";
import { Alert } from "@/components/alert";
import { ActionForm } from "@/components/action-form";
import { resetPasswordAction } from "@/app/auth-actions";

export const metadata = { title: "Reset kata sandi" };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  const token = params.token ?? "";

  return (
    <>
      <div className="mb-6">
        <p className="eyebrow mb-2">Reset akses</p>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Atur kata sandi baru
        </h1>
        <p className="mt-1.5 text-sm text-zinc-400">
          Gunakan kata sandi minimal 8 karakter dengan huruf dan angka.
        </p>
      </div>

      {!token ? (
        <Alert variant="danger">
          Tautan reset tidak valid. Silakan minta tautan baru dari halaman lupa
          kata sandi.
        </Alert>
      ) : (
        <ActionForm
          action={resetPasswordAction}
          submitLabel="Simpan kata sandi baru"
          pendingLabel="Menyimpan..."
          icon={<KeyRound className="h-4 w-4" aria-hidden="true" />}
          hidden={{ token }}
        >
          <div className="space-y-4">
            <div>
              <label htmlFor="password" className="label">
                Kata sandi baru
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                placeholder="Minimal 8 karakter"
                className="input"
              />
            </div>
            <div>
              <label htmlFor="confirmPassword" className="label">
                Konfirmasi kata sandi
              </label>
              <input
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                placeholder="Ulangi kata sandi baru"
                className="input"
              />
            </div>
          </div>
        </ActionForm>
      )}

      <p className="mt-6 text-center text-sm text-zinc-500">
        <Link href="/login" className="link">
          Kembali ke halaman masuk
        </Link>
      </p>
    </>
  );
}
