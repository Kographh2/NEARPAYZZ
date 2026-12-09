import { getDb, transaction } from "@/server/db";
import {
  decryptString,
  encryptString,
  hashRecoveryCode,
  newId,
  nowIso,
} from "@/server/crypto";
import {
  buildTotpUri,
  generateRecoveryCodes,
  generateTotpSecret,
  verifyTotpCode,
} from "@/server/totp";

interface TotpRow {
  admin_user_id: string;
  encrypted_secret: string;
  enabled_at: string | null;
  last_verified_at: string | null;
  last_totp_step: number | null;
  created_at: string;
}

export interface AdminSecurityState {
  enrolled: boolean;
  enabledAt: string | null;
  lastVerifiedAt: string | null;
  recoveryCodesRemaining: number;
}

export async function getAdminSecurityState(
  adminUserId: string,
): Promise<AdminSecurityState> {
  const db = await getDb();
  const row = await db.get<TotpRow>(
    "SELECT * FROM admin_totp WHERE admin_user_id = ?",
    [adminUserId],
  );
  const remaining = await db.get<{ count: number }>(
    "SELECT COUNT(*) as count FROM admin_recovery_codes WHERE admin_user_id = ? AND used_at IS NULL",
    [adminUserId],
  );
  return {
    enrolled: Boolean(row?.enabled_at),
    enabledAt: row?.enabled_at ?? null,
    lastVerifiedAt: row?.last_verified_at ?? null,
    recoveryCodesRemaining: Number(remaining?.count ?? 0),
  };
}

export async function beginTotpEnrollment(
  adminUserId: string,
  email: string,
): Promise<
  { ok: true; secret: string; uri: string } | { ok: false; error: string }
> {
  const db = await getDb();
  const existing = await db.get<TotpRow>(
    "SELECT * FROM admin_totp WHERE admin_user_id = ?",
    [adminUserId],
  );
  if (existing?.enabled_at) {
    return { ok: false, error: "TOTP sudah aktif untuk akun ini." };
  }
  const secret = generateTotpSecret();
  const timestamp = nowIso();
  if (existing) {
    await db.run(
      "UPDATE admin_totp SET encrypted_secret = ?, enabled_at = NULL, last_totp_step = NULL WHERE admin_user_id = ?",
      [encryptString(secret, "TOTP_ENCRYPTION_KEY"), adminUserId],
    );
  } else {
    await db.run(
      "INSERT INTO admin_totp (admin_user_id, encrypted_secret, created_at) VALUES (?, ?, ?)",
      [adminUserId, encryptString(secret, "TOTP_ENCRYPTION_KEY"), timestamp],
    );
  }
  return { ok: true, secret, uri: buildTotpUri(email, secret) };
}

export async function confirmTotpEnrollment(
  adminUserId: string,
  code: string,
): Promise<
  { ok: true; recoveryCodes: string[] } | { ok: false; error: string }
> {
  const db = await getDb();
  const row = await db.get<TotpRow>(
    "SELECT * FROM admin_totp WHERE admin_user_id = ?",
    [adminUserId],
  );
  if (!row) {
    return { ok: false, error: "Mulai proses enrollment terlebih dahulu." };
  }
  if (row.enabled_at) {
    return { ok: false, error: "TOTP sudah aktif." };
  }
  const secret = decryptString(row.encrypted_secret, "TOTP_ENCRYPTION_KEY");
  const verification = verifyTotpCode(secret, code, { window: 1 });
  if (!verification.valid || verification.step === null) {
    return { ok: false, error: "Kode TOTP tidak valid. Pastikan waktu perangkat benar." };
  }

  const codes = generateRecoveryCodes(8);
  const timestamp = nowIso();
  await transaction(async (tx) => {
    await tx.run(
      "UPDATE admin_totp SET enabled_at = ?, last_verified_at = ?, last_totp_step = ? WHERE admin_user_id = ?",
      [timestamp, timestamp, verification.step, adminUserId],
    );
    await tx.run("DELETE FROM admin_recovery_codes WHERE admin_user_id = ?", [
      adminUserId,
    ]);
    for (const codeValue of codes) {
      await tx.run(
        "INSERT INTO admin_recovery_codes (id, admin_user_id, code_hash, created_at) VALUES (?, ?, ?, ?)",
        [newId(), adminUserId, hashRecoveryCode(codeValue), timestamp],
      );
    }
  });
  return { ok: true, recoveryCodes: codes };
}

export async function verifyAdminAssurance(input: {
  adminUserId: string;
  sessionId: string;
  code: string;
}): Promise<{ ok: true; method: "totp" | "recovery" } | { ok: false; error: string }> {
  const db = await getDb();
  const row = await db.get<TotpRow>(
    "SELECT * FROM admin_totp WHERE admin_user_id = ?",
    [input.adminUserId],
  );
  if (!row?.enabled_at) {
    return { ok: false, error: "TOTP belum diaktifkan." };
  }
  const timestamp = nowIso();
  const cleaned = input.code.trim();

  let method: "totp" | "recovery" | null = null;
  let matchedStep: number | null = null;
  if (/^\d{6}$/.test(cleaned)) {
    const secret = decryptString(row.encrypted_secret, "TOTP_ENCRYPTION_KEY");
    const verification = verifyTotpCode(secret, cleaned, {
      window: 1,
      minStepExclusive: row.last_totp_step,
    });
    if (verification.valid && verification.step !== null) {
      method = "totp";
      matchedStep = verification.step;
    }
  } else {
    const codeHash = hashRecoveryCode(cleaned);
    const recovery = await db.get<{ id: string }>(
      "SELECT id FROM admin_recovery_codes WHERE admin_user_id = ? AND code_hash = ? AND used_at IS NULL",
      [input.adminUserId, codeHash],
    );
    if (recovery) {
      const result = await db.run(
        "UPDATE admin_recovery_codes SET used_at = ? WHERE id = ? AND used_at IS NULL",
        [timestamp, recovery.id],
      );
      if (result > 0) {
        method = "recovery";
      }
    }
  }

  if (!method) {
    return { ok: false, error: "Kode TOTP / recovery code tidak valid." };
  }

  await transaction(async (tx) => {
    await tx.run("UPDATE sessions SET totp_verified_at = ? WHERE id = ?", [
      timestamp,
      input.sessionId,
    ]);
    await tx.run(
      "UPDATE admin_totp SET last_verified_at = ?, last_totp_step = COALESCE(?, last_totp_step) WHERE admin_user_id = ?",
      [timestamp, matchedStep, input.adminUserId],
    );
  });

  return { ok: true, method };
}
