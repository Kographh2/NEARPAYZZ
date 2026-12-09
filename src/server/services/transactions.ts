import {
  MAX_TRANSACTION_AMOUNT_IDR,
  PLATFORM_FEE_IDR,
  TRANSACTION_EXPIRY_MINUTES,
  type TransactionStatus,
} from "@/shared";
import {
  getDb,
  transaction,
  type Db,
  type DbParam,
} from "@/server/db";
import { generateOrderCode, newId, nowIso, randomToken } from "@/server/crypto";
import { parseJsonObject } from "@/server/json";
import {
  cancelQris,
  generateQris,
  isSimulatorMode,
  queryQris,
  type ProviderPaymentStatus,
} from "@/server/providers/binderpay";
import { config } from "@/server/config";
import { getLicenseState } from "@/server/services/licenses";
import { postLedger } from "@/server/services/wallet";
import { enqueueWebhookEvent } from "@/server/services/webhooks";
import { ServiceError } from "@/server/errors";
import type { Project } from "@/server/services/projects";

export interface DeveloperTransaction {
  id: string;
  project_id: string;
  user_id: string;
  external_id: string;
  provider_reference: string;
  amount_idr: number;
  description: string | null;
  status: TransactionStatus;
  qr_url: string | null;
  qr_content: string | null;
  provider_payload_redacted: Record<string, unknown>;
  expires_at: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

interface TransactionRow
  extends Omit<DeveloperTransaction, "provider_payload_redacted"> {
  provider_payload_redacted: string;
}

export interface PublicTransaction {
  id: string;
  externalId: string;
  amountIdr: number;
  description: string | null;
  status: TransactionStatus;
  qrUrl: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  createdAt: string;
}

function toTransaction(row: TransactionRow): DeveloperTransaction {
  return {
    ...row,
    provider_payload_redacted: parseJsonObject(row.provider_payload_redacted),
  };
}

export function serializeTransaction(txn: DeveloperTransaction): PublicTransaction {
  return {
    id: txn.id,
    externalId: txn.external_id,
    amountIdr: txn.amount_idr,
    description: txn.description,
    status: txn.status,
    qrUrl: txn.qr_url,
    expiresAt: txn.expires_at,
    paidAt: txn.paid_at,
    createdAt: txn.created_at,
  };
}

const EXTERNAL_ID_PATTERN = /^[A-Za-z0-9._:-]{1,64}$/;

export async function assertLicenseActive(userId: string): Promise<void> {
  const state = await getLicenseState(userId);
  if (state.locked) {
    throw new ServiceError(
      "LICENSE_REQUIRED",
      "Lisensi aktif diperlukan untuk operasi ini.",
      403,
    );
  }
}

function assertProjectUsable(project: Project): void {
  if (project.status === "suspended" || project.status === "terminated") {
    throw new ServiceError("PROJECT_INACTIVE", "Project sedang tidak aktif.", 403);
  }
  if (project.status === "rejected") {
    throw new ServiceError("PROJECT_REJECTED", "Project tidak disetujui.", 403);
  }
}

export async function getTransactionByProviderReference(
  providerReference: string,
): Promise<DeveloperTransaction | null> {
  const db = await getDb();
  const row = await db.get<TransactionRow>(
    "SELECT * FROM transactions WHERE provider_reference = ?",
    [providerReference],
  );
  return row ? toTransaction(row) : null;
}

export async function getTransactionByIdForProject(
  transactionId: string,
  projectId: string,
): Promise<DeveloperTransaction | null> {
  const db = await getDb();
  const row = await db.get<TransactionRow>(
    "SELECT * FROM transactions WHERE id = ? AND project_id = ?",
    [transactionId, projectId],
  );
  return row ? toTransaction(row) : null;
}

export async function getTransactionForUser(
  transactionId: string,
  userId: string,
): Promise<DeveloperTransaction | null> {
  const db = await getDb();
  const row = await db.get<TransactionRow>(
    `SELECT t.* FROM transactions t
     JOIN projects p ON p.id = t.project_id
     WHERE t.id = ? AND p.owner_user_id = ?`,
    [transactionId, userId],
  );
  return row ? toTransaction(row) : null;
}

export type CreateTransactionResult = {
  transaction: DeveloperTransaction;
  reused: boolean;
};

export async function createDeveloperTransaction(input: {
  userId: string;
  project: Project;
  externalId: string;
  amountIdr: number;
  description?: string | null;
}): Promise<CreateTransactionResult> {
  await assertLicenseActive(input.userId);
  assertProjectUsable(input.project);

  const externalId = input.externalId.trim();
  if (!EXTERNAL_ID_PATTERN.test(externalId)) {
    throw new ServiceError(
      "INVALID_EXTERNAL_ID",
      "externalId harus 1-64 karakter alfanumerik, titik, garis bawah, titik dua, atau strip.",
    );
  }
  const amount = Math.round(input.amountIdr);
  if (
    !Number.isSafeInteger(amount) ||
    amount < 1 ||
    amount > MAX_TRANSACTION_AMOUNT_IDR
  ) {
    throw new ServiceError(
      "INVALID_AMOUNT",
      `Nominal harus bilangan bulat antara 1 dan ${MAX_TRANSACTION_AMOUNT_IDR} IDR.`,
    );
  }
  if (input.project.owner_user_id !== input.userId) {
    throw new ServiceError("FORBIDDEN", "Project bukan milik akun ini.", 403);
  }

  const db = await getDb();
  const existing = await db.get<TransactionRow>(
    "SELECT * FROM transactions WHERE project_id = ? AND external_id = ?",
    [input.project.id, externalId],
  );
  if (existing) {
    return { transaction: toTransaction(existing), reused: true };
  }

  const timestamp = nowIso();
  const transactionId = newId();
  const providerReference = generateOrderCode("NP-TRX");
  const providerExternalId = `NPTX-${randomToken(12)}`;
  const localExpiresAt = new Date(
    Date.now() + TRANSACTION_EXPIRY_MINUTES * 60 * 1000,
  ).toISOString();

  await db.run(
    `INSERT INTO transactions
      (id, project_id, user_id, external_id, provider_reference, provider_external_id,
       amount_idr, description, status, expires_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
    [
      transactionId,
      input.project.id,
      input.userId,
      externalId,
      providerReference,
      providerExternalId,
      amount,
      input.description?.trim().slice(0, 200) || null,
      localExpiresAt,
      timestamp,
      timestamp,
    ],
  );

  try {
    const generated = await generateQris({
      partnerReferenceNo: providerReference,
      amountIdr: amount,
      expiresAt: localExpiresAt,
      externalId: providerExternalId,
    });

    if (generated.amountIdr !== null && generated.amountIdr !== amount) {
      await db.run(
        `UPDATE transactions SET status = 'review', provider_payload_redacted = ?, updated_at = ?
         WHERE id = ?`,
        [
          JSON.stringify({
            ...generated.rawRedacted,
            mismatch: {
              requestedAmount: amount,
              providerAmount: generated.amountIdr,
            },
          }),
          nowIso(),
          transactionId,
        ],
      );
      throw new ServiceError(
        "PROVIDER_AMOUNT_MISMATCH",
        "Nominal QRIS dari provider tidak cocok dan ditandai untuk review.",
        502,
      );
    }

    await db.run(
      `UPDATE transactions
       SET qr_url = ?, qr_content = ?, provider_payload_redacted = ?, expires_at = ?, updated_at = ?
       WHERE id = ?`,
      [
        generated.qrUrl,
        generated.qrContent,
        JSON.stringify(generated.rawRedacted),
        generated.expiresAt ?? localExpiresAt,
        nowIso(),
        transactionId,
      ],
    );
  } catch (error) {
    await db.run(
      "UPDATE transactions SET status = 'failed', updated_at = ? WHERE id = ? AND status = 'pending'",
      [nowIso(), transactionId],
    );
    if (error instanceof ServiceError) throw error;
    throw new ServiceError(
      "PROVIDER_ERROR",
      error instanceof Error ? error.message : "Gagal membuat QRIS.",
      502,
    );
  }

  const refreshed = await db.get<TransactionRow>(
    "SELECT * FROM transactions WHERE id = ?",
    [transactionId],
  );
  return { transaction: toTransaction(refreshed as TransactionRow), reused: false };
}

interface ReconcileTransactionInput {
  partnerReferenceNo: string;
  status: ProviderPaymentStatus;
  amountIdr: number | null;
  currency: string | null;
  paidAt: string | null;
  contractId?: string | null;
  source: "callback" | "query" | "simulator";
  rawRedacted?: Record<string, unknown>;
}

export type ReconcileTransactionResult =
  | { result: "not_found" }
  | { result: "paid"; transactionId: string }
  | { result: "already_paid"; transactionId: string }
  | { result: "pending"; transactionId: string }
  | { result: "mismatch"; transactionId: string }
  | { result: "closed"; transactionId: string }
  | { result: "ignored"; transactionId: string };

export async function reconcileTransactionPayment(
  input: ReconcileTransactionInput,
  dbOverride?: Db,
): Promise<ReconcileTransactionResult> {
  void input.source;

  const run = async (
    db: Db,
    lockRow: boolean,
  ): Promise<ReconcileTransactionResult> => {
    const lock = lockRow && db.dialect === "postgres" ? " FOR UPDATE" : "";
    const row = await db.get<TransactionRow>(
      `SELECT * FROM transactions WHERE provider_reference = ?${lock}`,
      [input.partnerReferenceNo],
    );
    if (!row) return { result: "not_found" };
    const txn = toTransaction(row);

    if (input.status === "pending" || input.status === "unknown") {
      return { result: "pending", transactionId: txn.id };
    }

    if (input.status === "paid") {
      if (txn.status === "paid") {
        return { result: "already_paid", transactionId: txn.id };
      }
      if (txn.status !== "pending") {
        if (txn.status === "review") {
          return { result: "mismatch", transactionId: txn.id };
        }
        await db.run(
          "UPDATE transactions SET status = 'review', updated_at = ? WHERE id = ?",
          [nowIso(), txn.id],
        );
        return { result: "closed", transactionId: txn.id };
      }

      const amountMismatch = input.amountIdr === null || input.amountIdr !== txn.amount_idr;
      const currencyMismatch =
        input.currency !== null && input.currency.toUpperCase() !== "IDR";
      if (amountMismatch || currencyMismatch) {
        await db.run(
          "UPDATE transactions SET status = 'review', provider_payload_redacted = ?, updated_at = ? WHERE id = ?",
          [
            JSON.stringify({
              mismatch: {
                expectedAmount: txn.amount_idr,
                providerAmount: input.amountIdr,
                providerCurrency: input.currency,
              },
            }),
            nowIso(),
            txn.id,
          ],
        );
        return { result: "mismatch", transactionId: txn.id };
      }

      const paidAt = input.paidAt ?? nowIso();
      await db.run(
        `UPDATE transactions SET status = 'paid', paid_at = ?, provider_payload_redacted = ?, updated_at = ?
         WHERE id = ? AND status = 'pending'`,
        [paidAt, JSON.stringify(input.rawRedacted ?? {}), nowIso(), txn.id],
      );

      await postLedger(db, {
        userId: txn.user_id,
        entryType: "qris_settlement",
        amountIdr: txn.amount_idr,
        referenceType: "transaction",
        referenceId: txn.id,
        idempotencyKey: `transaction:${txn.id}:settlement`,
        metadata: { project_id: txn.project_id, external_id: txn.external_id },
      });
      await postLedger(db, {
        userId: txn.user_id,
        entryType: "platform_fee",
        amountIdr: -PLATFORM_FEE_IDR,
        referenceType: "transaction",
        referenceId: txn.id,
        idempotencyKey: `transaction:${txn.id}:fee`,
        metadata: {
          project_id: txn.project_id,
          external_id: txn.external_id,
          note: "Biaya platform per transaksi sukses",
        },
      });

      await enqueueWebhookEvent(db, {
        projectId: txn.project_id,
        eventType: "transaction.paid",
        idempotencyKey: `transaction:${txn.id}:paid`,
        payload: {
          type: "transaction.paid",
          created_at: paidAt,
          data: {
            id: txn.id,
            externalId: txn.external_id,
            amountIdr: txn.amount_idr,
            status: "paid",
            paidAt,
            projectId: txn.project_id,
          },
        },
      });
      return { result: "paid", transactionId: txn.id };
    }

    if (txn.status !== "pending") {
      return { result: "ignored", transactionId: txn.id };
    }

    const targetStatus: TransactionStatus =
      input.status === "expired"
        ? "expired"
        : input.status === "cancelled"
          ? "cancelled"
          : input.status === "refunded"
            ? "review"
            : "failed";
    await db.run(
      "UPDATE transactions SET status = ?, updated_at = ? WHERE id = ? AND status = 'pending'",
      [targetStatus, nowIso(), txn.id],
    );

    if (targetStatus === "expired" || targetStatus === "cancelled") {
      await enqueueWebhookEvent(db, {
        projectId: txn.project_id,
        eventType: targetStatus === "expired" ? "transaction.expired" : "transaction.cancelled",
        idempotencyKey: `transaction:${txn.id}:${targetStatus}`,
        payload: {
          type: targetStatus === "expired" ? "transaction.expired" : "transaction.cancelled",
          created_at: nowIso(),
          data: {
            id: txn.id,
            externalId: txn.external_id,
            amountIdr: txn.amount_idr,
            status: targetStatus,
            projectId: txn.project_id,
          },
        },
      });
    }
    return { result: "ignored", transactionId: txn.id };
  };

  if (dbOverride) return run(dbOverride, false);
  return transaction((db) => run(db, true));
}

export async function checkDeveloperTransaction(
  transactionId: string,
  projectId: string,
): Promise<DeveloperTransaction> {
  const txn = await getTransactionByIdForProject(transactionId, projectId);
  if (!txn) throw new ServiceError("NOT_FOUND", "Transaksi tidak ditemukan.", 404);
  if (txn.status === "pending" && txn.expires_at && txn.expires_at <= nowIso()) {
    await transaction(async (db) => {
      await db.run(
        "UPDATE transactions SET status = 'expired', updated_at = ? WHERE id = ? AND status = 'pending'",
        [nowIso(), txn.id],
      );
      await enqueueWebhookEvent(db, {
        projectId: txn.project_id,
        eventType: "transaction.expired",
        idempotencyKey: `transaction:${txn.id}:expired`,
        payload: {
          type: "transaction.expired",
          created_at: nowIso(),
          data: {
            id: txn.id,
            externalId: txn.external_id,
            amountIdr: txn.amount_idr,
            status: "expired",
            projectId: txn.project_id,
          },
        },
      });
    });
    return (await getTransactionByIdForProject(
      transactionId,
      projectId,
    )) as DeveloperTransaction;
  }

  if (txn.status !== "pending") return txn;

  if (isSimulatorMode()) {
    return txn;
  }

  try {
    const queried = await queryQris({
      partnerReferenceNo: txn.provider_reference,
      contractId: null,
      externalId: `NPCHK-${randomToken(10)}`,
    });
    await reconcileTransactionPayment({
      partnerReferenceNo: txn.provider_reference,
      status: queried.status,
      amountIdr: queried.amountIdr,
      currency: queried.currency,
      paidAt: queried.paidAt,
      contractId: queried.contractId,
      source: "query",
      rawRedacted: queried.rawRedacted,
    });
  } catch (error) {
    throw new ServiceError(
      "PROVIDER_ERROR",
      error instanceof Error ? error.message : "Gagal mengecek status ke provider.",
      502,
    );
  }

  return (await getTransactionByIdForProject(transactionId, projectId)) ?? txn;
}

export async function simulateDeveloperTransactionPaid(
  userId: string,
  transactionId: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!isSimulatorMode() || config.isProd) {
    return { ok: false, error: "Simulasi tidak tersedia." };
  }
  const txn = await getTransactionForUser(transactionId, userId);
  if (!txn) return { ok: false, error: "Transaksi tidak ditemukan." };
  if (txn.status !== "pending") {
    return { ok: false, error: "Transaksi tidak dalam status pending." };
  }
  const result = await reconcileTransactionPayment({
    partnerReferenceNo: txn.provider_reference,
    status: "paid",
    amountIdr: txn.amount_idr,
    currency: "IDR",
    paidAt: nowIso(),
    source: "simulator",
    rawRedacted: { simulator: true, transaction_id: txn.id },
  });
  if (result.result === "paid" || result.result === "already_paid") {
    return { ok: true };
  }
  return { ok: false, error: "Simulasi pembayaran gagal." };
}

export async function cancelDeveloperTransaction(
  userId: string,
  transactionId: string,
): Promise<DeveloperTransaction> {
  const txn = await getTransactionForUser(transactionId, userId);
  if (!txn) throw new ServiceError("NOT_FOUND", "Transaksi tidak ditemukan.", 404);
  if (txn.status !== "pending") {
    throw new ServiceError("INVALID_STATE", "Hanya transaksi pending yang dapat dibatalkan.", 409);
  }

  try {
    await cancelQris({
      partnerReferenceNo: txn.provider_reference,
      reason: "Dibatalkan oleh developer",
      contractId: null,
      externalId: `NPCAN-${randomToken(10)}`,
    });
  } catch (error) {
    throw new ServiceError(
      "PROVIDER_ERROR",
      error instanceof Error ? error.message : "Gagal membatalkan ke provider.",
      502,
    );
  }

  await transaction(async (db) => {
    await db.run(
      "UPDATE transactions SET status = 'cancelled', updated_at = ? WHERE id = ? AND status = 'pending'",
      [nowIso(), txn.id],
    );
    await enqueueWebhookEvent(db, {
      projectId: txn.project_id,
      eventType: "transaction.cancelled",
      idempotencyKey: `transaction:${txn.id}:cancelled`,
      payload: {
        type: "transaction.cancelled",
        created_at: nowIso(),
        data: {
          id: txn.id,
          externalId: txn.external_id,
          amountIdr: txn.amount_idr,
          status: "cancelled",
          projectId: txn.project_id,
        },
      },
    });
  });

  return (await getTransactionForUser(transactionId, userId)) as DeveloperTransaction;
}

export async function listProjectTransactions(
  projectId: string,
  options: { status?: TransactionStatus | "all"; page?: number; limit?: number } = {},
): Promise<{ rows: DeveloperTransaction[]; total: number }> {
  const db = await getDb();
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 100);
  const page = Math.max(options.page ?? 1, 1);
  const useStatus = options.status && options.status !== "all";
  const where = useStatus ? "project_id = ? AND status = ?" : "project_id = ?";
  const params: DbParam[] = useStatus
    ? [projectId, options.status as string]
    : [projectId];

  const totalRow = await db.get<{ count: number }>(
    `SELECT COUNT(*) as count FROM transactions WHERE ${where}`,
    params,
  );
  const total = Number(totalRow?.count ?? 0);
  const rows = await db.all<TransactionRow>(
    `SELECT * FROM transactions WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit],
  );
  return { rows: rows.map(toTransaction), total: Number(total) };
}

