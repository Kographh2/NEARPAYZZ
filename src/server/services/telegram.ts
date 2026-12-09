import { getDb, transaction } from "@/server/db";
import {
  decryptString,
  encryptString,
  generateLinkCode,
  hmacSha256Hex,
  newId,
  normalizeLinkCode,
  nowIso,
} from "@/server/crypto";
import { serverSecret } from "@/server/config";
import { getWalletBalance } from "@/server/services/wallet";
import { getLicenseState } from "@/server/services/licenses";
import { getUserProject, listApiKeys, getApiUsage } from "@/server/services/projects";
import { listUserRecentTransactions } from "@/server/services/transactions";
import { listWalletLedger } from "@/server/services/wallet";
import { config } from "@/server/config";
import { formatIDR } from "@/shared";

const DEFAULT_WELCOME =
  "Selamat datang di NearPay. Hubungkan Telegram dari dashboard untuk melihat saldo, mutasi, transaksi, dan lisensi akunmu.";
const DEFAULT_HELP = [
  "Perintah yang tersedia:",
  "/balance - saldo wallet",
  "/mutation - mutasi wallet terakhir",
  "/transactions - transaksi QRIS terakhir",
  "/license - status lisensi",
  "/usage - ringkasan penggunaan API",
  "/unlink - putuskan akun Telegram",
].join("\n");

function hashLinkCode(code: string): string {
  return hmacSha256Hex(serverSecret("API_KEY_PEPPER"), normalizeLinkCode(code));
}

export async function getBotSetting(
  key: "welcome_text" | "help_text",
): Promise<string> {
  const db = await getDb();
  const row = await db.get<{ encrypted_value: string }>(
    "SELECT encrypted_value FROM telegram_bot_settings WHERE key = ?",
    [key],
  );
  if (!row) return key === "welcome_text" ? DEFAULT_WELCOME : DEFAULT_HELP;
  try {
    return decryptString(row.encrypted_value);
  } catch {
    return key === "welcome_text" ? DEFAULT_WELCOME : DEFAULT_HELP;
  }
}

export async function setBotSetting(
  actorId: string,
  key: "welcome_text" | "help_text",
  value: string,
): Promise<void> {
  const db = await getDb();
  await db.run(
    `INSERT INTO telegram_bot_settings (key, encrypted_value, updated_by, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET encrypted_value = excluded.encrypted_value,
       updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    [key, encryptString(value), actorId, nowIso()],
  );
}

export interface TelegramLinkStatus {
  linked: boolean;
  username: string | null;
  linkedAt: string | null;
  pendingChallenge: { expiresAt: string } | null;
}

export async function getTelegramLinkStatus(
  userId: string,
): Promise<TelegramLinkStatus> {
  const db = await getDb();
  const row = await db.get<{
    username: string | null;
    linked_at: string | null;
    telegram_user_id: string;
  }>(
    "SELECT username, linked_at, telegram_user_id FROM telegram_users WHERE user_id = ?",
    [userId],
  );
  const pending = await db.get<{ expires_at: string }>(
    "SELECT expires_at FROM telegram_verifications WHERE user_id = ? AND consumed_at IS NULL AND expires_at > ? ORDER BY created_at DESC LIMIT 1",
    [userId, nowIso()],
  );
  return {
    linked: Boolean(row),
    username: row?.username ?? null,
    linkedAt: row?.linked_at ?? null,
    pendingChallenge: pending ? { expiresAt: pending.expires_at } : null,
  };
}

export async function createTelegramLinkChallenge(userId: string): Promise<{
  code: string;
  expiresAt: string;
  deepLink: string | null;
}> {
  const db = await getDb();
  const code = generateLinkCode();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  await db.run(
    "UPDATE telegram_verifications SET consumed_at = ? WHERE user_id = ? AND consumed_at IS NULL",
    [nowIso(), userId],
  );
  await db.run(
    "INSERT INTO telegram_verifications (id, user_id, code_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)",
    [newId(), userId, hashLinkCode(code), expiresAt, nowIso()],
  );
  return {
    code,
    expiresAt,
    deepLink:
      config.telegram.botUsername.length > 0
        ? `https://t.me/${config.telegram.botUsername}?start=${encodeURIComponent(code)}`
        : null,
  };
}

