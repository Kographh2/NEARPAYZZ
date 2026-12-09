import { getDb, transaction, type DbParam } from "@/server/db";
import { newId, nowIso } from "@/server/crypto";
import { parseJsonArray, parseJsonObject } from "@/server/json";
import { recordAudit } from "@/server/audit";
import { getLicenseState } from "@/server/services/licenses";
import type { LicenseStatus } from "@/shared";

export interface AdminDashboardStats {
  users: number;
  activeLicenses: number;
  paidOrders: number;
  revenue: number;
  pendingOrders: number;
  transactionsPaid: number;
  transactionVolume: number;
  pendingWithdrawals: number;
  pendingWithdrawalAmount: number;
  linkedTelegramUsers: number;
}

export async function getAdminDashboardStats(): Promise<AdminDashboardStats> {
  const db = await getDb();
  const count = async (sql: string, ...params: DbParam[]): Promise<number> => {
    const row = await db.get<{ value: number }>(sql, params);
    return Number(row?.value ?? 0);
  };
  return {
    users: await count("SELECT COUNT(*) as value FROM users"),
    activeLicenses: await count(
      "SELECT COUNT(*) as value FROM licenses WHERE status = 'active' AND (expires_at IS NULL OR expires_at > ?)",
      nowIso(),
    ),
    paidOrders: await count(
      "SELECT COUNT(*) as value FROM license_orders WHERE status = 'paid'",
    ),
    revenue: await count(
      "SELECT COALESCE(SUM(amount_idr), 0) as value FROM license_orders WHERE status = 'paid'",
    ),
    pendingOrders: await count(
      "SELECT COUNT(*) as value FROM license_orders WHERE status = 'pending' AND (expires_at IS NULL OR expires_at > ?)",
      nowIso(),
    ),
    transactionsPaid: await count(
      "SELECT COUNT(*) as value FROM transactions WHERE status = 'paid'",
    ),
    transactionVolume: await count(
      "SELECT COALESCE(SUM(amount_idr), 0) as value FROM transactions WHERE status = 'paid'",
    ),
    pendingWithdrawals: await count(
      "SELECT COUNT(*) as value FROM withdrawal_requests WHERE status = 'pending'",
    ),
    pendingWithdrawalAmount: await count(
      "SELECT COALESCE(SUM(amount_idr), 0) as value FROM withdrawal_requests WHERE status = 'pending'",
    ),
    linkedTelegramUsers: await count(
      "SELECT COUNT(*) as value FROM telegram_users WHERE user_id IS NOT NULL",
    ),
  };
}

export async function listAdminLicenseOrders(limit = 50): Promise<Array<{
  id: string;
  order_code: string;
  status: string;
  amount_idr: number;
  channel: string;
  created_at: string;
  user_email: string;
  plan_name: string;
}>> {
  const db = await getDb();
  const rows = await db.all<{
    id: string;
    order_code: string;
    status: string;
    amount_idr: number;
    channel: string;
    created_at: string;
    user_email: string;
    plan_snapshot: string;
  }>(
    `SELECT o.id, o.order_code, o.status, o.amount_idr, o.channel, o.created_at,
            o.plan_snapshot, u.email as user_email
     FROM license_orders o JOIN users u ON u.id = o.user_id
     ORDER BY o.created_at DESC LIMIT ?`,
    [limit],
  );
  return rows.map((row) => ({
    id: row.id,
    order_code: row.order_code,
    status: row.status,
    amount_idr: row.amount_idr,
    channel: row.channel,
    created_at: row.created_at,
    user_email: row.user_email,
    plan_name:
      (parseJsonObject(row.plan_snapshot).name as string | undefined) ?? "-",
  }));
}

export async function getLicenseOrderAdmin(orderId: string): Promise<{
  id: string;
  order_code: string;
  status: string;
  user_email: string;
  amount_idr: number;
} | null> {
  const db = await getDb();
  const row = await db.get<{
    id: string;
    order_code: string;
    status: string;
    user_email: string;
    amount_idr: number;
  }>(
    `SELECT o.id, o.order_code, o.status, o.amount_idr, u.email as user_email
     FROM license_orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?`,
    [orderId],
  );
  return row ?? null;
}

export interface AdminLicenseRow {
  id: string;
  user_id: string;
  plan_name: string;
  status: LicenseStatus;
  starts_at: string;
  expires_at: string | null;
  created_at: string;
  user_email: string;
  reason: string | null;
}

export async function listAdminLicenses(limit = 100): Promise<AdminLicenseRow[]> {
  const db = await getDb();
  const rows = await db.all<{
    id: string;
    user_id: string;
    status: LicenseStatus;
    starts_at: string;
    expires_at: string | null;
    created_at: string;
    reason: string | null;
    user_email: string;
    duration_snapshot: string;
  }>(
    `SELECT l.id, l.user_id, l.status, l.starts_at, l.expires_at, l.created_at,
            l.reason, l.duration_snapshot, u.email as user_email
     FROM licenses l JOIN users u ON u.id = l.user_id
     ORDER BY l.created_at DESC LIMIT ?`,
    [limit],
  );
  return rows.map((row) => ({
    id: row.id,
    user_id: row.user_id,
    status: row.status,
    starts_at: row.starts_at,
    expires_at: row.expires_at,
    created_at: row.created_at,
    reason: row.reason,
    user_email: row.user_email,
    plan_name:
      (parseJsonObject(row.duration_snapshot).name as string | undefined) ?? "-",
  }));
}

