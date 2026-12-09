import {
  MIN_WITHDRAWAL_IDR,
  type WithdrawalStatus,
  WITHDRAWAL_STATUS_LABEL,
} from "@/shared";
import { getDb, transaction, type Db } from "@/server/db";
import {
  decryptString,
  encryptString,
  newId,
  nowIso,
} from "@/server/crypto";
import { parseJsonObject } from "@/server/json";

export interface LedgerEntry {
  id: string;
  user_id: string;
  entry_type: string;
  amount_idr: number;
  reference_type: string;
  reference_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

interface LedgerRow extends Omit<LedgerEntry, "metadata"> {
  metadata: string;
}

export interface WithdrawalDestination {
  bankName: string;
  accountNumber: string;
  accountName: string;
}

export interface WithdrawalRequest {
  id: string;
  user_id: string;
  amount_idr: number;
  status: WithdrawalStatus;
  destination: WithdrawalDestination | null;
  reviewer_id: string | null;
  review_note: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

interface WithdrawalRow
  extends Omit<WithdrawalRequest, "destination"> {
  destination_encrypted: string;
}

export const LEDGER_ENTRY_LABEL: Record<string, string> = {
  qris_settlement: "Settlement transaksi QRIS",
  platform_fee: "Biaya platform",
  withdrawal_reserve: "Reservasi penarikan",
  withdrawal_release: "Pengembalian reservasi",
  admin_adjustment: "Penyesuaian admin",
};

export async function postLedger(
  db: Db,
  input: {
    userId: string;
    entryType: string;
    amountIdr: number;
    referenceType: string;
    referenceId: string;
    idempotencyKey: string;
    metadata?: Record<string, unknown>;
  },
): Promise<boolean> {
  const timestamp = nowIso();
  await db.run(
    "INSERT INTO wallets (user_id, currency, cached_balance_idr, created_at, updated_at) VALUES (?, 'IDR', 0, ?, ?) ON CONFLICT(user_id) DO NOTHING",
    [input.userId, timestamp, timestamp],
  );
  const inserted = await db.run(
    `INSERT INTO wallet_ledger
      (id, user_id, entry_type, amount_idr, reference_type, reference_id, idempotency_key, metadata, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(idempotency_key) DO NOTHING`,
    [
      newId(),
      input.userId,
      input.entryType,
      input.amountIdr,
      input.referenceType,
      input.referenceId,
      input.idempotencyKey,
      JSON.stringify(input.metadata ?? {}),
      timestamp,
    ],
  );
  if (inserted === 0) return false;
  await db.run(
    "UPDATE wallets SET cached_balance_idr = cached_balance_idr + ?, updated_at = ? WHERE user_id = ?",
    [input.amountIdr, timestamp, input.userId],
  );
  return true;
}

export async function getWalletBalance(userId: string): Promise<number> {
  const db = await getDb();
  const row = await db.get<{ balance: number }>(
    "SELECT COALESCE(SUM(amount_idr), 0) as balance FROM wallet_ledger WHERE user_id = ?",
    [userId],
  );
  return Number(row?.balance ?? 0);
}

export async function listWalletLedger(
  userId: string,
  options: { limit?: number; page?: number } = {},
): Promise<LedgerEntry[]> {
  const db = await getDb();
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 100);
  const page = Math.max(options.page ?? 1, 1);
  const rows = await db.all<LedgerRow>(
    "SELECT * FROM wallet_ledger WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?",
    [userId, limit, (page - 1) * limit],
  );
  return rows.map((row) => ({ ...row, metadata: parseJsonObject(row.metadata) }));
}

export async function createWithdrawal(input: {
  userId: string;
  amountIdr: number;
  destination: WithdrawalDestination;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const amount = Math.round(input.amountIdr);
  if (!Number.isSafeInteger(amount) || amount < MIN_WITHDRAWAL_IDR) {
    return {
      ok: false,
      error: `Minimum penarikan Rp${MIN_WITHDRAWAL_IDR.toLocaleString("id-ID")}.`,
    };
  }
  const bankName = input.destination.bankName.trim();
  const accountNumber = input.destination.accountNumber.trim();
  const accountName = input.destination.accountName.trim();
  if (!bankName || !accountNumber || !accountName) {
    return { ok: false, error: "Data rekening tujuan wajib diisi lengkap." };
  }
  if (accountNumber.length < 4 || accountNumber.length > 40) {
    return { ok: false, error: "Nomor rekening tidak valid." };
  }

  try {
    const id = await transaction(async (db) => {
      const balance = await getWalletBalance(input.userId);
      if (amount > balance) {
        throw new Error("Saldo tidak mencukupi untuk penarikan ini.");
      }
      const timestamp = nowIso();
      const withdrawalId = newId();
      const destination: WithdrawalDestination = {
        bankName,
        accountNumber,
        accountName,
      };
      await db.run(
        `INSERT INTO withdrawal_requests
          (id, user_id, amount_idr, status, destination_encrypted, created_at, updated_at)
         VALUES (?, ?, ?, 'pending', ?, ?, ?)`,
        [
          withdrawalId,
          input.userId,
          amount,
          encryptString(JSON.stringify(destination)),
          timestamp,
          timestamp,
        ],
      );
      await postLedger(db, {
        userId: input.userId,
        entryType: "withdrawal_reserve",
        amountIdr: -amount,
        referenceType: "withdrawal",
        referenceId: withdrawalId,
        idempotencyKey: `withdrawal:${withdrawalId}:reserve`,
      });
      return withdrawalId;
    });
    return { ok: true, id };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Gagal membuat penarikan.",
    };
  }
}

function toWithdrawal(row: WithdrawalRow, includeDestination: boolean): WithdrawalRequest {
  let destination: WithdrawalDestination | null = null;
  if (includeDestination) {
    try {
      destination = JSON.parse(
        decryptString(row.destination_encrypted),
      ) as WithdrawalDestination;
    } catch {
      destination = null;
    }
  }
  return { ...row, destination };
}

export async function listUserWithdrawals(
  userId: string,
  limit = 20,
): Promise<WithdrawalRequest[]> {
  const db = await getDb();
  const rows = await db.all<WithdrawalRow>(
    "SELECT * FROM withdrawal_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
    [userId, limit],
  );
  return rows.map((row) => toWithdrawal(row, false));
}

export async function listAllWithdrawals(limit = 50): Promise<
  Array<WithdrawalRequest & { user_email: string }>
> {
  const db = await getDb();
  const rows = await db.all<WithdrawalRow & { user_email: string }>(
    `SELECT w.*, u.email as user_email
     FROM withdrawal_requests w
     JOIN users u ON u.id = w.user_id
     ORDER BY w.created_at DESC LIMIT ?`,
    [limit],
  );
  return rows.map((row) => ({
    ...toWithdrawal(row, true),
    user_email: row.user_email,
  }));
}

export async function getWithdrawalForUser(
  userId: string,
  withdrawalId: string,
): Promise<WithdrawalRequest | null> {
  const db = await getDb();
  const row = await db.get<WithdrawalRow>(
    "SELECT * FROM withdrawal_requests WHERE id = ? AND user_id = ?",
    [withdrawalId, userId],
  );
  return row ? toWithdrawal(row, false) : null;
}

export async function reviewWithdrawal(input: {
  adminUserId: string;
  withdrawalId: string;
  decision: "complete" | "reject";
  note: string;
}): Promise<
  { ok: true; status: WithdrawalStatus } | { ok: false; error: string }
> {
  try {
    return await transaction(async (db) => {
      const lock = db.dialect === "postgres" ? " FOR UPDATE" : "";
      const row = await db.get<WithdrawalRow>(
        `SELECT * FROM withdrawal_requests WHERE id = ?${lock}`,
        [input.withdrawalId],
      );
      if (!row) throw new Error("Permintaan penarikan tidak ditemukan.");
      if (row.status !== "pending") {
        throw new Error("Permintaan ini sudah diproses.");
      }
      const timestamp = nowIso();
      if (input.decision === "complete") {
        await db.run(
          "UPDATE withdrawal_requests SET status = 'completed', reviewer_id = ?, review_note = ?, paid_at = ?, updated_at = ? WHERE id = ? AND status = 'pending'",
          [
            input.adminUserId,
            input.note.trim() || null,
            timestamp,
            timestamp,
            row.id,
          ],
        );
        return { ok: true as const, status: "completed" as const };
      }
      await db.run(
        "UPDATE withdrawal_requests SET status = 'rejected', reviewer_id = ?, review_note = ?, updated_at = ? WHERE id = ? AND status = 'pending'",
        [input.adminUserId, input.note.trim() || null, timestamp, row.id],
      );
      await postLedger(db, {
        userId: row.user_id,
        entryType: "withdrawal_release",
        amountIdr: row.amount_idr,
        referenceType: "withdrawal",
        referenceId: row.id,
        idempotencyKey: `withdrawal:${row.id}:release`,
      });
      return { ok: true as const, status: "rejected" as const };
    });
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Gagal memproses penarikan.",
    };
  }
}

export function withdrawalStatusLabel(status: WithdrawalStatus): string {
  return WITHDRAWAL_STATUS_LABEL[status] ?? status;
}

export function maskAccountNumber(accountNumber: string): string {
  if (accountNumber.length <= 4) return "****";
  return `${"*".repeat(accountNumber.length - 4)}${accountNumber.slice(-4)}`;
}
