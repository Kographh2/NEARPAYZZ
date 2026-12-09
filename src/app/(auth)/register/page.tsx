import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth";
import { RegisterForm } from "./register-form";

export const metadata = { title: "Daftar" };

export default async function RegisterPage() {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  return (
    <>
      <div className="mb-6">
        <p className="eyebrow mb-2">Akun baru</p>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Buat akun NearPay
        </h1>
        <p className="mt-1.5 text-sm text-zinc-400">
          Setelah mendaftar, aktifkan lisensi untuk membuka dashboard developer.
        </p>
      </div>

      <RegisterForm />

      <p className="mt-6 text-center text-sm text-zinc-500">
        Sudah punya akun?{" "}
        <Link href="/login" className="link">
          Masuk
        </Link>
      </p>
    </>
  );
}