export async function listUserRecentTransactions(
  userId: string,
  limit = 5,
): Promise<DeveloperTransaction[]> {
  const db = await getDb();
  const rows = await db.all<TransactionRow>(
    `SELECT t.* FROM transactions t JOIN projects p ON p.id = t.project_id
     WHERE p.owner_user_id = ? ORDER BY t.created_at DESC LIMIT ?`,
    [userId, limit],
  );
  return rows.map(toTransaction);
}

export async function getUserTransactionStats(userId: string): Promise<{
  today: number;
  month: number;
  paidMonth: number;
  volumeMonth: number;
}> {
  const db = await getDb();
  const now = new Date();
  const monthStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
  ).toISOString();
  const dayStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  ).toISOString();

  const todayRow = await db.get<{ count: number }>(
    "SELECT COUNT(*) as count FROM transactions t JOIN projects p ON p.id = t.project_id WHERE p.owner_user_id = ? AND t.created_at >= ?",
    [userId, dayStart],
  );
  const monthRow = await db.get<{ count: number }>(
    "SELECT COUNT(*) as count FROM transactions t JOIN projects p ON p.id = t.project_id WHERE p.owner_user_id = ? AND t.created_at >= ?",
    [userId, monthStart],
  );
  const paidRow = await db.get<{ count: number; volume: number }>(
    `SELECT COUNT(*) as count, COALESCE(SUM(amount_idr), 0) as volume
     FROM transactions t JOIN projects p ON p.id = t.project_id
     WHERE p.owner_user_id = ? AND t.status = 'paid' AND t.created_at >= ?`,
    [userId, monthStart],
  );

  return {
    today: Number(todayRow?.count ?? 0),
    month: Number(monthRow?.count ?? 0),
    paidMonth: Number(paidRow?.count ?? 0),
    volumeMonth: Number(paidRow?.volume ?? 0),
  };
}

