"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import { checkRateLimit } from "@/server/rate-limit";
import { createLicenseOrder } from "@/server/services/licenses";

export async function createLicenseOrderAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const planId = typeof formData.get("planId") === "string" ? String(formData.get("planId")) : "";

  const limit = checkRateLimit(`license-order:${user.id}`, 5, 60 * 1000);
  if (!limit.allowed) {
    redirect("/price?error=Sedang+ada+permintaan+lain.+Tunggu+sebentar+lalu+coba+lagi.");
  }
  if (!planId) {
    redirect("/price?error=Paket+lisensi+tidak+valid.");
  }

  const result = await createLicenseOrder({
    userId: user.id,
    planId,
    channel: "web",
  }).catch((error) => {
    console.error(
      "[price] gagal membuat order lisensi:",
      error instanceof Error ? error.message : error,
    );
    return null;
  });

  if (!result) {
    redirect(
      `/price?error=${encodeURIComponent(
        "Gagal membuat order lisensi. Coba lagi beberapa saat.",
      )}`,
    );
  }
  if (!result.ok) {
    redirect(`/price?error=${encodeURIComponent(result.error)}`);
  }

  revalidatePath("/price");
  revalidatePath("/dashboard");
  redirect(`/checkout/${result.orderId}`);
}
