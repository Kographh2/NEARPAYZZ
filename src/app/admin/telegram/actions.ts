"use server";

import { revalidatePath } from "next/cache";
import { getRequestMeta, requireAdminAssured } from "@/server/auth";
import { recordAudit } from "@/server/audit";
import { config } from "@/server/config";
import type { ActionResult } from "@/lib/action-result";

export async function setTelegramWebhookAction(
  _prev: ActionResult,
  _formData: FormData,
): Promise<ActionResult> {
  void _prev;
  void _formData;
  const admin = await requireAdminAssured();
  const { botToken, webhookSecret } = config.telegram;

  if (!botToken) {
    return { ok: false, error: "TELEGRAM_BOT_TOKEN belum diisi di environment." };
  }
  if (!webhookSecret) {
    return { ok: false, error: "TELEGRAM_WEBHOOK_SECRET belum diisi di environment." };
  }
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(webhookSecret)) {
    return {
      ok: false,
      error:
        "TELEGRAM_WEBHOOK_SECRET tidak valid. Gunakan 1-256 karakter: huruf, angka, underscore, atau minus.",
    };
  }

  let webhookUrl: string;
  try {
    const url = new URL("/v1/webhooks/telegram", config.apiUrl);
    if (url.protocol !== "https:" && config.isProd) {
      return {
        ok: false,
        error: "NEXT_PUBLIC_API_URL harus HTTPS di production.",
      };
    }
    webhookUrl = url.toString();
  } catch {
    return { ok: false, error: "NEXT_PUBLIC_API_URL tidak valid." };
  }

  let response: Response;
  try {
    response = await fetch(`https://api.telegram.org/bot${botToken}/setWebhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: webhookUrl, secret_token: webhookSecret }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return {
      ok: false,
      error: "Tidak dapat menghubungi Telegram. Periksa koneksi server lalu coba lagi.",
    };
  }

  const payload = (await response.json().catch(() => null)) as {
    ok?: boolean;
    description?: string;
  } | null;

  if (!response.ok || !payload?.ok) {
    return {
      ok: false,
      error: payload?.description
        ? `Telegram menolak webhook: ${payload.description}`
        : `Telegram menolak webhook (HTTP ${response.status}).`,
    };
  }

  const { ip } = await getRequestMeta();
  await recordAudit({
    actorId: admin.id,
    action: "telegram.webhook_set",
    targetType: "telegram_bot",
    targetId: null,
    metadata: { url: webhookUrl },
    ip,
  });
  revalidatePath("/admin/telegram");
  return { ok: true, message: `Webhook Telegram aktif: ${webhookUrl}` };
}
