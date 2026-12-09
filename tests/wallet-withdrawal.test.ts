import { beforeAll, expect, it } from "vitest";
import { getDb } from "@/server/db";
import { newId, nowIso } from "@/server/crypto";
import {
  createWithdrawal,
  getWalletBalance,
  listWalletLedger,
  postLedger,
  reviewWithdrawal,
} from "@/server/services/wallet";
import { describeDb } from "./db-gate";
import { bootstrapDb, createUser } from "./helpers";

async function fundWallet(userId: string, amountIdr: number): Promise<void> {
  const db = await getDb();
  await postLedger(db, {
    userId,
    entryType: "qris_settlement",
    amountIdr,
    referenceType: "seed",
    referenceId: newId(),
    idempotencyKey: `seed:${userId}:${randomSuffix()}`,
  });
}

let suffix = 0;
function randomSuffix(): string {
  suffix += 1;
  return `${nowIso()}-${suffix}`;
}

beforeAll(async () => {
  if (!process.env.TEST_DATABASE_URL) return;
  await bootstrapDb();
});

describeDb("withdrawal reservation ledger", () => {
  it("reserves balance, releases on rejection, and blocks double review", async () => {
    const user = await createUser();
    await fundWallet(user.userId, 100_000);
    expect(await getWalletBalance(user.userId)).toBe(100_000);

    const created = await createWithdrawal({
      userId: user.userId,
      amountIdr: 60_000,
      destination: {
        bankName: "BCA",
        accountNumber: "1234567890",
        accountName: "Test User",
      },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    expect(await getWalletBalance(user.userId)).toBe(40_000);
    const reserved = (await listWalletLedger(user.userId)).some(
      (entry) =>
        entry.entry_type === "withdrawal_reserve" &&
        entry.reference_id === created.id &&
        entry.amount_idr === -60_000,
    );
    expect(reserved).toBe(true);

    const rejected = await reviewWithdrawal({
      adminUserId: user.userId,
      withdrawalId: created.id,
      decision: "reject",
      note: "Data rekening tidak valid",
    });
    expect(rejected.ok).toBe(true);
    expect(await getWalletBalance(user.userId)).toBe(100_000);

    const doubleReview = await reviewWithdrawal({
      adminUserId: user.userId,
      withdrawalId: created.id,
      decision: "reject",
      note: "Coba lagi",
    });
    expect(doubleReview.ok).toBe(false);
    expect(await getWalletBalance(user.userId)).toBe(100_000);
  });

  it("keeps the reservation when a withdrawal is completed", async () => {
    const user = await createUser();
    await fundWallet(user.userId, 80_000);

    const created = await createWithdrawal({
      userId: user.userId,
      amountIdr: 50_000,
      destination: {
        bankName: "Mandiri",
        accountNumber: "9876543210",
        accountName: "Test User",
      },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const completed = await reviewWithdrawal({
      adminUserId: user.userId,
      withdrawalId: created.id,
      decision: "complete",
      note: "Transfer ref 123",
    });
    expect(completed.ok).toBe(true);
    expect(await getWalletBalance(user.userId)).toBe(30_000);

    const db = await getDb();
    const row = await db.get<{ status: string }>(
      "SELECT status FROM withdrawal_requests WHERE id = ?",
      [created.id],
    );
    expect(row?.status).toBe("completed");
  });

  it("rejects withdrawals below the minimum", async () => {
    const user = await createUser();
    await fundWallet(user.userId, 100_000);
    const result = await createWithdrawal({
      userId: user.userId,
      amountIdr: 49_999,
      destination: {
        bankName: "BCA",
        accountNumber: "1234567890",
        accountName: "Test User",
      },
    });
    expect(result.ok).toBe(false);
    expect(await getWalletBalance(user.userId)).toBe(100_000);
  });
});