export async function unlinkTelegram(userId: string): Promise<void> {
  const db = await getDb();
  await db.run(
    "UPDATE telegram_users SET user_id = NULL, linked_at = NULL WHERE user_id = ?",
    [userId],
  );
}

interface TelegramUserRow {
  id: string;
  telegram_user_id: string;
  user_id: string | null;
  username: string | null;
  linked_at: string | null;
  is_blocked: number;
}

export async function getTelegramUser(
  telegramUserId: string,
): Promise<TelegramUserRow | null> {
  const db = await getDb();
  const row = await db.get<TelegramUserRow>(
    "SELECT * FROM telegram_users WHERE telegram_user_id = ?",
    [telegramUserId],
  );
  return row ?? null;
}

export async function linkTelegramIdentity(input: {
  telegramUserId: string;
  username: string | null;
  code: string;
}): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  try {
    return await transaction(async (db) => {
      const verification = await db.get<{ id: string; user_id: string }>(
        `SELECT * FROM telegram_verifications
         WHERE code_hash = ? AND consumed_at IS NULL AND expires_at > ?
         ORDER BY created_at DESC LIMIT 1`,
        [hashLinkCode(input.code), nowIso()],
      );
      if (!verification) {
        return {
          ok: false as const,
          error:
            "Kode verifikasi tidak valid atau sudah kedaluwarsa. Buat kode baru dari dashboard NearPay.",
        };
      }

      const existing = await db.get<TelegramUserRow>(
        "SELECT * FROM telegram_users WHERE telegram_user_id = ?",
        [input.telegramUserId],
      );
      if (
        existing?.user_id &&
        existing.user_id !== verification.user_id
      ) {
        return {
          ok: false as const,
          error: "Telegram ini sudah terhubung ke akun NearPay lain.",
        };
      }

      await db.run(
        "UPDATE telegram_users SET user_id = NULL, linked_at = NULL WHERE user_id = ? AND telegram_user_id <> ?",
        [verification.user_id, input.telegramUserId],
      );

      const timestamp = nowIso();
      if (existing) {
        await db.run(
          "UPDATE telegram_users SET user_id = ?, username = ?, linked_at = ?, is_blocked = 0 WHERE telegram_user_id = ?",
          [verification.user_id, input.username, timestamp, input.telegramUserId],
        );
      } else {
        await db.run(
          "INSERT INTO telegram_users (id, telegram_user_id, user_id, username, linked_at, is_blocked, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)",
          [
            newId(),
            input.telegramUserId,
            verification.user_id,
            input.username,
            timestamp,
            timestamp,
          ],
        );
      }

      await db.run("UPDATE telegram_verifications SET consumed_at = ? WHERE id = ?", [
        timestamp,
        verification.id,
      ]);
      return { ok: true as const, userId: verification.user_id };
    });
  } catch {
    return { ok: false, error: "Gagal menghubungkan akun. Coba lagi." };
  }
}

