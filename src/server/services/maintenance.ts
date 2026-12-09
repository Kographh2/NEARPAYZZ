import { getDb } from "@/server/db";
import { nowIso } from "@/server/crypto";
import { expireStaleLicenseOrders } from "@/server/services/licenses";
import { expireStaleTransactions } from "@/server/services/transactions";
import { processWebhookDeliveries } from "@/server/services/webhooks";
import { processTelegramMessages } from "@/server/services/telegram";
import { cleanupIdempotencyKeys } from "@/server/services/idempotency";

export interface MaintenanceResult {
  expiredLicenseOrders: number;
  expiredTransactions: number;
  expiredLicenses: number;
  webhooksDelivered: number;
  webhooksFailed: number;
  telegramSent: number;
  telegramFailed: number;
  telegramSkipped: boolean;
}

export async function runMaintenance(
  options: { deliverWebhooks?: boolean; sendTelegram?: boolean } = {},
): Promise<MaintenanceResult> {
  const db = await getDb();
  const now = nowIso();

  const expiredLicenseOrders = await expireStaleLicenseOrders();
  const expiredTransactions = await expireStaleTransactions();
  const expiredLicenses = await db.run(
    "UPDATE licenses SET status = 'expired', updated_at = ? WHERE status = 'active' AND expires_at IS NOT NULL AND expires_at <= ?",
    [now, now],
  );

  let webhooksDelivered = 0;
  let webhooksFailed = 0;
  if (options.deliverWebhooks !== false) {
    const result = await processWebhookDeliveries(20);
    webhooksDelivered = result.delivered;
    webhooksFailed = result.failed;
  }

  let telegramSent = 0;
  let telegramFailed = 0;
  let telegramSkipped = false;
  if (options.sendTelegram !== false) {
    const result = await processTelegramMessages(20);
    telegramSent = result.sent;
    telegramFailed = result.failed;
    telegramSkipped = result.skipped;
  }

  await cleanupIdempotencyKeys(7);
  return {
    expiredLicenseOrders,
    expiredTransactions,
    expiredLicenses,
    webhooksDelivered,
    webhooksFailed,
    telegramSent,
    telegramFailed,
    telegramSkipped,
  };
}
