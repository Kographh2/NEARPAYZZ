import { beforeAll, expect, it } from "vitest";
import { handleBinderPayCallback } from "@/server/api/binderpay-callback";
import { getDb } from "@/server/db";
import { getWalletBalance } from "@/server/services/wallet";
import { describeDb } from "./db-gate";
import {
  bootstrapDb,
  createLicenseFor,
  createProjectFor,
  createUser,
  insertPendingTransaction,
} from "./helpers";

interface CallbackInput {
  reference: string;
  amount: string;
  externalId: string;
  status?: string;
}

function callbackRequest(input: CallbackInput): Request {
  return new Request("http://localhost/v1.0/qr/qr-mpm-notify", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-external-id": input.externalId,
    },
    body: JSON.stringify({
      originalPartnerReferenceNo: input.reference,
      latestTransactionStatus: input.status ?? "00",
      amount: { value: input.amount, currency: "IDR" },
      additionalInfo: { contractId: "SIM-CONTRACT" },
    }),
  });
}

async function transactionStatus(transactionId: string): Promise<string> {
  const db = await getDb();
  const row = await db.get<{ status: string }>(
    "SELECT status FROM transactions WHERE id = ?",
    [transactionId],
  );
  return row?.status ?? "";
}

beforeAll(async () => {
  if (!process.env.TEST_DATABASE_URL) return;
  await bootstrapDb();
});

describeDb("BinderPay callback reconciliation", () => {
  it("credits settlement and fee once, and deduplicates retries", async () => {
    const user = await createUser();
    const { projectId } = await createProjectFor(user.userId);
    await createLicenseFor(user.userId);
    const txn = await insertPendingTransaction({
      userId: user.userId,
      projectId,
      amountIdr: 50_000,
    });

    const first = await handleBinderPayCallback(
      callbackRequest({
        reference: txn.providerReference,
        amount: "50000.00",
        externalId: "callback-ext-001",
      }),
    );
    expect(first.status).toBe(200);
    expect(await transactionStatus(txn.transactionId)).toBe("paid");
    expect(await getWalletBalance(user.userId)).toBe(49_900);

    const duplicate = await handleBinderPayCallback(
      callbackRequest({
        reference: txn.providerReference,
        amount: "50000.00",
        externalId: "callback-ext-001",
      }),
    );
    expect(duplicate.status).toBe(200);
    expect(await getWalletBalance(user.userId)).toBe(49_900);

    const db = await getDb();
    const ledgerCount = await db.get<{ count: number }>(
      "SELECT COUNT(*) as count FROM wallet_ledger WHERE user_id = ?",
      [user.userId],
    );
    expect(Number(ledgerCount?.count)).toBe(2);
  });

  it("flags amount mismatch for manual review instead of crediting", async () => {
    const user = await createUser();
    const { projectId } = await createProjectFor(user.userId);
    await createLicenseFor(user.userId);
    const txn = await insertPendingTransaction({
      userId: user.userId,
      projectId,
      amountIdr: 50_000,
    });

    const response = await handleBinderPayCallback(
      callbackRequest({
        reference: txn.providerReference,
        amount: "45000.00",
        externalId: "callback-ext-002",
      }),
    );
    expect(response.status).toBe(200);
    expect(await transactionStatus(txn.transactionId)).toBe("review");
    expect(await getWalletBalance(user.userId)).toBe(0);
  });

  it("ignores callbacks for unknown references", async () => {
    const response = await handleBinderPayCallback(
      callbackRequest({
        reference: "NP-TRX-UNKNOWN",
        amount: "10000.00",
        externalId: "callback-ext-unknown",
      }),
    );
    expect(response.status).toBe(200);
  });
});
