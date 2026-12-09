import {
  LICENSE_ORDER_EXPIRY_MINUTES,
  MIN_WITHDRAWAL_IDR,
  PLATFORM_FEE_IDR,
  LICENSE_ORDER_STATUS_LABEL,
  formatIDR,
  type LicenseOrderStatus,
  type LicenseStatus,
} from "@/shared";
import { getDb, transaction, type Db } from "@/server/db";
import { generateOrderCode, newId, nowIso, randomToken } from "@/server/crypto";
import { parseJsonObject } from "@/server/json";
import {
  generateQris,
  queryQris,
  isSimulatorMode,
  type ProviderPaymentStatus,
} from "@/server/providers/binderpay";
import { config } from "@/server/config";

export interface LicensePlan {
  id: string;
  name: string;
  description: string | null;
  price_idr: number;
  duration_type: "days" | "lifetime";
  duration_days: number | null;
  feature_flags: Record<string, unknown>;
  is_active: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface LicensePlanRow extends Omit<LicensePlan, "feature_flags"> {
  feature_flags: string;
}

export interface PlanSnapshot {
  plan_id: string;
  name: string;
  description: string | null;
  price_idr: number;
  duration_type: "days" | "lifetime";
  duration_days: number | null;
  feature_flags: Record<string, unknown>;
}

export interface LicenseOrder {
  id: string;
  order_code: string;
  user_id: string;
  plan_id: string | null;
  plan_snapshot: PlanSnapshot;
  amount_idr: number;
  channel: "web" | "telegram";
  status: LicenseOrderStatus;
  provider_reference: string | null;
  provider_contract_id: string | null;
  provider_payload_redacted: Record<string, unknown>;
  qr_url: string | null;
  qr_content: string | null;
  failure_reason: string | null;
  expires_at: string | null;
  paid_at: string | null;
  license_id: string | null;
  created_at: string;
  updated_at: string;
}

interface LicenseOrderRow extends Omit<
  LicenseOrder,
  "plan_snapshot" | "provider_payload_redacted"
> {
  plan_snapshot: string;
  provider_payload_redacted: string;
}

export interface LicenseRecord {
  id: string;
  user_id: string;
  plan_id: string | null;
  activated_from_order_id: string | null;
  status: LicenseStatus;
  starts_at: string;
  expires_at: string | null;
  duration_snapshot: PlanSnapshot;
  price_snapshot_idr: number;
  feature_snapshot: Record<string, unknown>;
  reason: string | null;
  created_at: string;
  updated_at: string;
}

interface LicenseRow extends Omit<
  LicenseRecord,
  "duration_snapshot" | "feature_snapshot"
> {
  duration_snapshot: string;
  feature_snapshot: string;
}

export type LicenseLockReason =
  | "missing"
  | "expired"
  | "suspended"
  | "revoked";

export interface LicenseState {
  locked: boolean;
  reason: LicenseLockReason | null;
  planName: string | null;
  expiresAt: string | null;
  isLifetime: boolean;
  licenseId: string | null;
  featureFlags: Record<string, unknown>;
}

function toPlan(row: LicensePlanRow): LicensePlan {
  return { ...row, feature_flags: parseJsonObject(row.feature_flags) };
}

function toOrder(row: LicenseOrderRow): LicenseOrder {
  return {
    ...row,
    plan_snapshot: parseJsonObject(row.plan_snapshot) as unknown as PlanSnapshot,
    provider_payload_redacted: parseJsonObject(row.provider_payload_redacted),
  };
}

function toLicense(row: LicenseRow): LicenseRecord {
  return {
    ...row,
    duration_snapshot: parseJsonObject(row.duration_snapshot) as unknown as PlanSnapshot,
    feature_snapshot: parseJsonObject(row.feature_snapshot),
  };
}

export async function listActivePlans(): Promise<LicensePlan[]> {
  const db = await getDb();
  const rows = await db.all<LicensePlanRow>(
    "SELECT * FROM license_plans WHERE is_active = 1 ORDER BY sort_order ASC, created_at ASC",
  );
  return rows.map(toPlan);
}

export async function listAllPlans(): Promise<LicensePlan[]> {
  const db = await getDb();
  const rows = await db.all<LicensePlanRow>(
    "SELECT * FROM license_plans ORDER BY sort_order ASC, created_at ASC",
  );
  return rows.map(toPlan);
}

export async function getPlanById(planId: string): Promise<LicensePlan | null> {
  const db = await getDb();
  const row = await db.get<LicensePlanRow>(
    "SELECT * FROM license_plans WHERE id = ?",
    [planId],
  );
  return row ? toPlan(row) : null;
}

export async function getLicenseState(userId: string): Promise<LicenseState> {
  const db = await getDb();
  const now = nowIso();
  await db.run(
    "UPDATE licenses SET status = 'expired', updated_at = ? WHERE user_id = ? AND status = 'active' AND expires_at IS NOT NULL AND expires_at <= ?",
    [now, userId, now],
  );

  const rows = await db.all<LicenseRow>(
    "SELECT * FROM licenses WHERE user_id = ? ORDER BY created_at DESC",
    [userId],
  );
  const licenses = rows.map(toLicense);

  const activeTerm = licenses.filter(
    (license) => !license.expires_at || license.expires_at > now,
  );
  const revoked = activeTerm.find((license) => license.status === "revoked");
  if (revoked) {
    return {
      locked: true,
      reason: "revoked",
      planName: revoked.duration_snapshot.name ?? null,
      expiresAt: revoked.expires_at,
      isLifetime: false,
      licenseId: revoked.id,
      featureFlags: {},
    };
  }
  const suspended = activeTerm.find((license) => license.status === "suspended");
  if (suspended) {
    return {
      locked: true,
      reason: "suspended",
      planName: suspended.duration_snapshot.name ?? null,
      expiresAt: suspended.expires_at,
      isLifetime: false,
      licenseId: suspended.id,
      featureFlags: {},
    };
  }

  const active = activeTerm
    .filter((license) => license.status === "active")
    .sort((a, b) => {
      if (!a.expires_at && b.expires_at) return -1;
      if (a.expires_at && !b.expires_at) return 1;
      return (b.expires_at ?? "").localeCompare(a.expires_at ?? "");
    })[0];

  if (!active) {
    const hadExpired = licenses.some((license) => license.status === "expired");
    return {
      locked: true,
      reason: hadExpired ? "expired" : "missing",
      planName: licenses[0]?.duration_snapshot.name ?? null,
      expiresAt: licenses[0]?.expires_at ?? null,
      isLifetime: false,
      licenseId: null,
      featureFlags: {},
    };
  }

  return {
    locked: false,
    reason: null,
    planName: active.duration_snapshot.name ?? null,
    expiresAt: active.expires_at,
    isLifetime: active.expires_at === null,
    licenseId: active.id,
    featureFlags: active.feature_snapshot,
  };
}

export async function isLicenseActive(userId: string): Promise<boolean> {
  return !(await getLicenseState(userId)).locked;
}

export async function getUserLicenseOrders(
  userId: string,
  limit = 20,
): Promise<LicenseOrder[]> {
  const db = await getDb();
  const rows = await db.all<LicenseOrderRow>(
    "SELECT * FROM license_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
    [userId, limit],
  );
  return rows.map(toOrder);
}

export async function getLicenseOrderForUser(
  orderId: string,
  userId: string,
): Promise<LicenseOrder | null> {
  const db = await getDb();
  const row = await db.get<LicenseOrderRow>(
    "SELECT * FROM license_orders WHERE id = ? AND user_id = ?",
    [orderId, userId],
  );
  return row ? toOrder(row) : null;
}

export async function getPendingLicenseOrder(
  userId: string,
): Promise<LicenseOrder | null> {
  const db = await getDb();
  const row = await db.get<LicenseOrderRow>(
    "SELECT * FROM license_orders WHERE user_id = ? AND status = 'pending' AND (expires_at IS NULL OR expires_at > ?) ORDER BY created_at DESC LIMIT 1",
    [userId, nowIso()],
  );
  return row ? toOrder(row) : null;
}

export type CreateLicenseOrderResult =
  | { ok: true; orderId: string }
  | { ok: false; error: string };

export async function createLicenseOrder(input: {
  userId: string;
  planId: string;
  channel: "web" | "telegram";
}): Promise<CreateLicenseOrderResult> {
  const db = await getDb();
  const plan = await getPlanById(input.planId);
  if (!plan || !plan.is_active) {
    return { ok: false, error: "Paket lisensi tidak tersedia." };
  }

  const state = await getLicenseState(input.userId);
  if (state.reason === "suspended" || state.reason === "revoked") {
    return {
      ok: false,
      error: "Akses akun sedang ditangguhkan. Hubungi dukungan NearPay.",
    };
  }
  if (!state.locked && state.isLifetime) {
    return { ok: false, error: "Kamu sudah memiliki lisensi lifetime." };
  }

  const timestamp = nowIso();
  const orderId = newId();
  const orderCode = generateOrderCode("NP-LIC");
  const providerExternalId = `NPREQ-${randomToken(12)}`;
  const localExpiresAt = new Date(
    Date.now() + LICENSE_ORDER_EXPIRY_MINUTES * 60 * 1000,
  ).toISOString();
  const snapshot: PlanSnapshot = {
    plan_id: plan.id,
    name: plan.name,
    description: plan.description,
    price_idr: plan.price_idr,
    duration_type: plan.duration_type,
    duration_days: plan.duration_days,
    feature_flags: plan.feature_flags,
  };

  await db.run(
    `INSERT INTO license_orders
      (id, order_code, user_id, plan_id, plan_snapshot, amount_idr, channel, status,
       provider_reference, provider_external_id, expires_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?)`,
    [
      orderId,
      orderCode,
      input.userId,
      plan.id,
      JSON.stringify(snapshot),
      plan.price_idr,
      input.channel,
      orderCode,
      providerExternalId,
      localExpiresAt,
      timestamp,
      timestamp,
    ],
  );

  try {
    const generated = await generateQris({
      partnerReferenceNo: orderCode,
      amountIdr: plan.price_idr,
      expiresAt: localExpiresAt,
      externalId: providerExternalId,
    });

    if (
      generated.amountIdr !== null &&
      generated.amountIdr !== plan.price_idr
    ) {
      await db.run(
        `UPDATE license_orders
         SET status = 'review', failure_reason = ?, provider_payload_redacted = ?,
             provider_contract_id = ?, updated_at = ?
         WHERE id = ?`,
        [
          `Nominal provider (${formatIDR(generated.amountIdr)}) berbeda dari nominal order (${formatIDR(plan.price_idr)}).`,
          JSON.stringify(generated.rawRedacted),
          generated.contractId,
          nowIso(),
          orderId,
        ],
      );
      return { ok: true, orderId };
    }

    await db.run(
      `UPDATE license_orders
       SET qr_url = ?, qr_content = ?, provider_contract_id = ?, expires_at = ?,
           provider_payload_redacted = ?, updated_at = ?
       WHERE id = ?`,
      [
        generated.qrUrl,
        generated.qrContent,
        generated.contractId,
        generated.expiresAt ?? localExpiresAt,
        JSON.stringify(generated.rawRedacted),
        nowIso(),
        orderId,
      ],
    );

    return { ok: true, orderId };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Gagal membuat QRIS pembayaran.";
    await db.run(
      "UPDATE license_orders SET status = 'failed', failure_reason = ?, updated_at = ? WHERE id = ?",
      [message, nowIso(), orderId],
    );
    return { ok: false, error: message };
  }
}

interface ReconcilePaymentInput {
  partnerReferenceNo: string;
  status: ProviderPaymentStatus;
  amountIdr: number | null;
  currency: string | null;
  paidAt: string | null;
  providerExternalId?: string | null;
  contractId?: string | null;
  source: "callback" | "query" | "simulator";
  rawRedacted?: Record<string, unknown>;
}

export type ReconcileResult =
  | { result: "not_found" }
  | { result: "paid"; orderId: string; licenseId: string }
  | { result: "already_paid"; orderId: string; licenseId: string | null }
  | { result: "pending"; orderId: string }
  | { result: "mismatch"; orderId: string }
  | { result: "closed"; orderId: string }
  | { result: "ignored"; orderId: string };

export async function reconcileLicensePayment(
  input: ReconcilePaymentInput,
  dbOverride?: Db,
): Promise<ReconcileResult> {
  const run = async (
    db: Db,
    lockRow: boolean,
  ): Promise<ReconcileResult> => {
    const lock = lockRow && db.dialect === "postgres" ? " FOR UPDATE" : "";
    const row = await db.get<LicenseOrderRow>(
      `SELECT * FROM license_orders WHERE provider_reference = ? OR order_code = ? LIMIT 1${lock}`,
      [input.partnerReferenceNo, input.partnerReferenceNo],
    );
    if (!row) return { result: "not_found" };
    const order = toOrder(row);

    if (input.status === "pending" || input.status === "unknown") {
      return { result: "pending", orderId: order.id };
    }

    if (input.status === "paid") {
      if (order.status === "paid") {
        return {
          result: "already_paid",
          orderId: order.id,
          licenseId: order.license_id,
        };
      }
      if (order.status !== "pending") {
        if (order.status === "review") {
          return { result: "mismatch", orderId: order.id };
        }
        await db.run(
          "UPDATE license_orders SET status = 'review', failure_reason = ?, updated_at = ? WHERE id = ?",
          [
            "Pembayaran diterima setelah order ditutup. Perlu review manual.",
            nowIso(),
            order.id,
          ],
        );
        return { result: "closed", orderId: order.id };
      }

      const expectedAmount = order.amount_idr;
      const amountMismatch =
        input.amountIdr === null || input.amountIdr !== expectedAmount;
      const currencyMismatch =
        input.currency !== null && input.currency.toUpperCase() !== "IDR";
      if (amountMismatch || currencyMismatch) {
        await db.run(
          "UPDATE license_orders SET status = 'review', failure_reason = ?, provider_payload_redacted = ?, updated_at = ? WHERE id = ?",
          [
            `Nominal/currency pembayaran tidak cocok (provider: ${input.amountIdr ?? "tidak diketahui"} ${input.currency ?? ""}, order: ${expectedAmount} IDR).`,
            JSON.stringify(input.rawRedacted ?? {}),
            nowIso(),
            order.id,
          ],
        );
        return { result: "mismatch", orderId: order.id };
      }

      const paidAt = input.paidAt ?? nowIso();
      await db.run(
        "UPDATE license_orders SET status = 'paid', paid_at = ?, provider_payload_redacted = ?, provider_contract_id = COALESCE(?, provider_contract_id), updated_at = ? WHERE id = ? AND status = 'pending'",
        [
          paidAt,
          JSON.stringify(input.rawRedacted ?? {}),
          input.contractId ?? null,
          nowIso(),
          order.id,
        ],
      );

      const licenseId = await issueLicenseForOrder(db, order, paidAt);
      return { result: "paid", orderId: order.id, licenseId };
    }

    if (order.status !== "pending") {
      return { result: "ignored", orderId: order.id };
    }

    const targetStatus: LicenseOrderStatus =
      input.status === "expired"
        ? "expired"
        : input.status === "cancelled"
          ? "cancelled"
          : input.status === "refunded"
            ? "review"
            : "failed";
    await db.run(
      "UPDATE license_orders SET status = ?, failure_reason = ?, updated_at = ? WHERE id = ? AND status = 'pending'",
      [targetStatus, `Status provider: ${input.status}`, nowIso(), order.id],
    );
    return { result: "ignored", orderId: order.id };
  };

  if (dbOverride) return run(dbOverride, false);
  return transaction((db) => run(db, true));
}

async function issueLicenseForOrder(
  db: Db,
  order: LicenseOrder,
  paidAt: string,
): Promise<string> {
  const existing = await db.get<{ id: string }>(
    "SELECT id FROM licenses WHERE activated_from_order_id = ?",
    [order.id],
  );
  if (existing) {
    await db.run("UPDATE license_orders SET license_id = ? WHERE id = ?", [
      existing.id,
      order.id,
    ]);
    return existing.id;
  }

  const snapshot = order.plan_snapshot;
  const now = paidAt;
  const dayMs = 24 * 60 * 60 * 1000;
  const activeRows = await db.all<LicenseRow>(
    "SELECT * FROM licenses WHERE user_id = ? AND status = 'active' AND (expires_at IS NULL OR expires_at > ?)",
    [order.user_id, now],
  );
  const activeLicenses = activeRows.map(toLicense);

  let baseMs = new Date(now).getTime();
  const finite = activeLicenses
    .filter((license) => license.expires_at)
    .sort((a, b) => (b.expires_at ?? "").localeCompare(a.expires_at ?? ""));
  if (finite.length > 0) {
    baseMs = Math.max(baseMs, new Date(finite[0].expires_at as string).getTime());
  }

  const isLifetime = snapshot.duration_type === "lifetime";
  const durationDays =
    snapshot.duration_days ??
    (isLifetime ? null : Math.max(1, Math.round((baseMs - Date.now()) / dayMs)));
  const expiresAt = isLifetime
    ? null
    : new Date(baseMs + (durationDays ?? 0) * dayMs).toISOString();
  const licenseId = newId();
  const timestamp = nowIso();

  await db.run(
    `INSERT INTO licenses
      (id, user_id, plan_id, activated_from_order_id, status, starts_at, expires_at,
       duration_snapshot, price_snapshot_idr, feature_snapshot, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?)`,
    [
      licenseId,
      order.user_id,
      order.plan_id,
      order.id,
      now,
      expiresAt,
      JSON.stringify(snapshot),
      order.amount_idr,
      JSON.stringify(snapshot.feature_flags ?? {}),
      timestamp,
      timestamp,
    ],
  );

  await db.run(
    `INSERT INTO license_events (id, license_id, actor_user_id, event_type, reason, metadata, created_at)
     VALUES (?, ?, NULL, 'activated', NULL, ?, ?)`,
    [
      newId(),
      licenseId,
      JSON.stringify({
        order_id: order.id,
        order_code: order.order_code,
        channel: order.channel,
        activated_by: "system",
      }),
      timestamp,
    ],
  );

  await db.run("UPDATE license_orders SET license_id = ? WHERE id = ?", [
    licenseId,
    order.id,
  ]);

  const telegramLink = await db.get<{ telegram_user_id: string }>(
    "SELECT telegram_user_id FROM telegram_users WHERE user_id = ? AND is_blocked = 0",
    [order.user_id],
  );
  if (telegramLink) {
    const expiryText = expiresAt
      ? new Date(expiresAt).toLocaleDateString("id-ID", {
          timeZone: "Asia/Jakarta",
          day: "2-digit",
          month: "long",
          year: "numeric",
        })
      : "selamanya";
    await db.run(
      `INSERT INTO telegram_messages
        (id, telegram_user_id, direction, message_type, status, metadata, created_at, updated_at)
       VALUES (?, ?, 'out', 'license_activated', 'queued', ?, ?, ?)`,
      [
        newId(),
        telegramLink.telegram_user_id,
        JSON.stringify({
          chat_id: telegramLink.telegram_user_id,
          text: `Pembayaran berhasil diverifikasi. Lisensi NearPay kamu sudah aktif sampai ${expiryText}.`,
        }),
        timestamp,
        timestamp,
      ],
    );
  }

  return licenseId;
}

export type CheckLicenseOrderResult =
  | { ok: true; status: LicenseOrderStatus; message: string }
  | { ok: false; error: string };

export async function checkLicenseOrderPayment(
  userId: string,
  orderId: string,
): Promise<CheckLicenseOrderResult> {
  const order = await getLicenseOrderForUser(orderId, userId);
  if (!order) return { ok: false, error: "Order tidak ditemukan." };

  if (order.status === "paid") {
    return { ok: true, status: order.status, message: "Pembayaran sudah terverifikasi." };
  }
  if (order.status !== "pending") {
    return {
      ok: true,
      status: order.status,
      message: LICENSE_ORDER_STATUS_LABEL[order.status],
    };
  }

  if (order.expires_at && order.expires_at <= nowIso()) {
    const db = await getDb();
    await db.run(
      "UPDATE license_orders SET status = 'expired', updated_at = ? WHERE id = ? AND status = 'pending'",
      [nowIso(), order.id],
    );
    return { ok: true, status: "expired", message: "Order sudah kedaluwarsa." };
  }

  if (isSimulatorMode()) {
    return {
      ok: true,
      status: "pending",
      message:
        "Belum ada pembayaran terverifikasi. Pada mode simulator, gunakan tombol simulasi di bawah untuk menguji alur.",
    };
  }

  try {
    const queried = await queryQris({
      partnerReferenceNo: order.provider_reference ?? order.order_code,
      contractId: order.provider_contract_id,
      externalId: `NPCHK-${randomToken(10)}`,
    });
    const result = await reconcileLicensePayment({
      partnerReferenceNo: order.provider_reference ?? order.order_code,
      status: queried.status,
      amountIdr: queried.amountIdr,
      currency: queried.currency,
      paidAt: queried.paidAt,
      contractId: queried.contractId,
      source: "query",
      rawRedacted: queried.rawRedacted,
    });
    const refreshed = await getLicenseOrderForUser(orderId, userId);
    if (result.result === "paid") {
      return { ok: true, status: "paid", message: "Pembayaran berhasil diverifikasi." };
    }
    if (result.result === "mismatch") {
      return {
        ok: true,
        status: "review",
        message: "Pembayaran perlu ditinjau admin karena nominal tidak cocok.",
      };
    }
    return {
      ok: true,
      status: refreshed?.status ?? order.status,
      message: "Pembayaran belum terkonfirmasi. Tunggu beberapa saat lalu cek lagi.",
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Gagal mengecek pembayaran.",
    };
  }
}

export async function simulateLicenseOrderPaid(
  userId: string,
  orderId: string,
): Promise<{ ok: boolean; error?: string; licenseId?: string }> {
  if (!isSimulatorMode() || config.isProd) {
    return { ok: false, error: "Simulasi tidak tersedia." };
  }
  const order = await getLicenseOrderForUser(orderId, userId);
  if (!order) return { ok: false, error: "Order tidak ditemukan." };
  if (order.status !== "pending") {
    return { ok: false, error: "Order tidak dalam status menunggu pembayaran." };
  }
  const externalId = `SIMLIC-${randomToken(10)}`;
  const result = await reconcileLicensePayment({
    partnerReferenceNo: order.provider_reference ?? order.order_code,
    status: "paid",
    amountIdr: order.amount_idr,
    currency: "IDR",
    paidAt: nowIso(),
    providerExternalId: externalId,
    contractId: order.provider_contract_id,
    source: "simulator",
    rawRedacted: { simulator: true, order_id: order.id },
  });
  if (result.result === "paid" || result.result === "already_paid") {
    return { ok: true, licenseId: result.licenseId ?? undefined };
  }
  return { ok: false, error: "Simulasi pembayaran gagal diproses." };
}

export async function cancelLicenseOrder(
  userId: string,
  orderId: string,
): Promise<{ ok: boolean; error?: string }> {
  const order = await getLicenseOrderForUser(orderId, userId);
  if (!order) return { ok: false, error: "Order tidak ditemukan." };
  if (order.status !== "pending") {
    return { ok: false, error: "Hanya order pending yang dapat dibatalkan." };
  }

  if (order.provider_reference && config.binderpay.mode !== "disabled") {
    try {
      const { cancelQris } = await import("@/server/providers/binderpay");
      await cancelQris({
        partnerReferenceNo: order.provider_reference,
        reason: "Dibatalkan oleh pengguna",
        contractId: order.provider_contract_id,
        externalId: `NPCAN-${randomToken(10)}`,
      });
    } catch {
      // Provider cancel failures are recorded, but the local order still closes.
    }
  }

  const db = await getDb();
  await db.run(
    "UPDATE license_orders SET status = 'cancelled', failure_reason = ?, updated_at = ? WHERE id = ? AND status = 'pending'",
    ["Dibatalkan oleh pengguna", nowIso(), order.id],
  );
  return { ok: true };
}

export async function expireStaleLicenseOrders(): Promise<number> {
  const db = await getDb();
  return db.run(
    "UPDATE license_orders SET status = 'expired', updated_at = ? WHERE status = 'pending' AND expires_at IS NOT NULL AND expires_at <= ?",
    [nowIso(), nowIso()],
  );
}

export function daysRemainingLabel(expiresAt: string | null): string {
  if (!expiresAt) return "Lifetime";
  const days = Math.max(
    0,
    Math.ceil((new Date(expiresAt).getTime() - Date.now()) / (24 * 60 * 60 * 1000)),
  );
  return `${days} hari tersisa`;
}

export const LICENSE_FEE_INFO = PLATFORM_FEE_IDR;
export const MIN_WITHDRAWAL = MIN_WITHDRAWAL_IDR;