export async function sendTelegramMessage(
  chatId: string,
  text: string,
): Promise<boolean> {
  if (!config.telegram.botToken) return false;
  try {
    const response = await fetch(
      `https://api.telegram.org/bot${config.telegram.botToken}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    return response.ok;
  } catch {
    return false;
  }
}

export async function queueTelegramMessage(input: {
  telegramUserId: string;
  text: string;
  messageType?: string;
}): Promise<void> {
  const db = await getDb();
  const timestamp = nowIso();
  await db.run(
    `INSERT INTO telegram_messages
      (id, telegram_user_id, direction, message_type, status, metadata, created_at, updated_at)
     VALUES (?, ?, 'out', ?, 'queued', ?, ?, ?)`,
    [
      newId(),
      input.telegramUserId,
      input.messageType ?? "notification",
      JSON.stringify({ chat_id: input.telegramUserId, text: input.text }),
      timestamp,
      timestamp,
    ],
  );
}

export async function processTelegramMessages(
  limit = 10,
): Promise<{ sent: number; failed: number; skipped: boolean }> {
  if (!config.telegram.botToken) {
    return { sent: 0, failed: 0, skipped: true };
  }
  const db = await getDb();
  const rows = await db.all<{
    id: string;
    telegram_user_id: string | null;
    metadata: string;
  }>(
    "SELECT id, telegram_user_id, metadata FROM telegram_messages WHERE direction = 'out' AND status = 'queued' ORDER BY created_at ASC LIMIT ?",
    [limit],
  );

  let sent = 0;
  let failed = 0;
  for (const row of rows) {
    let text = "";
    let chatId = row.telegram_user_id ?? "";
    try {
      const metadata = JSON.parse(row.metadata) as {
        text?: string;
        chat_id?: string;
      };
      text = metadata.text ?? "";
      chatId = metadata.chat_id ?? chatId;
    } catch {
      // ignore malformed metadata
    }
    if (!chatId || !text) {
      await db.run(
        "UPDATE telegram_messages SET status = 'failed', updated_at = ? WHERE id = ?",
        [nowIso(), row.id],
      );
      failed += 1;
      continue;
    }
    const ok = await sendTelegramMessage(chatId, text);
    await db.run(
      "UPDATE telegram_messages SET status = ?, updated_at = ? WHERE id = ?",
      [ok ? "sent" : "failed", nowIso(), row.id],
    );
    if (ok) sent += 1;
    else failed += 1;
  }
  return { sent, failed, skipped: false };
}

export async function getBotOutbox(limit = 20): Promise<Array<{
  id: string;
  telegram_user_id: string | null;
  message_type: string;
  status: string;
  created_at: string;
}>> {
  const db = await getDb();
  return db.all(
    "SELECT id, telegram_user_id, message_type, status, created_at FROM telegram_messages WHERE direction = 'out' ORDER BY created_at DESC LIMIT ?",
    [limit],
  );
}

export async function listTelegramGroups(): Promise<Array<{
  id: string;
  chat_id: string;
  title: string;
  enabled: number;
  purpose: string | null;
}>> {
  const db = await getDb();
  return db.all("SELECT * FROM telegram_groups ORDER BY created_at DESC");
}

export async function addTelegramGroup(input: {
  chatId: string;
  title: string;
  purpose: string;
}): Promise<{ ok: boolean; error?: string }> {
  const chatId = input.chatId.trim();
  const title = input.title.trim();
  if (!chatId || !/^(-?\d{5,})$/.test(chatId)) {
    return { ok: false, error: "Chat ID grup tidak valid (contoh: -1001234567890)." };
  }
  if (!title) return { ok: false, error: "Nama grup wajib diisi." };
  try {
    const db = await getDb();
    await db.run(
      "INSERT INTO telegram_groups (id, chat_id, title, enabled, purpose, created_at) VALUES (?, ?, ?, 1, ?, ?)",
      [newId(), chatId, title, input.purpose.trim() || null, nowIso()],
    );
    return { ok: true };
  } catch {
    return { ok: false, error: "Grup dengan chat ID tersebut sudah terdaftar." };
  }
}

export async function setTelegramGroupEnabled(
  groupId: string,
  enabled: boolean,
): Promise<void> {
  const db = await getDb();
  await db.run("UPDATE telegram_groups SET enabled = ? WHERE id = ?", [
    enabled ? 1 : 0,
    groupId,
  ]);
}

export async function createBroadcast(
  actorId: string,
  message: string,
): Promise<
  | { ok: true; recipients: number; broadcastId: string }
  | { ok: false; error: string }
> {
  const trimmed = message.trim();
  if (trimmed.length < 5 || trimmed.length > 3000) {
    return { ok: false, error: "Pesan broadcast harus 5-3000 karakter." };
  }
  const db = await getDb();
  const recipients = await db.all<{ telegram_user_id: string }>(
    "SELECT telegram_user_id FROM telegram_users WHERE user_id IS NOT NULL AND is_blocked = 0",
  );
  const broadcastId = newId();
  const timestamp = nowIso();
  await transaction(async (tx) => {
    await tx.run(
      "INSERT INTO telegram_broadcasts (id, created_by, message, audience, status, scheduled_at, created_at, updated_at) VALUES (?, ?, ?, 'linked', 'queued', ?, ?, ?)",
      [broadcastId, actorId, trimmed, timestamp, timestamp, timestamp],
    );
    for (const recipient of recipients) {
      await tx.run(
        `INSERT INTO telegram_messages
          (id, telegram_user_id, direction, message_type, status, metadata, created_at, updated_at)
         VALUES (?, ?, 'out', 'broadcast', 'queued', ?, ?, ?)`,
        [
          newId(),
          recipient.telegram_user_id,
          JSON.stringify({
            chat_id: recipient.telegram_user_id,
            text: trimmed,
            broadcast_id: broadcastId,
          }),
          timestamp,
          timestamp,
        ],
      );
    }
  });
  return { ok: true, recipients: recipients.length, broadcastId };
}

export async function listBroadcasts(limit = 10): Promise<Array<{
  id: string;
  message: string;
  status: string;
  created_at: string;
}>> {
  const db = await getDb();
  return db.all(
    "SELECT id, message, status, created_at FROM telegram_broadcasts ORDER BY created_at DESC LIMIT ?",
    [limit],
  );
}

export async function countLinkedTelegramUsers(): Promise<number> {
  const db = await getDb();
  const row = await db.get<{ count: number }>(
    "SELECT COUNT(*) as count FROM telegram_users WHERE user_id IS NOT NULL",
  );
  return Number(row?.count ?? 0);
}

export async function formatBotAccountSummary(userId: string): Promise<string> {
  const project = await getUserProject(userId);
  const balance = await getWalletBalance(userId);
  const license = await getLicenseState(userId);
  const lines: string[] = [];
  lines.push(`Saldo wallet: ${formatIDR(balance)}`);
  if (license.locked) {
    lines.push(
      license.reason === "suspended"
        ? "Lisensi: ditangguhkan"
        : license.reason === "revoked"
          ? "Lisensi: dicabut"
          : "Lisensi: tidak aktif. Buka dashboard untuk memperpanjang.",
    );
  } else {
    lines.push(
      license.isLifetime
        ? `Lisensi: ${license.planName} (lifetime)`
        : `Lisensi: ${license.planName} sampai ${license.expiresAt ?? "-"}`,
    );
  }
  if (project) {
    lines.push(`Project: ${project.name} (${project.status})`);
  } else {
    lines.push("Project: belum dibuat");
  }
  return lines.join("\n");
}

export async function formatBotTransactions(userId: string): Promise<string> {
  const transactions = await listUserRecentTransactions(userId, 5);
  if (transactions.length === 0) return "Belum ada transaksi QRIS.";
  return [
    "Transaksi terakhir:",
    ...transactions.map(
      (txn) =>
        `- ${formatIDR(txn.amount_idr)} • ${txn.external_id} • ${txn.status}`,
    ),
  ].join("\n");
}

export async function formatBotMutations(userId: string): Promise<string> {
  const entries = await listWalletLedger(userId, { limit: 5 });
  if (entries.length === 0) return "Belum ada mutasi wallet.";
  return [
    "Mutasi wallet terakhir:",
    ...entries.map(
      (entry) =>
        `- ${formatIDR(entry.amount_idr)} • ${entry.entry_type} • ${entry.created_at.slice(0, 10)}`,
    ),
  ].join("\n");
}

export async function formatBotUsage(userId: string): Promise<string> {
  const project = await getUserProject(userId);
  if (!project) return "Belum ada project. Buat project dari dashboard NearPay.";
  const keys = (await listApiKeys(project.id)).filter((key) => !key.revoked_at);
  let today = 0;
  let last30 = 0;
  for (const key of keys) {
    const item = await getApiUsage(key.id);
    today += item.today;
    last30 += item.last30Days;
  }
  return [
    `Project: ${project.name}`,
    `API key aktif: ${keys.length}`,
    `Request hari ini: ${today}`,
    `Request 30 hari: ${last30}`,
  ].join("\n");
}

export async function telegramUserIdForAccount(
  userId: string,
): Promise<string | null> {
  const db = await getDb();
  const row = await db.get<{ telegram_user_id: string }>(
    "SELECT telegram_user_id FROM telegram_users WHERE user_id = ?",
    [userId],
  );
  return row?.telegram_user_id ?? null;
}

export async function recordIncomingTelegramMessage(input: {
  telegramUserId: string;
  command: string;
}): Promise<void> {
  const db = await getDb();
  const timestamp = nowIso();
  await db.run(
    `INSERT INTO telegram_messages
      (id, telegram_user_id, direction, message_type, status, metadata, created_at, updated_at)
     VALUES (?, ?, 'in', 'command', 'received', ?, ?, ?)`,
    [
      newId(),
      input.telegramUserId,
      JSON.stringify({ command: input.command.slice(0, 64) }),
      timestamp,
      timestamp,
    ],
  );
}
