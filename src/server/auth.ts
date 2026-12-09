import { cache } from "react";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getDb, transaction } from "@/server/db";
import {
  hashPassword,
  newId,
  nowIso,
  randomToken,
  sha256Hex,
  verifyPassword,
} from "@/server/crypto";
import { SESSION_COOKIE, SESSION_TTL_DAYS, ADMIN_ASSURANCE_MINUTES } from "@/lib/constants";
import { config } from "@/server/config";

export type Role = "user" | "super_admin";

export interface SessionUser {
  id: string;
  email: string;
  role: Role;
  displayName: string | null;
  phone: string | null;
  sessionId: string;
  totpVerifiedAt: string | null;
}

interface SessionRow {
  id: string;
  email: string;
  role: Role;
  display_name: string | null;
  phone: string | null;
  session_id: string;
  totp_verified_at: string | null;
  expires_at: string;
}

function sessionTtlMs(): number {
  return SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;
}

export async function createSessionForUser(
  userId: string,
  meta: { ip?: string | null; userAgent?: string | null } = {},
): Promise<{ sessionId: string; token: string }> {
  const db = await getDb();
  const token = randomToken(32);
  const sessionId = newId();
  const timestamp = nowIso();
  const expiresAt = new Date(Date.now() + sessionTtlMs()).toISOString();
  await db.run(
    `INSERT INTO sessions (id, user_id, token_hash, ip, user_agent, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      sessionId,
      userId,
      sha256Hex(token),
      meta.ip ?? null,
      meta.userAgent ?? null,
      expiresAt,
      timestamp,
    ],
  );

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.isProd,
    path: "/",
    maxAge: Math.floor(sessionTtlMs() / 1000),
  });
  return { sessionId, token };
}

export async function destroyCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.run("DELETE FROM sessions WHERE token_hash = ?", [sha256Hex(token)]);
  }
  cookieStore.delete(SESSION_COOKIE);
}

export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const db = await getDb();
  const row = await db.get<SessionRow>(
    `SELECT s.id as session_id, s.totp_verified_at, s.expires_at,
            u.id, u.email, p.role, p.display_name, p.phone
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     JOIN profiles p ON p.id = u.id
     WHERE s.token_hash = ?`,
    [sha256Hex(token)],
  );

  if (!row) return null;
  if (row.expires_at <= nowIso()) {
    await db.run("DELETE FROM sessions WHERE id = ?", [row.session_id]);
    return null;
  }

  return {
    id: row.id,
    email: row.email,
    role: row.role,
    displayName: row.display_name,
    phone: row.phone,
    sessionId: row.session_id,
    totpVerifiedAt: row.totp_verified_at,
  };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireAdminRoleOnly(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/admin");
  if (user.role !== "super_admin") notFound();
  return user;
}

export function isTotpAssuranceFresh(totpVerifiedAt: string | null): boolean {
  if (!totpVerifiedAt) return false;
  const verified = new Date(totpVerifiedAt).getTime();
  if (Number.isNaN(verified)) return false;
  return Date.now() - verified < ADMIN_ASSURANCE_MINUTES * 60 * 1000;
}

export async function requireAdminAssured(): Promise<SessionUser> {
  const user = await requireAdminRoleOnly();
  const db = await getDb();
  const totp = await db.get<{ enabled_at: string | null }>(
    "SELECT enabled_at FROM admin_totp WHERE admin_user_id = ?",
    [user.id],
  );
  if (!totp?.enabled_at) redirect("/admin/security");
  if (!isTotpAssuranceFresh(user.totpVerifiedAt)) {
    redirect("/admin/security?verify=1");
  }
  return user;
}

export async function markSessionTotpVerified(sessionId: string): Promise<void> {
  const db = await getDb();
  await db.run("UPDATE sessions SET totp_verified_at = ? WHERE id = ?", [
    nowIso(),
    sessionId,
  ]);
}

interface UserWithPassword {
  id: string;
  email: string;
  password_hash: string;
}

export async function authenticateUser(
  email: string,
  password: string,
): Promise<{ ok: true; userId: string } | { ok: false }> {
  const db = await getDb();
  const row = await db.get<UserWithPassword>(
    "SELECT id, email, password_hash FROM users WHERE email = ?",
    [email.trim().toLowerCase()],
  );
  if (!row) return { ok: false };
  if (!verifyPassword(password, row.password_hash)) return { ok: false };
  return { ok: true, userId: row.id };
}

export async function registerUser(input: {
  email: string;
  password: string;
  displayName: string;
}): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  const email = input.email.trim().toLowerCase();
  const displayName = input.displayName.trim() || email.split("@")[0];
  const db = await getDb();

  const existing = await db.get("SELECT id FROM users WHERE email = ?", [email]);
  if (existing) {
    return { ok: false, error: "Email sudah terdaftar. Silakan masuk." };
  }

  try {
    const userId = await transaction(async (tx) => {
      const id = newId();
      const timestamp = nowIso();
      await tx.run(
        "INSERT INTO users (id, email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
        [id, email, hashPassword(input.password), timestamp, timestamp],
      );
      await tx.run(
        "INSERT INTO profiles (id, display_name, phone, role, created_at, updated_at) VALUES (?, ?, NULL, 'user', ?, ?)",
        [id, displayName, timestamp, timestamp],
      );
      await tx.run(
        "INSERT INTO wallets (user_id, currency, cached_balance_idr, created_at, updated_at) VALUES (?, 'IDR', 0, ?, ?)",
        [id, timestamp, timestamp],
      );
      return id;
    });
    return { ok: true, userId };
  } catch {
    return { ok: false, error: "Pendaftaran gagal. Coba lagi." };
  }
}

export async function getRequestMeta(): Promise<{ ip: string; userAgent: string }> {
  const headerStore = await headers();
  const forwarded = headerStore.get("x-forwarded-for") ?? "";
  const ip = forwarded.split(",")[0]?.trim() || headerStore.get("x-real-ip") || "unknown";
  const userAgent = headerStore.get("user-agent") ?? "";
  return { ip, userAgent };
}

export async function updateProfile(
  userId: string,
  input: { displayName: string; phone: string },
): Promise<void> {
  const db = await getDb();
  await db.run(
    "UPDATE profiles SET display_name = ?, phone = ?, updated_at = ? WHERE id = ?",
    [input.displayName.trim() || null, input.phone.trim() || null, nowIso(), userId],
  );
}

export async function changePassword(
  userId: string,
  currentSessionId: string,
  currentPassword: string,
  newPassword: string,
): Promise<{ ok: boolean; error?: string }> {
  const db = await getDb();
  const row = await db.get<{ password_hash: string }>(
    "SELECT password_hash FROM users WHERE id = ?",
    [userId],
  );
  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    return { ok: false, error: "Kata sandi saat ini tidak sesuai." };
  }
  await transaction(async (tx) => {
    await tx.run("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?", [
      hashPassword(newPassword),
      nowIso(),
      userId,
    ]);
    await tx.run("DELETE FROM sessions WHERE user_id = ? AND id <> ?", [
      userId,
      currentSessionId,
    ]);
  });
  return { ok: true };
}

export async function createPasswordResetToken(
  email: string,
): Promise<string | null> {
  const db = await getDb();
  const user = await db.get<{ id: string }>(
    "SELECT id FROM users WHERE email = ?",
    [email.trim().toLowerCase()],
  );
  if (!user) return null;

  const token = randomToken(24);
  const timestamp = nowIso();
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  await db.run(
    "INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)",
    [newId(), user.id, sha256Hex(token), expiresAt, timestamp],
  );
  return token;
}

export async function resetPasswordWithToken(
  token: string,
  newPassword: string,
): Promise<{ ok: boolean; error?: string }> {
  const db = await getDb();
  const hash = sha256Hex(token);
  const row = await db.get<{
    id: string;
    user_id: string;
    expires_at: string;
    consumed_at: string | null;
  }>(
    "SELECT id, user_id, expires_at, consumed_at FROM password_reset_tokens WHERE token_hash = ?",
    [hash],
  );
  if (!row || row.consumed_at || row.expires_at <= nowIso()) {
    return { ok: false, error: "Tautan reset tidak valid atau sudah kedaluwarsa." };
  }

  await transaction(async (tx) => {
    const consumedAt = nowIso();
    await tx.run(
      "UPDATE password_reset_tokens SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL",
      [consumedAt, row.id],
    );
    await tx.run("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?", [
      hashPassword(newPassword),
      consumedAt,
      row.user_id,
    ]);
    await tx.run("DELETE FROM sessions WHERE user_id = ?", [row.user_id]);
  });
  return { ok: true };
}
