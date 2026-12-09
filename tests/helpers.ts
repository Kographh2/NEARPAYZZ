import { getDb } from "@/server/db";
import {
  generateApiKey,
  hashPassword,
  newId,
  nowIso,
  randomToken,
  sha256Hex,
} from "@/server/crypto";
import { applyMigrations } from "@/server/db/migrate";
import { seedDatabase } from "@/server/db/seed";

let counter = 0;

export async function bootstrapDb(): Promise<void> {
  const db = await getDb();
  await applyMigrations(db);
  await seedDatabase(db, { includeDemoPlans: true });
}

export async function createUser(
  options: { role?: "user" | "super_admin"; email?: string } = {},
): Promise<{ userId: string; email: string; password: string }> {
  counter += 1;
  const db = await getDb();
  const email = options.email ?? `user-${counter}-${randomToken(4)}@test.local`;
  const password = "Password123!";
  const userId = newId();
  const timestamp = nowIso();
  await db.run(
    "INSERT INTO users (id, email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    [userId, email, hashPassword(password), timestamp, timestamp],
  );
  await db.run(
    "INSERT INTO profiles (id, display_name, phone, role, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, ?)",
    [userId, "Test User", options.role ?? "user", timestamp, timestamp],
  );
  await db.run(
    "INSERT INTO wallets (user_id, currency, cached_balance_idr, created_at, updated_at) VALUES (?, 'IDR', 0, ?, ?)",
    [userId, timestamp, timestamp],
  );
  return { userId, email, password };
}

export async function createSessionForTest(userId: string): Promise<string> {
  const db = await getDb();
  const sessionId = newId();
  const token = randomToken(32);
  const timestamp = nowIso();
  await db.run(
    "INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)",
    [
      sessionId,
      userId,
      sha256Hex(token),
      new Date(Date.now() + 3_600_000).toISOString(),
      timestamp,
    ],
  );
  return sessionId;
}

export async function createProjectFor(
  userId: string,
  options: { status?: string; environment?: string; name?: string } = {},
): Promise<{ projectId: string }> {
  const db = await getDb();
  const projectId = newId();
  const timestamp = nowIso();
  await db.run(
    `INSERT INTO projects (id, owner_user_id, name, slug, status, environment, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      projectId,
      userId,
      options.name ?? "Test Project",
      `test-${randomToken(6).toLowerCase()}`,
      options.status ?? "approved",
      options.environment ?? "test",
      timestamp,
      timestamp,
    ],
  );
  return { projectId };
}

export async function createApiKeyFor(
  projectId: string,
): Promise<{ rawKey: string; apiKeyId: string }> {
  const db = await getDb();
  const generated = generateApiKey("test");
  const apiKeyId = newId();
  await db.run(
    `INSERT INTO api_keys (id, project_id, name, prefix, secret_hash, environment, created_at)
     VALUES (?, ?, 'Test key', ?, ?, 'test', ?)`,
    [apiKeyId, projectId, generated.prefix, generated.secretHash, nowIso()],
  );
  return { rawKey: generated.fullKey, apiKeyId };
}

export async function createLicenseFor(
  userId: string,
  options: {
    status?: "active" | "expired" | "suspended" | "revoked";
    expiresInMs?: number | null;
    planName?: string;
  } = {},
): Promise<string> {
  const db = await getDb();
  const licenseId = newId();
  const timestamp = nowIso();
  const status = options.status ?? "active";
  const expiresInMs =
    options.expiresInMs === undefined ? 30 * 24 * 3_600_000 : options.expiresInMs;
  await db.run(
    `INSERT INTO licenses
      (id, user_id, plan_id, activated_from_order_id, status, starts_at, expires_at,
       duration_snapshot, price_snapshot_idr, feature_snapshot, created_at, updated_at)
     VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, 0, '{}', ?, ?)`,
    [
      licenseId,
      userId,
      status,
      timestamp,
      expiresInMs === null ? null : new Date(Date.now() + expiresInMs).toISOString(),
      JSON.stringify({ name: options.planName ?? "Test Plan", feature_flags: {} }),
      timestamp,
      timestamp,
    ],
  );
  return licenseId;
}

export async function insertPendingTransaction(input: {
  userId: string;
  projectId: string;
  amountIdr?: number;
  externalId?: string;
  expiresInMs?: number;
}): Promise<{ transactionId: string; providerReference: string; externalId: string }> {
  const db = await getDb();
  const transactionId = newId();
  const providerReference = `NP-TRX-${randomToken(10)}`;
  const externalId = input.externalId ?? `ext-${randomToken(8)}`;
  const timestamp = nowIso();
  await db.run(
    `INSERT INTO transactions
      (id, project_id, user_id, external_id, provider_reference, provider_external_id,
       amount_idr, description, status, expires_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'pending', ?, ?, ?)`,
    [
      transactionId,
      input.projectId,
      input.userId,
      externalId,
      providerReference,
      `NPTX-${randomToken(8)}`,
      input.amountIdr ?? 50_000,
      new Date(Date.now() + (input.expiresInMs ?? 30 * 60_000)).toISOString(),
      timestamp,
      timestamp,
    ],
  );
  return { transactionId, providerReference, externalId };
}

export async function insertLicenseOrder(input: {
  userId: string;
  amountIdr?: number;
  expiresInMs?: number;
  status?: string;
}): Promise<{ orderId: string; orderCode: string; providerReference: string }> {
  const db = await getDb();
  const orderId = newId();
  const orderCode = `NP-LIC-${randomToken(10)}`;
  const timestamp = nowIso();
  const amount = input.amountIdr ?? 49_000;
  await db.run(
    `INSERT INTO license_orders
      (id, order_code, user_id, plan_id, plan_snapshot, amount_idr, channel, status,
       provider_reference, provider_external_id, expires_at, created_at, updated_at)
     VALUES (?, ?, ?, NULL, ?, ?, 'web', ?, ?, ?, ?, ?, ?)`,
    [
      orderId,
      orderCode,
      input.userId,
      JSON.stringify({
        plan_id: null,
        name: "Test Plan",
        description: null,
        price_idr: amount,
        duration_type: "days",
        duration_days: 30,
        feature_flags: {},
      }),
      amount,
      input.status ?? "pending",
      orderCode,
      `NPREQ-${randomToken(8)}`,
      new Date(Date.now() + (input.expiresInMs ?? 30 * 60_000)).toISOString(),
      timestamp,
      timestamp,
    ],
  );
  return { orderId, orderCode, providerReference: orderCode };
}