export async function expireStaleTransactions(): Promise<number> {
  return transaction(async (db) => {
    const rows = await db.all<TransactionRow>(
      "SELECT * FROM transactions WHERE status = 'pending' AND expires_at IS NOT NULL AND expires_at <= ?",
      [nowIso()],
    );
    let count = 0;
    for (const row of rows) {
      const changed = await db.run(
        "UPDATE transactions SET status = 'expired', updated_at = ? WHERE id = ? AND status = 'pending'",
        [nowIso(), row.id],
      );
      if (changed === 0) continue;
      count += 1;
      await enqueueWebhookEvent(db, {
        projectId: row.project_id,
        eventType: "transaction.expired",
        idempotencyKey: `transaction:${row.id}:expired`,
        payload: {
          type: "transaction.expired",
          created_at: nowIso(),
          data: {
            id: row.id,
            externalId: row.external_id,
            amountIdr: row.amount_idr,
            status: "expired",
            projectId: row.project_id,
          },
        },
      });
    }
    return count;
  });
}

export async function getAdminTransactions(limit = 50): Promise<Array<{
  id: string;
  amount_idr: number;
  status: TransactionStatus;
  external_id: string;
  project_name: string;
  user_email: string;
  created_at: string;
}>> {
  const db = await getDb();
  return db.all(
    `SELECT t.id, t.amount_idr, t.status, t.external_id, p.name as project_name,
            u.email as user_email, t.created_at
     FROM transactions t
     JOIN projects p ON p.id = t.project_id
     JOIN users u ON u.id = t.user_id
     ORDER BY t.created_at DESC LIMIT ?`,
    [limit],
  );
}
