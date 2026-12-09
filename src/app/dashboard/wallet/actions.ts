"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import { checkRateLimit } from "@/server/rate-limit";
import { createWithdrawal } from "@/server/services/wallet";
import type { ActionResult } from "@/lib/action-result";

export async function createWithdrawalAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const user = await requireUser();

  const limit = checkRateLimit(`withdrawal:${user.id}`, 3, 5 * 60 * 1000);
  if (!limit.allowed) {
    return {
      ok: false,
      error: "Terlalu banyak permintaan penarikan. Tunggu beberapa menit lalu coba lagi.",
    };
  }

  const rawAmount = String(formData.get("amount") ?? "").replace(/[^\d]/g, "");
  const amount = Number(rawAmount);
  if (!rawAmount || !Number.isFinite(amount)) {
    return { ok: false, error: "Nominal penarikan tidak valid." };
  }

  const result = await createWithdrawal({
    userId: user.id,
    amountIdr: amount,
    destination: {
      bankName: String(formData.get("bankName") ?? ""),
      accountNumber: String(formData.get("accountNumber") ?? ""),
      accountName: String(formData.get("accountName") ?? ""),
    },
  });

  revalidatePath("/dashboard/wallet");
  revalidatePath("/dashboard");

  if (!result.ok) return { ok: false, error: result.error };
  return {
    ok: true,
    message:
      "Permintaan penarikan dibuat. Saldo direservasi dan akan diproses admin NearPay.",
  };
}
