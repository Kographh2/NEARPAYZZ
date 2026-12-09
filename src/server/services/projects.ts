import { getDb, rowCount, type Db } from "@/server/db";
import {
  generateApiKey,
  hashApiKey,
  newId,
  nowIso,
  randomToken,
  sha256Hex,
  timingSafeEqualString,
} from "@/server/crypto";
import { slugify } from "@/shared";

export interface Project {
  id: string;
  owner_user_id: string;
  name: string;
  slug: string;
  status: "pending" | "approved" | "suspended" | "rejected" | "terminated";
  environment: "test" | "live";
  created_at: string;
  updated_at: string;
}

export interface ApiKeyRecord {
  id: string;
  project_id: string;
  name: string;
  prefix: string;
  environment: "test" | "live";
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export async function getUserProject(userId: string): Promise<Project | null> {
  const db = await getDb();
  const row = await db.get<Project>(
    "SELECT * FROM projects WHERE owner_user_id = ?",
    [userId],
  );
  return row ?? null;
}

export async function getProjectById(projectId: string): Promise<Project | null> {
  const db = await getDb();
  const row = await db.get<Project>("SELECT * FROM projects WHERE id = ?", [
    projectId,
  ]);
  return row ?? null;
}

export async function createProject(
  userId: string,
  name: string,
): Promise<
  { ok: true; project: Project } | { ok: false; error: string }
> {
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 60) {
    return { ok: false, error: "Nama project harus 2-60 karakter." };
  }
  const db = await getDb();
  const existing = await getUserProject(userId);
  if (existing) {
    return { ok: false, error: "Satu akun hanya dapat memiliki satu project." };
  }

  const baseSlug = slugify(trimmed) || "project";
  let slug = baseSlug;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const taken = await db.get("SELECT id FROM projects WHERE slug = ?", [slug]);
    if (!taken) break;
    slug = `${baseSlug.slice(0, 40)}-${randomToken(3).toLowerCase().replace(/[^a-z0-9]/g, "")}`;
  }

  const timestamp = nowIso();
  const project: Project = {
    id: newId(),
    owner_user_id: userId,
    name: trimmed,
    slug,
    status: "approved",
    environment: "test",
    created_at: timestamp,
    updated_at: timestamp,
  };
  try {
    await db.run(
      `INSERT INTO projects (id, owner_user_id, name, slug, status, environment, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        project.id,
        project.owner_user_id,
        project.name,
        project.slug,
        project.status,
        project.environment,
        project.created_at,
        project.updated_at,
      ],
    );
  } catch {
    return { ok: false, error: "Gagal membuat project. Muat ulang halaman lalu coba lagi." };
  }
  return { ok: true, project };
}

export async function renameProject(
  userId: string,
  name: string,
): Promise<{ ok: boolean; error?: string }> {
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 60) {
    return { ok: false, error: "Nama project harus 2-60 karakter." };
  }
  const db = await getDb();
  await db.run(
    "UPDATE projects SET name = ?, updated_at = ? WHERE owner_user_id = ?",
    [trimmed, nowIso(), userId],
  );
  return { ok: true };
}

export async function listApiKeys(projectId: string): Promise<ApiKeyRecord[]> {
  const db = await getDb();
  return db.all<ApiKeyRecord>(
    "SELECT id, project_id, name, prefix, environment, last_used_at, revoked_at, created_at FROM api_keys WHERE project_id = ? ORDER BY created_at DESC",
    [projectId],
  );
}

export async function createApiKey(input: {
  userId: string;
  projectId: string;
  name: string;
  environment: "test" | "live";
}): Promise<
  { ok: true; fullKey: string; record: ApiKeyRecord } | { ok: false; error: string }
> {
  const db = await getDb();
  const project = await getProjectById(input.projectId);
  if (!project || project.owner_user_id !== input.userId) {
    return { ok: false, error: "Project tidak ditemukan." };
  }
  if (project.status === "suspended" || project.status === "terminated") {
    return { ok: false, error: "Project sedang tidak aktif." };
  }
  const name = input.name.trim() || "Default key";
  if (name.length > 60) return { ok: false, error: "Nama key terlalu panjang." };

  const generated = generateApiKey(input.environment);
  const record: ApiKeyRecord = {
    id: newId(),
    project_id: project.id,
    name,
    prefix: generated.prefix,
    environment: generated.environment,
    last_used_at: null,
    revoked_at: null,
    created_at: nowIso(),
  };
  await db.run(
    `INSERT INTO api_keys (id, project_id, name, prefix, secret_hash, environment, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      record.id,
      record.project_id,
      record.name,
      record.prefix,
      generated.secretHash,
      record.environment,
      record.created_at,
    ],
  );
  return { ok: true, fullKey: generated.fullKey, record };
}

