import { sha256Hex } from "@/server/crypto";
import { getDb } from "@/server/db";
import { newId, nowIso } from "@/server/crypto";

export type IdempotentResult = {
  status: number;
  body: unknown;
  replayed: boolean;
};

interface CachedRow {
  request_hash: string;
  response_status: number;
  response_body: string;
}

export function requestHash(payload: unknown): string {
  return sha256Hex(JSON.stringify(payload ?? {}));
}

export async function withIdempotency(input: {
  scope: string;
  key: string;
  payload: unknown;
  handler: () => Promise<{ status: number; body: unknown }>;
}): Promise<IdempotentResult> {
  const db = await getDb();
  const hash = requestHash(input.payload);
  const placeholder = JSON.stringify({
    error: { code: "REQUEST_IN_PROGRESS", message: "Permintaan sedang diproses." },
  });
  const timestamp = nowIso();

  const inserted = await db.run(
    `INSERT INTO idempotency_keys
      (id, scope, idempotency_key, request_hash, response_status, response_body, created_at)
     VALUES (?, ?, ?, ?, 0, ?, ?)
     ON CONFLICT(scope, idempotency_key) DO NOTHING`,
    [newId(), input.scope, input.key, hash, placeholder, timestamp],
  );

  if (inserted === 0) {
    const existing = await db.get<CachedRow>(
      "SELECT * FROM idempotency_keys WHERE scope = ? AND idempotency_key = ?",
      [input.scope, input.key],
    );
    if (!existing) {
      throw new Error("Idempotency lookup gagal.");
    }
    if (existing.request_hash !== hash) {
      return {
        status: 409,
        body: {
          error: {
            code: "IDEMPOTENCY_CONFLICT",
            message:
              "Idempotency-Key sudah digunakan dengan payload berbeda.",
          },
        },
        replayed: true,
      };
    }
    if (existing.response_status === 0) {
      return {
        status: 409,
        body: {
          error: {
            code: "REQUEST_IN_PROGRESS",
            message: "Permintaan dengan Idempotency-Key ini sedang diproses.",
          },
        },
        replayed: true,
      };
    }
    return {
      status: existing.response_status,
      body: JSON.parse(existing.response_body),
      replayed: true,
    };
  }

  try {
    const response = await input.handler();
    await db.run(
      "UPDATE idempotency_keys SET response_status = ?, response_body = ? WHERE scope = ? AND idempotency_key = ?",
      [response.status, JSON.stringify(response.body), input.scope, input.key],
    );
    return { ...response, replayed: false };
  } catch (error) {
    await db.run(
      "DELETE FROM idempotency_keys WHERE scope = ? AND idempotency_key = ?",
      [input.scope, input.key],
    );
    throw error;
  }
}

export async function cleanupIdempotencyKeys(olderThanDays = 7): Promise<number> {
  const threshold = new Date(
    Date.now() - olderThanDays * 24 * 60 * 60 * 1000,
  ).toISOString();
  const db = await getDb();
  return db.run("DELETE FROM idempotency_keys WHERE created_at < ?", [threshold]);
}
