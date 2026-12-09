import fs from "node:fs";
import path from "node:path";

const isProd = process.env.NODE_ENV === "production";
const isTest = process.env.NODE_ENV === "test";
const isDev = !isProd && !isTest;

function env(name: string, fallback = ""): string {
  return (process.env[name] ?? "").trim() || fallback;
}

function readPemFile(filePath: string): string {
  try {
    const pem = fs.readFileSync(path.resolve(filePath), "utf8").trim();
    if (pem.includes("-----BEGIN") && pem.includes("-----END")) return pem;
  } catch {
    // Missing/unreadable file; fall through to the next source.
  }
  return "";
}

function pemFromEnvOrFile(
  envName: string,
  pathEnvName: string,
  defaultFileName: string,
): string {
  const inline = env(envName).replace(/\\n/g, "\n").trim();
  if (inline.includes("-----BEGIN") && inline.includes("-----END")) {
    return inline;
  }
  const candidates = [env(pathEnvName), defaultFileName].filter(Boolean);
  for (const candidate of candidates) {
    const fromFile = readPemFile(candidate);
    if (fromFile) return fromFile;
  }
  return inline;
}

const DEV_SECRETS: Record<string, string> = {
  API_KEY_PEPPER: "dev-api-key-pepper-change-me",
  APP_ENCRYPTION_KEY: "dev-app-encryption-key-change-me",
  TOTP_ENCRYPTION_KEY: "dev-totp-encryption-key-change-me",
  CRON_SECRET: "dev-cron-secret-change-me",
  WEBHOOK_SIGNING_SECRET: "dev-webhook-secret-change-me",
};

export function serverSecret(name: keyof typeof DEV_SECRETS): string {
  const value = env(name);
  if (value) return value;
  if (isProd) {
    throw new Error(`Environment ${name} wajib diisi di production.`);
  }
  return DEV_SECRETS[name];
}

const binderpayModeRaw = env("BINDERPAY_MODE").toLowerCase();
const binderpayMode: "live" | "simulator" | "disabled" =
  binderpayModeRaw === "live"
    ? "live"
    : binderpayModeRaw === "simulator"
      ? "simulator"
      : isProd
        ? "disabled"
        : "simulator";

export const config = {
  isProd,
  isDev,
  isTest,
  appUrl: env("NEXT_PUBLIC_APP_URL", "http://localhost:3000").replace(/\/$/, ""),
  databaseUrl: env("DATABASE_URL"),
  pgPoolMax: Math.max(1, Number(env("PG_POOL_MAX", "5")) || 5),
  pgSslNoVerify: env("PGSSL_NO_VERIFY") === "true",
  superAdmin: {
    email: env("SUPER_ADMIN_EMAIL").toLowerCase(),
    password: env("SUPER_ADMIN_PASSWORD"),
  },
  binderpay: {
    mode: binderpayMode,
    baseUrl: env("BINDERPAY_BASE_URL", "https://api-sandbox.binderpay.id").replace(/\/$/, ""),
    partnerId: env("BINDERPAY_PARTNER_ID"),
    privateKeyPem: pemFromEnvOrFile(
      "BINDERPAY_PRIVATE_KEY_PEM",
      "BINDERPAY_PRIVATE_KEY_PATH",
      "private_key.pem",
    ),
    publicKeyPem: pemFromEnvOrFile(
      "BINDERPAY_PUBLIC_KEY_PEM",
      "BINDERPAY_PUBLIC_KEY_PATH",
      "public_key.pem",
    ),
    channelId: env("BINDERPAY_CHANNEL_ID", "QRIS"),
    callbackPath: "/v1.0/qr/qr-mpm-notify",
    generatePath: "/v1.0/qr/qr-mpm-generate",
    queryPath: "/v1.0/qr/qr-mpm-query",
    cancelPath: "/v1.0/qr/qr-mpm-cancel",
  },
  telegram: {
    botToken: env("TELEGRAM_BOT_TOKEN"),
    webhookSecret: env("TELEGRAM_WEBHOOK_SECRET"),
    botUsername: env("TELEGRAM_BOT_USERNAME").replace(/^@/, ""),
  },
  support: {
    whatsappNumber: env("SUPPORT_WHATSAPP_NUMBER", "6287789583465"),
    displayNumber: "087789583465",
    displayName: env("SUPPORT_DISPLAY_NAME", "Omzetara | ADMIN"),
  },
};

export function assertSimulatorActionsAllowed(): void {
  if (isProd || config.binderpay.mode !== "simulator") {
    throw new Error("Simulasi pembayaran hanya tersedia di development.");
  }
}

export function isPaymentProviderConfigured(): boolean {
  return config.binderpay.mode === "simulator" || config.binderpay.mode === "live";
}