export async function revokeApiKey(
  userId: string,
  keyId: string,
): Promise<{ ok: boolean; error?: string }> {
  const db = await getDb();
  const row = await db.get<{ id: string }>(
    `SELECT k.id FROM api_keys k JOIN projects p ON p.id = k.project_id
     WHERE k.id = ? AND p.owner_user_id = ?`,
    [keyId, userId],
  );
  if (!row) return { ok: false, error: "API key tidak ditemukan." };
  await db.run(
    "UPDATE api_keys SET revoked_at = COALESCE(revoked_at, ?) WHERE id = ?",
    [nowIso(), keyId],
  );
  return { ok: true };
}

export interface ApiKeyAuthResult {
  apiKeyId: string;
  project: Project;
  ownerUserId: string;
}

export async function resolveApiKey(
  rawKey: string,
): Promise<ApiKeyAuthResult | null> {
  if (!rawKey.startsWith("np_test_") && !rawKey.startsWith("np_live_")) {
    return null;
  }
  if (rawKey.length < 24 || rawKey.length > 120) return null;
  const prefix = rawKey.slice(0, 16);
  const db = await getDb();
  const row = await db.get<{
    id: string;
    secret_hash: string;
    revoked_at: string | null;
    project_id: string;
    owner_user_id: string;
    name: string;
    slug: string;
    status: Project["status"];
    environment: Project["environment"];
    created_at: string;
    updated_at: string;
  }>(
    `SELECT k.id, k.secret_hash, k.revoked_at, k.project_id,
            p.owner_user_id, p.name, p.slug, p.status, p.environment, p.created_at, p.updated_at
     FROM api_keys k JOIN projects p ON p.id = k.project_id
     WHERE k.prefix = ?`,
    [prefix],
  );
  if (!row || row.revoked_at) return null;

  const expected = hashApiKey(rawKey);
  if (!timingSafeEqualString(expected, row.secret_hash)) return null;

  return {
    apiKeyId: row.id,
    ownerUserId: row.owner_user_id,
    project: {
      id: row.project_id,
      owner_user_id: row.owner_user_id,
      name: row.name,
      slug: row.slug,
      status: row.status,
      environment: row.environment,
      created_at: row.created_at,
      updated_at: row.updated_at,
    },
  };
}

export async function touchApiKey(apiKeyId: string): Promise<void> {
  const db = await getDb();
  const timestamp = nowIso();
  await db.run("UPDATE api_keys SET last_used_at = ? WHERE id = ?", [
    timestamp,
    apiKeyId,
  ]);
  await db.run(
    `INSERT INTO api_usage_daily (api_key_id, day, request_count)
     VALUES (?, ?, 1)
     ON CONFLICT(api_key_id, day) DO UPDATE SET request_count = request_count + 1`,
    [apiKeyId, timestamp.slice(0, 10)],
  );
}

export async function getApiUsage(
  apiKeyId: string,
): Promise<{ today: number; last30Days: number }> {
  const db = await getDb();
  const day = nowIso().slice(0, 10);
  const today = await rowCount(
    db,
    "SELECT COALESCE(SUM(request_count), 0) as count FROM api_usage_daily WHERE api_key_id = ? AND day = ?",
    apiKeyId,
    day,
  );
  const start = new Date(Date.now() - 29 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const last30 = await rowCount(
    db,
    "SELECT COALESCE(SUM(request_count), 0) as count FROM api_usage_daily WHERE api_key_id = ? AND day >= ?",
    apiKeyId,
    start,
  );
  return { today, last30Days: last30 };
}

export function hashTokenForDebug(value: string): string {
  return sha256Hex(value);
}

export async function listProjects(): Promise<Array<
  Project & { user_email: string; transaction_count: number }
>> {
  const db = await getDb();
  return db.all(
    `SELECT p.*, u.email as user_email,
            (SELECT COUNT(*) FROM transactions t WHERE t.project_id = p.id) as transaction_count
     FROM projects p JOIN users u ON u.id = p.owner_user_id
     ORDER BY p.created_at DESC`,
  );
}

export async function updateProjectStatus(
  projectId: string,
  status: Project["status"],
): Promise<void> {
  const db = await getDb();
  await db.run("UPDATE projects SET status = ?, updated_at = ? WHERE id = ?", [
    status,
    nowIso(),
    projectId,
  ]);
}

export async function ensureProjectWallet(
  userId: string,
  db?: Db,
): Promise<void> {
  const client = db ?? (await getDb());
  const timestamp = nowIso();
  await client.run(
    "INSERT INTO wallets (user_id, currency, cached_balance_idr, created_at, updated_at) VALUES (?, 'IDR', 0, ?, ?) ON CONFLICT(user_id) DO NOTHING",
    [userId, timestamp, timestamp],
  );
}