export async function getAdminLicense(licenseId: string): Promise<
  | (AdminLicenseRow & {
      price_snapshot_idr: number;
      activated_from_order_id: string | null;
      license_events: Array<{ event_type: string; reason: string | null; created_at: string }>;
    })
  | null
> {
  const db = await getDb();
  const row = await db.get<{
    id: string;
    user_id: string;
    status: LicenseStatus;
    starts_at: string;
    expires_at: string | null;
    created_at: string;
    reason: string | null;
    price_snapshot_idr: number;
    activated_from_order_id: string | null;
    user_email: string;
    duration_snapshot: string;
  }>(
    `SELECT l.id, l.user_id, l.status, l.starts_at, l.expires_at, l.created_at, l.reason,
            l.price_snapshot_idr, l.activated_from_order_id, l.duration_snapshot,
            u.email as user_email
     FROM licenses l JOIN users u ON u.id = l.user_id WHERE l.id = ?`,
    [licenseId],
  );
  if (!row) return null;
  const events = await db.all<{
    event_type: string;
    reason: string | null;
    created_at: string;
  }>(
    "SELECT event_type, reason, created_at FROM license_events WHERE license_id = ? ORDER BY created_at DESC",
    [licenseId],
  );
  return {
    id: row.id,
    user_id: row.user_id,
    status: row.status,
    starts_at: row.starts_at,
    expires_at: row.expires_at,
    created_at: row.created_at,
    reason: row.reason,
    user_email: row.user_email,
    plan_name:
      (parseJsonObject(row.duration_snapshot).name as string | undefined) ?? "-",
    price_snapshot_idr: row.price_snapshot_idr,
    activated_from_order_id: row.activated_from_order_id,
    license_events: events,
  };
}

