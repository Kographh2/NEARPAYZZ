import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { serverSecret } from "@/server/config";

export function newId(): string {
  return randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function hmacSha256Hex(secret: string, value: string): string {
  return createHmac("sha256", secret).update(value).digest("hex");
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64, {
    N: 16384,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  return `scrypt$16384$8$1$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const parts = stored.split("$");
    if (parts.length !== 6 || parts[0] !== "scrypt") return false;
    const [, n, r, p, saltB64, hashB64] = parts;
    const salt = Buffer.from(saltB64, "base64");
    const expected = Buffer.from(hashB64, "base64");
    const actual = scryptSync(password, salt, expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
      maxmem: 64 * 1024 * 1024,
    });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function encryptionKey(secretName: "APP_ENCRYPTION_KEY" | "TOTP_ENCRYPTION_KEY"): Buffer {
  return createHash("sha256").update(serverSecret(secretName)).digest();
}

export function encryptString(
  plaintext: string,
  secretName: "APP_ENCRYPTION_KEY" | "TOTP_ENCRYPTION_KEY" = "APP_ENCRYPTION_KEY",
): string {
  const key = encryptionKey(secretName);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptString(
  payload: string,
  secretName: "APP_ENCRYPTION_KEY" | "TOTP_ENCRYPTION_KEY" = "APP_ENCRYPTION_KEY",
): string {
  const parts = payload.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Format data terenkripsi tidak valid.");
  }
  const key = encryptionKey(secretName);
  const iv = Buffer.from(parts[1], "base64url");
  const tag = Buffer.from(parts[2], "base64url");
  const data = Buffer.from(parts[3], "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

export interface GeneratedApiKey {
  fullKey: string;
  prefix: string;
  secretHash: string;
  environment: "test" | "live";
}

export function generateApiKey(environment: "test" | "live"): GeneratedApiKey {
  const base = environment === "live" ? "np_live_" : "np_test_";
  const fullKey = `${base}${randomToken(24)}`;
  const prefix = fullKey.slice(0, 16);
  const secretHash = hmacSha256Hex(serverSecret("API_KEY_PEPPER"), fullKey);
  return { fullKey, prefix, secretHash, environment };
}

export function hashApiKey(fullKey: string): string {
  return hmacSha256Hex(serverSecret("API_KEY_PEPPER"), fullKey);
}

export function hashRecoveryCode(code: string): string {
  return hmacSha256Hex(serverSecret("API_KEY_PEPPER"), code.trim().toUpperCase());
}

export function generateWebhookSecret(): string {
  return `np_whsec_${randomToken(24)}`;
}

export function signWebhookPayload(
  secret: string,
  timestamp: string,
  body: string,
): string {
  return hmacSha256Hex(secret, `${timestamp}.${body}`);
}

const ORDER_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateOrderCode(prefix: string): string {
  const bytes = randomBytes(8);
  let suffix = "";
  for (const byte of bytes) {
    suffix += ORDER_CODE_ALPHABET[byte % ORDER_CODE_ALPHABET.length];
  }
  return `${prefix}-${suffix}`;
}

export function generateLinkCode(): string {
  const bytes = randomBytes(8);
  let code = "";
  for (const byte of bytes) {
    code += ORDER_CODE_ALPHABET[byte % ORDER_CODE_ALPHABET.length];
  }
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export function normalizeLinkCode(input: string): string {
  return input.trim().toUpperCase().replace(/\s+/g, "");
}
