import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth";
import { Alert } from "@/components/alert";
import { LoginForm } from "./login-form";

export const metadata = { title: "Masuk" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reset?: string }>;
}) {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");
  const params = await searchParams;

  return (
    <>
      <div className="mb-6">
        <p className="eyebrow mb-2">Selamat datang kembali</p>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Masuk ke NearPay
        </h1>
        <p className="mt-1.5 text-sm text-zinc-400">
          Kelola transaksi, wallet, dan lisensi dari satu tempat.
        </p>
      </div>

      {params.reset ? (
        <Alert variant="success" className="mb-5">
          Kata sandi berhasil diperbarui. Silakan masuk kembali.
        </Alert>
      ) : null}

      <LoginForm next={params.next} />

      <p className="mt-6 text-center text-sm text-zinc-500">
        Belum punya akun?{" "}
        <Link href="/register" className="link">
          Daftar
        </Link>
      </p>
    </>
  );
}