async function mutateLicense(input: {
  adminId: string;
  licenseId: string;
  status: "suspended" | "revoked";
  reason: string;
  ip?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  const reason = input.reason.trim();
  if (reason.length < 3) {
    return { ok: false, error: "Alasan wajib diisi minimal 3 karakter." };
  }
  const db = await getDb();
  const row = await db.get<{ id: string; user_id: string }>(
    "SELECT id, user_id FROM licenses WHERE id = ?",
    [input.licenseId],
  );
  if (!row) return { ok: false, error: "Lisensi tidak ditemukan." };

  await transaction(async (tx) => {
    const timestamp = nowIso();
    await tx.run(
      "UPDATE licenses SET status = ?, reason = ?, updated_at = ? WHERE id = ?",
      [input.status, reason, timestamp, row.id],
    );
    await tx.run(
      "INSERT INTO license_events (id, license_id, actor_user_id, event_type, reason, metadata, created_at) VALUES (?, ?, ?, ?, ?, '{}', ?)",
      [newId(), row.id, input.adminId, input.status, reason, timestamp],
    );
  });
  await recordAudit({
    actorId: input.adminId,
    action: `license.${input.status}`,
    targetType: "license",
    targetId: row.id,
    metadata: { reason },
    ip: input.ip ?? null,
  });
  return { ok: true };
}

export async function suspendLicense(input: {
  adminId: string;
  licenseId: string;
  reason: string;
  ip?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  return mutateLicense({ ...input, status: "suspended" });
}

export async function revokeLicense(input: {
  adminId: string;
  licenseId: string;
  reason: string;
  ip?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  return mutateLicense({ ...input, status: "revoked" });
}

export async function manuallyIssueLicense(input: {
  adminId: string;
  email: string;
  planId: string;
  note: string;
  ip?: string | null;
}): Promise<{ ok: boolean; error?: string; licenseId?: string }> {
  const db = await getDb();
  const user = await db.get<{ id: string }>(
    "SELECT id FROM users WHERE email = ?",
    [input.email.trim().toLowerCase()],
  );
  if (!user) return { ok: false, error: "User dengan email tersebut tidak ditemukan." };

  const plan = await db.get<{
    id: string;
    name: string;
    description: string | null;
    price_idr: number;
    duration_type: "days" | "lifetime";
    duration_days: number | null;
    feature_flags: string;
  }>("SELECT * FROM license_plans WHERE id = ?", [input.planId]);
  if (!plan) return { ok: false, error: "Paket lisensi tidak ditemukan." };

  const note = input.note.trim();
  if (note.length < 3) return { ok: false, error: "Catatan alasan wajib diisi." };

  const state = await getLicenseState(user.id);
  if (!state.locked && state.isLifetime) {
    return { ok: false, error: "User sudah memiliki lisensi lifetime." };
  }

  const timestamp = nowIso();
  const startsAt = timestamp;
  const expiresAt =
    plan.duration_type === "lifetime"
      ? null
      : new Date(
          Date.now() + (plan.duration_days ?? 30) * 24 * 60 * 60 * 1000,
        ).toISOString();
  const licenseId = newId();
  const snapshot = {
    plan_id: plan.id,
    name: plan.name,
    description: plan.description,
    price_idr: plan.price_idr,
    duration_type: plan.duration_type,
    duration_days: plan.duration_days,
    feature_flags: parseJsonObject(plan.feature_flags),
  };

  await transaction(async (tx) => {
    await tx.run(
      `INSERT INTO licenses
        (id, user_id, plan_id, activated_from_order_id, status, starts_at, expires_at,
         duration_snapshot, price_snapshot_idr, feature_snapshot, created_at, updated_at)
       VALUES (?, ?, ?, NULL, 'active', ?, ?, ?, 0, ?, ?, ?)`,
      [
        licenseId,
        user.id,
        plan.id,
        startsAt,
        expiresAt,
        JSON.stringify(snapshot),
        JSON.stringify(snapshot.feature_flags),
        timestamp,
        timestamp,
      ],
    );
    await tx.run(
      `INSERT INTO license_events (id, license_id, actor_user_id, event_type, reason, metadata, created_at)
       VALUES (?, ?, ?, 'manual_issue', ?, '{}', ?)`,
      [newId(), licenseId, input.adminId, note, timestamp],
    );
  });

  await recordAudit({
    actorId: input.adminId,
    action: "license.manual_issue",
    targetType: "license",
    targetId: licenseId,
    metadata: { email: input.email.toLowerCase(), plan: plan.name, note },
    ip: input.ip ?? null,
  });
  return { ok: true, licenseId };
}

export async function listAdminAudit(limit = 100): Promise<Array<{
  id: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  actor_email: string | null;
}>> {
  const db = await getDb();
  const rows = await db.all<{
    id: string;
    action: string;
    target_type: string | null;
    target_id: string | null;
    metadata: string;
    created_at: string;
    actor_email: string | null;
  }>(
    `SELECT a.id, a.action, a.target_type, a.target_id, a.metadata, a.created_at,
            u.email as actor_email
     FROM admin_audit_logs a LEFT JOIN users u ON u.id = a.actor_id
     ORDER BY a.created_at DESC LIMIT ?`,
    [limit],
  );
  return rows.map((row) => ({ ...row, metadata: parseJsonObject(row.metadata) }));
}

export interface PlanInput {
  name: string;
  description: string;
  priceIdr: number;
  durationType: "days" | "lifetime";
  durationDays: number | null;
  featureFlags: Record<string, boolean>;
  isActive: boolean;
  sortOrder: number;
}

export async function createLicensePlan(
  input: PlanInput,
): Promise<{ ok: true; planId: string } | { ok: false; error: string }> {
  const error = validatePlanInput(input);
  if (error) return { ok: false, error };
  const timestamp = nowIso();
  const planId = newId();
  const db = await getDb();
  await db.run(
    `INSERT INTO license_plans
      (id, name, description, price_idr, duration_type, duration_days, feature_flags, is_active, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      planId,
      input.name.trim(),
      input.description.trim() || null,
      input.priceIdr,
      input.durationType,
      input.durationType === "days" ? input.durationDays : null,
      JSON.stringify(input.featureFlags),
      input.isActive ? 1 : 0,
      input.sortOrder,
      timestamp,
      timestamp,
    ],
  );
  return { ok: true, planId };
}

export async function updateLicensePlan(
  planId: string,
  input: PlanInput,
): Promise<{ ok: boolean; error?: string }> {
  const error = validatePlanInput(input);
  if (error) return { ok: false, error };
  const db = await getDb();
  const existing = await db.get("SELECT id FROM license_plans WHERE id = ?", [planId]);
  if (!existing) return { ok: false, error: "Paket tidak ditemukan." };
  await db.run(
    `UPDATE license_plans SET name = ?, description = ?, price_idr = ?, duration_type = ?,
      duration_days = ?, feature_flags = ?, is_active = ?, sort_order = ?, updated_at = ?
     WHERE id = ?`,
    [
      input.name.trim(),
      input.description.trim() || null,
      input.priceIdr,
      input.durationType,
      input.durationType === "days" ? input.durationDays : null,
      JSON.stringify(input.featureFlags),
      input.isActive ? 1 : 0,
      input.sortOrder,
      nowIso(),
      planId,
    ],
  );
  return { ok: true };
}

function validatePlanInput(input: PlanInput): string | null {
  if (input.name.trim().length < 2) return "Nama paket minimal 2 karakter.";
  if (!Number.isSafeInteger(input.priceIdr) || input.priceIdr < 0) {
    return "Harga harus bilangan bulat IDR yang valid.";
  }
  if (input.durationType === "days") {
    if (
      !Number.isSafeInteger(input.durationDays ?? Number.NaN) ||
      (input.durationDays ?? 0) <= 0
    ) {
      return "Durasi hari harus bilangan bulat lebih dari 0.";
    }
  }
  if (!Number.isSafeInteger(input.sortOrder)) return "Urutan harus bilangan bulat.";
  return null;
}

export function parsePlanFeatures(value: unknown): string[] {
  return parseJsonArray<string>(value);
}
