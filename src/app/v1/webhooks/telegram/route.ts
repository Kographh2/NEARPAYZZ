import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/server/db";
import { nowIso, timingSafeEqualString } from "@/server/crypto";
import { config } from "@/server/config";
import { checkRateLimit } from "@/server/rate-limit";
import { getLicenseState } from "@/server/services/licenses";
import {
  formatBotAccountSummary,
  formatBotMutations,
  formatBotTransactions,
  formatBotUsage,
  getBotSetting,
  getTelegramUser,
  linkTelegramIdentity,
  queueTelegramMessage,
  recordIncomingTelegramMessage,
  sendTelegramMessage,
  unlinkTelegram,
} from "@/server/services/telegram";
import { getWalletBalance } from "@/server/services/wallet";
import { formatIDR } from "@/shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const updateSchema = z
  .object({
    update_id: z.union([z.number(), z.string()]),
    message: z
      .object({
        text: z.string().optional(),
        from: z
          .object({
            id: z.union([z.number(), z.string()]),
            username: z.string().nullish(),
            is_bot: z.boolean().optional(),
          })
          .passthrough()
          .optional(),
        chat: z
          .object({ id: z.union([z.number(), z.string()]) })
          .passthrough()
          .optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

async function reply(chatId: string, text: string): Promise<void> {
  const body = text.slice(0, 4000);
  const sent = await sendTelegramMessage(chatId, body);
  if (!sent) {
    await queueTelegramMessage({
      telegramUserId: chatId,
      text: body,
      messageType: "reply",
    });
  }
}

async function licenseSummary(userId: string): Promise<string> {
  const state = await getLicenseState(userId);
  if (state.locked) {
    if (state.reason === "suspended") return "Lisensi: ditangguhkan admin.";
    if (state.reason === "revoked") return "Lisensi: dicabut.";
    if (state.reason === "expired") return "Lisensi: kedaluwarsa. Perpanjang dari dashboard.";
    return "Lisensi: belum aktif.";
  }
  return state.isLifetime
    ? `Lisensi: ${state.planName ?? "-"} (lifetime)`
    : `Lisensi: ${state.planName ?? "-"} sampai ${state.expiresAt ?? "-"}`;
}

export async function POST(request: Request) {
  const expectedSecret = config.telegram.webhookSecret;
  const providedSecret =
    request.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (expectedSecret) {
    if (!timingSafeEqualString(providedSecret, expectedSecret)) {
      return NextResponse.json({ ok: false, error: "invalid secret" }, { status: 401 });
    }
  } else if (config.isProd) {
    return NextResponse.json(
      { ok: false, error: "telegram webhook secret not configured" },
      { status: 503 },
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid json" }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ ok: true });

  const update = parsed.data;
  const updateId = String(update.update_id);
  const db = await getDb();
  const inserted = await db.run(
    "INSERT INTO telegram_updates (update_id, created_at) VALUES (?, ?) ON CONFLICT(update_id) DO NOTHING",
    [updateId, nowIso()],
  );
  if (inserted === 0) {
    return NextResponse.json({ ok: true });
  }

  const message = update.message;
  const fromId = message?.from?.id != null ? String(message.from.id) : "";
  const chatId =
    message?.chat?.id != null ? String(message.chat.id) : fromId;
  const text = message?.text?.trim() ?? "";

  if (!fromId || !chatId || !text || message?.from?.is_bot) {
    return NextResponse.json({ ok: true });
  }

  const limit = checkRateLimit(`telegram:${fromId}`, 30, 60_000);
  if (!limit.allowed) return NextResponse.json({ ok: true });

  await recordIncomingTelegramMessage({
    telegramUserId: fromId,
    command: text.slice(0, 64),
  });

  const [rawCommand, ...args] = text.split(/\s+/);
  const command = (rawCommand.split("@")[0] ?? "").toLowerCase();
  const username = message?.from?.username ?? null;

  try {
    if (command === "/start" && args.length > 0) {
      const result = await linkTelegramIdentity({
        telegramUserId: fromId,
        username,
        code: args.join(""),
      });
      if (!result.ok) {
        await reply(chatId, result.error);
      } else {
        await reply(
          chatId,
          `Akun NearPay berhasil terhubung.\n\n${await formatBotAccountSummary(result.userId)}`,
        );
      }
      return NextResponse.json({ ok: true });
    }

    if (command === "/help") {
      await reply(chatId, await getBotSetting("help_text"));
      return NextResponse.json({ ok: true });
    }

    const telegramUser = await getTelegramUser(fromId);
    const userId = telegramUser?.user_id ?? null;

    if (command === "/start") {
      if (userId) {
        await reply(
          chatId,
          `${await getBotSetting("welcome_text")}\n\n${await formatBotAccountSummary(userId)}`,
        );
      } else {
        await reply(
          chatId,
          `${await getBotSetting("welcome_text")}\n\nBuka ${config.appUrl}/dashboard/settings untuk membuat kode tautan, lalu kirim /start KODE ke bot ini.`,
        );
      }
      return NextResponse.json({ ok: true });
    }

    if (!userId) {
      await reply(
        chatId,
        "Akun Telegram ini belum terhubung. Buka dashboard NearPay → Pengaturan untuk menautkan akun.",
      );
      return NextResponse.json({ ok: true });
    }

    switch (command) {
      case "/balance":
        await reply(chatId, `Saldo wallet: ${formatIDR(await getWalletBalance(userId))}`);
        break;
      case "/mutation":
        await reply(chatId, await formatBotMutations(userId));
        break;
      case "/transactions":
        await reply(chatId, await formatBotTransactions(userId));
        break;
      case "/license":
        await reply(chatId, await licenseSummary(userId));
        break;
      case "/usage":
        await reply(chatId, await formatBotUsage(userId));
        break;
      case "/unlink":
        await unlinkTelegram(userId);
        await reply(chatId, "Akun Telegram diputuskan dari NearPay.");
        break;
      default:
        await reply(chatId, await getBotSetting("help_text"));
        break;
    }
  } catch (error) {
    console.error(
      "[telegram webhook]",
      error instanceof Error ? error.message : "unknown error",
    );
  }

  return NextResponse.json({ ok: true });
}
