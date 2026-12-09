"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import { checkRateLimit } from "@/server/rate-limit";
import { sendSupportMessage } from "@/server/services/support";
import type { ActionResult } from "@/lib/action-result";

export async function sendSupportMessageAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const user = await requireUser();
  const limit = checkRateLimit(`support:${user.id}`, 10, 60 * 1000);
  if (!limit.allowed) {
    return { ok: false, error: "Terlalu banyak pesan. Tunggu sebentar lalu coba lagi." };
  }

  const result = await sendSupportMessage({
    userId: user.id,
    body: String(formData.get("message") ?? ""),
    sender: "user",
  });
  if (!result.ok) return { ok: false, error: result.error };

  revalidatePath("/support");
  return { ok: true, message: "Pesan terkirim ke tim NearPay." };
}
