import { getDb, type Db } from "@/server/db";
import {
  decryptString,
  encryptString,
  generateWebhookSecret,
  newId,
  nowIso,
  signWebhookPayload,
} from "@/server/crypto";
import { parseJsonArray, parseJsonObject } from "@/server/json";
import { config } from "@/server/config";

export const WEBHOOK_EVENT_TYPES = [
  "transaction.paid",
  "transaction.expired",
  "transaction.cancelled",
] as const;

export interface WebhookEndpoint {
  id: string;
  project_id: string;
  url: string;
  enabled: number;
  subscribed_events: string[];
  created_at: string;
  updated_at: string;
}

interface WebhookEndpointRow extends Omit<WebhookEndpoint, "subscribed_events"> {
  subscribed_events: string;
  secret_encrypted: string;
}

export function validateWebhookUrl(rawUrl: string): { ok: true } | { ok: false; error: string } {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { ok: false, error: "URL webhook tidak valid." };
  }
  if (url.username || url.password) {
    return { ok: false, error: "URL webhook tidak boleh memuat kredensial." };
  }
  const hostname = url.hostname.toLowerCase();
  const isLocalhost =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1";
  if (url.protocol !== "https:") {
    if (!(config.isDev && isLocalhost && url.protocol === "http:")) {
      return { ok: false, error: "URL webhook wajib menggunakan HTTPS." };
    }
  }
  const isPrivateIp =
    /^10\./.test(hostname) ||
    /^192\.168\./.test(hostname) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(hostname) ||
    /^169\.254\./.test(hostname) ||
    hostname === "0.0.0.0";
  if (isPrivateIp && !(config.isDev && isLocalhost)) {
    return { ok: false, error: "URL webhook tidak boleh mengarah ke jaringan privat." };
  }
  if (isLocalhost && !config.isDev) {
    return { ok: false, error: "URL webhook tidak boleh localhost di production." };
  }
  return { ok: true };
}

export async function getWebhookEndpoint(
  projectId: string,
): Promise<WebhookEndpoint | null> {
  const db = await getDb();
  const row = await db.get<WebhookEndpointRow>(
    "SELECT * FROM webhook_endpoints WHERE project_id = ?",
    [projectId],
  );
  if (!row) return null;
  return { ...row, subscribed_events: parseJsonArray<string>(row.subscribed_events) };
}

