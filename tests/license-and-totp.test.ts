import { beforeAll, expect, it } from "vitest";
import { getDb } from "@/server/db";
import { describeDb } from "./db-gate";
import {
  checkLicenseOrderPayment,
  reconcileLicensePayment,
} from "@/server/services/licenses";
import {
  beginTotpEnrollment,
  confirmTotpEnrollment,
  verifyAdminAssurance,
} from "@/server/services/admin-security";
import { totpCodeAt, totpStepForTime } from "@/server/totp";
import {
  bootstrapDb,
  createSessionForTest,
  createUser,
  insertLicenseOrder,
} from "./helpers";

beforeAll(async () => {
  if (!process.env.TEST_DATABASE_URL) return;
  await bootstrapDb();
});

describeDb("license order activation", () => {
  it("expires stale pending orders without contacting the provider", async () => {
    const user = await createUser();
    const order = await insertLicenseOrder({
      userId: user.userId,
      expiresInMs: -60_000,
    });

    const result = await checkLicenseOrderPayment(user.userId, order.orderId);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.status).toBe("expired");

    const db = await getDb();
    const row = await db.get<{ status: string }>(
      "SELECT status FROM license_orders WHERE id = ?",
      [order.orderId],
    );
    expect(row?.status).toBe("expired");
  });

  it("activates exactly one license when a paid callback is replayed", async () => {
    const user = await createUser();
    const order = await insertLicenseOrder({ userId: user.userId, amountIdr: 49_000 });

    const first = await reconcileLicensePayment({
      partnerReferenceNo: order.providerReference,
      status: "paid",
      amountIdr: 49_000,
      currency: "IDR",
      paidAt: null,
      source: "callback",
    });
    expect(first.result).toBe("paid");

    const second = await reconcileLicensePayment({
      partnerReferenceNo: order.providerReference,
      status: "paid",
      amountIdr: 49_000,
      currency: "IDR",
      paidAt: null,
      source: "callback",
    });
    expect(second.result).toBe("already_paid");

    const db = await getDb();
    const licenses = await db.get<{ count: number }>(
      "SELECT COUNT(*) as count FROM licenses WHERE user_id = ?",
      [user.userId],
    );
    expect(Number(licenses?.count)).toBe(1);

    const orderRow = await db.get<{ status: string; license_id: string | null }>(
      "SELECT status, license_id FROM license_orders WHERE id = ?",
      [order.orderId],
    );
    expect(orderRow?.status).toBe("paid");
    expect(orderRow?.license_id).not.toBeNull();
  });

  it("marks mismatched amounts for review", async () => {
    const user = await createUser();
    const order = await insertLicenseOrder({ userId: user.userId, amountIdr: 49_000 });

    const result = await reconcileLicensePayment({
      partnerReferenceNo: order.providerReference,
      status: "paid",
      amountIdr: 10_000,
      currency: "IDR",
      paidAt: null,
      source: "callback",
    });
    expect(result.result).toBe("mismatch");

    const db = await getDb();
    const licenses = await db.get<{ count: number }>(
      "SELECT COUNT(*) as count FROM licenses WHERE user_id = ?",
      [user.userId],
    );
    expect(Number(licenses?.count)).toBe(0);
  });
});

describeDb("admin TOTP replay protection", () => {
  it("rejects reusing the enrollment step and single-use recovery codes", async () => {
    const admin = await createUser({ role: "super_admin" });
    const sessionId = await createSessionForTest(admin.userId);

    const enrollment = await beginTotpEnrollment(admin.userId, admin.email);
    expect(enrollment.ok).toBe(true);
    if (!enrollment.ok) return;

    const step = totpStepForTime(Date.now());
    const code = totpCodeAt(enrollment.secret, step);
    const confirmed = await confirmTotpEnrollment(admin.userId, code);
    expect(confirmed.ok).toBe(true);
    if (!confirmed.ok) return;

    const replay = await verifyAdminAssurance({
      adminUserId: admin.userId,
      sessionId,
      code,
    });
    expect(replay.ok).toBe(false);

    const nextCode = totpCodeAt(enrollment.secret, step + 1);
    const fresh = await verifyAdminAssurance({
      adminUserId: admin.userId,
      sessionId,
      code: nextCode,
    });
    expect(fresh.ok).toBe(true);

    const recoveryCode = confirmed.recoveryCodes[0];
    const recoveryFirst = await verifyAdminAssurance({
      adminUserId: admin.userId,
      sessionId,
      code: recoveryCode,
    });
    expect(recoveryFirst.ok).toBe(true);

    const recoveryReuse = await verifyAdminAssurance({
      adminUserId: admin.userId,
      sessionId,
      code: recoveryCode,
    });
    expect(recoveryReuse.ok).toBe(false);
  });
});