export async function saveWebhookEndpoint(input: {
  projectId: string;
  url: string;
  subscribedEvents: string[];
  enabled: boolean;
}): Promise<{ ok: true; secret: string | null } | { ok: false; error: string }> {
  const validation = validateWebhookUrl(input.url);
  if (!validation.ok) return validation;
  const events = input.subscribedEvents.filter((event) =>
    (WEBHOOK_EVENT_TYPES as readonly string[]).includes(event),
  );
  if (events.length === 0) {
    return { ok: false, error: "Pilih minimal satu event webhook." };
  }

  const db = await getDb();
  const existing = await getWebhookEndpoint(input.projectId);
  const timestamp = nowIso();
  if (existing) {
    await db.run(
      "UPDATE webhook_endpoints SET url = ?, subscribed_events = ?, enabled = ?, updated_at = ? WHERE project_id = ?",
      [input.url, JSON.stringify(events), input.enabled ? 1 : 0, timestamp, input.projectId],
    );
    return { ok: true, secret: null };
  }

  const secret = generateWebhookSecret();
  await db.run(
    `INSERT INTO webhook_endpoints
      (id, project_id, url, secret_encrypted, enabled, subscribed_events, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId(),
      input.projectId,
      input.url,
      encryptString(secret),
      input.enabled ? 1 : 0,
      JSON.stringify(events),
      timestamp,
      timestamp,
    ],
  );
  return { ok: true, secret };
}

export async function rotateWebhookSecret(
  projectId: string,
): Promise<string | null> {
  const db = await getDb();
  const existing = await getWebhookEndpoint(projectId);
  if (!existing) return null;
  const secret = generateWebhookSecret();
  await db.run(
    "UPDATE webhook_endpoints SET secret_encrypted = ?, updated_at = ? WHERE project_id = ?",
    [encryptString(secret), nowIso(), projectId],
  );
  return secret;
}

export async function deleteWebhookEndpoint(projectId: string): Promise<void> {
  const db = await getDb();
  await db.run("DELETE FROM webhook_endpoints WHERE project_id = ?", [projectId]);
}

export async function enqueueWebhookEvent(
  db: Db,
  input: {
    projectId: string;
    eventType: string;
    payload: Record<string, unknown>;
    idempotencyKey: string;
  },
): Promise<boolean> {
  const endpoint = await db.get<WebhookEndpointRow>(
    "SELECT * FROM webhook_endpoints WHERE project_id = ? AND enabled = 1",
    [input.projectId],
  );
  if (!endpoint) return false;
  const subscribed = parseJsonArray<string>(endpoint.subscribed_events);
  if (!subscribed.includes(input.eventType)) return false;

  const eventId = newId();
  const timestamp = nowIso();
  const inserted = await db.run(
    `INSERT INTO webhook_events
      (id, project_id, event_type, payload, idempotency_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(idempotency_key) DO NOTHING`,
    [
      eventId,
      input.projectId,
      input.eventType,
      JSON.stringify(input.payload),
      input.idempotencyKey,
      timestamp,
    ],
  );
  if (inserted === 0) return false;

  await db.run(
    `INSERT INTO webhook_deliveries
      (id, event_id, attempt, status, next_attempt_at, created_at, updated_at)
     VALUES (?, ?, 0, 'pending', ?, ?, ?)`,
    [newId(), eventId, timestamp, timestamp, timestamp],
  );
  return true;
}

export interface DeliveryLog {
  id: string;
  event_type: string;
  status: string;
  attempt: number;
  response_code: number | null;
  next_attempt_at: string | null;
  last_error: string | null;
  created_at: string;
}

export async function listRecentDeliveries(
  projectId: string,
  limit = 10,
): Promise<DeliveryLog[]> {
  const db = await getDb();
  return db.all<DeliveryLog>(
    `SELECT d.id, e.event_type, d.status, d.attempt, d.response_code,
            d.next_attempt_at, d.last_error, d.created_at
     FROM webhook_deliveries d
     JOIN webhook_events e ON e.id = d.event_id
     WHERE e.project_id = ?
     ORDER BY d.created_at DESC LIMIT ?`,
    [projectId, limit],
  );
}

const MAX_ATTEMPTS = 5;
const RETRY_BASE_MS = 30_000;
const RETRY_MAX_MS = 60 * 60 * 1000;

export async function processWebhookDeliveries(
  limit = 10,
): Promise<{ delivered: number; failed: number }> {
  const db = await getDb();
  const rows = await db.all<{
    delivery_id: string;
    attempt: number;
    event_id: string;
    event_type: string;
    payload: string;
    url: string;
    secret_encrypted: string;
  }>(
    `SELECT d.id as delivery_id, d.attempt, e.id as event_id, e.event_type, e.payload,
            ep.url, ep.secret_encrypted
     FROM webhook_deliveries d
     JOIN webhook_events e ON e.id = d.event_id
     JOIN webhook_endpoints ep ON ep.project_id = e.project_id
     WHERE ep.enabled = 1
       AND d.status IN ('pending', 'failed')
       AND (d.next_attempt_at IS NULL OR d.next_attempt_at <= ?)
       AND d.attempt < ?
     ORDER BY d.next_attempt_at ASC
     LIMIT ?`,
    [nowIso(), MAX_ATTEMPTS, limit],
  );

  let delivered = 0;
  let failed = 0;

  for (const row of rows) {
    const attempt = row.attempt + 1;
    const timestamp = nowIso();
    const body = row.payload;
    let status: "delivered" | "failed" | "dead" = "failed";
    let responseCode: number | null = null;
    let errorMessage: string | null = null;

    const validation = validateWebhookUrl(row.url);
    if (!validation.ok) {
      status = "dead";
      errorMessage = validation.error;
    } else {
      try {
        const secret = decryptString(row.secret_encrypted);
        const signature = signWebhookPayload(secret, timestamp, body);
        const response = await fetch(row.url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-NearPay-Event": row.event_type,
            "X-NearPay-Event-Id": row.event_id,
            "X-NearPay-Signature": `t=${timestamp},v1=${signature}`,
          },
          body,
          redirect: "error",
          signal: AbortSignal.timeout(10_000),
        });
        responseCode = response.status;
        if (response.ok) {
          status = "delivered";
        } else {
          errorMessage = `HTTP ${response.status}`;
        }
      } catch (error) {
        errorMessage = error instanceof Error ? error.message : "Pengiriman gagal.";
      }
    }

    if (status === "delivered") {
      delivered += 1;
      await db.run(
        "UPDATE webhook_deliveries SET attempt = ?, status = 'delivered', response_code = ?, last_error = NULL, updated_at = ? WHERE id = ?",
        [attempt, responseCode, nowIso(), row.delivery_id],
      );
    } else {
      failed += 1;
      const finalStatus = status === "dead" || attempt >= MAX_ATTEMPTS ? "dead" : "failed";
      const delay = Math.min(RETRY_BASE_MS * 2 ** (attempt - 1), RETRY_MAX_MS);
      const nextAttempt = new Date(Date.now() + delay).toISOString();
      await db.run(
        "UPDATE webhook_deliveries SET attempt = ?, status = ?, response_code = ?, last_error = ?, next_attempt_at = ?, updated_at = ? WHERE id = ?",
        [
          attempt,
          finalStatus,
          responseCode,
          errorMessage,
          finalStatus === "dead" ? null : nextAttempt,
          nowIso(),
          row.delivery_id,
        ],
      );
    }
  }

  return { delivered, failed };
}

export async function webhookEndpointPublicInfo(projectId: string): Promise<{
  configured: boolean;
  enabled: boolean;
  url: string | null;
  events: string[];
  updatedAt: string | null;
}> {
  const endpoint = await getWebhookEndpoint(projectId);
  if (!endpoint) {
    return { configured: false, enabled: false, url: null, events: [], updatedAt: null };
  }
  return {
    configured: true,
    enabled: endpoint.enabled === 1,
    url: endpoint.url,
    events: endpoint.subscribed_events,
    updatedAt: endpoint.updated_at,
  };
}

export function parseWebhookPayload(payload: string): Record<string, unknown> {
  return parseJsonObject(payload);
}
