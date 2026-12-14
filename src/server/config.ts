import fs from "node:fs";
import path from "node:path";
import { createHash, createPrivateKey, createPublicKey } from "node:crypto";
import { BINDERPAY_NOT_CONFIGURED, ProviderError } from "@/server/provider-error";

export { BINDERPAY_NOT_CONFIGURED };

const isProd = process.env.NODE_ENV === "production";
const isTest = process.env.NODE_ENV === "test";
const isDev = !isProd && !isTest;

const PRODUCTION_BASE_URL = "https://api.binderpay.id";
const SANDBOX_BASE_URL = "https://api-sandbox.binderpay.id";
const OFFICIAL_CALLBACK_FINGERPRINT =
  "0bf155373586f65fd31fa50c35e9f47a159d97b997e786e9585d39d6608f7be7";

const LIVE_MODE_ALIASES = new Set(["live", "production", "prod"]);
const SIMULATOR_MODE_ALIASES = new Set([
  "simulator",
  "sandbox",
  "test",
  "dev",
  "development",
]);
const DISABLED_MODE_ALIASES = new Set(["disabled", "off", "none"]);

function env(name: string, fallback = ""): string {
  return (process.env[name] ?? "").trim() || fallback;
}

function readEnv(
  rawEnv: Record<string, string | undefined>,
  name: string,
): string {
  return (rawEnv[name] ?? "").trim();
}

function readPemInline(
  rawEnv: Record<string, string | undefined>,
  name: string,
): string {
  // Vercel/CLI env vars often carry PEM newlines as literal \n escapes.
  return readEnv(rawEnv, name).replace(/\\n/g, "\n");
}

interface LoadedPem {
  pem: string;
  source: "env" | "path" | "default" | "none" | "conflict";
  path?: string;
  error?: string;
  fallback?: boolean;
}

function isPemBlock(value: string): boolean {
  return value.includes("-----BEGIN") && value.includes("-----END");
}

function pemPathError(inlineName: string, pathName: string): string {
  return `${pathName} berisi isi PEM, bukan path file. Hapus nilai PATH ini dan gunakan ${inlineName}, atau isi path file yang benar.`;
}

function readPemFile(filePath: string): { pem: string; error?: string } {
  if (isPemBlock(filePath)) {
    return {
      pem: "",
      error: "Nilai KEY_PATH berisi isi PEM, bukan path file. Gunakan variabel *_PEM atau isi path file yang benar.",
    };
  }

  let raw: string;
  try {
    raw = fs.readFileSync(path.resolve(filePath), "utf8");
  } catch {
    return { pem: "", error: `Path tidak ditemukan: ${filePath}` };
  }
  const pem = raw.trim();
  if (pem.includes("-----BEGIN") && pem.includes("-----END")) {
    return { pem };
  }
  return { pem: "", error: `Bukan blok PEM: ${filePath}` };
}

function loadPem(
  rawEnv: Record<string, string | undefined>,
  inlineName: string,
  pathName: string,
  preferredDefault: string,
  fallbackDefault?: string,
): LoadedPem {
  const inline = readPemInline(rawEnv, inlineName);
  if (inline) {
    if (inline.includes("-----BEGIN") && inline.includes("-----END")) {
      return { pem: inline, source: "env" };
    }
    return { pem: "", source: "env", error: `${inlineName} bukan blok PEM.` };
  }

  const configuredPath = readEnv(rawEnv, pathName);
  if (configuredPath) {
    if (isPemBlock(configuredPath)) {
      return {
        pem: "",
        source: "path",
        error: pemPathError(inlineName, pathName),
      };
    }
    // An explicit path must win. Do not silently fall back to a default file:
    // a wrong path should be visible instead of loading a different key.
    const loaded = readPemFile(configuredPath);
    return loaded.pem
      ? { pem: loaded.pem, source: "path", path: configuredPath }
      : { pem: "", source: "path", path: configuredPath, error: loaded.error };
  }

  const primary = readPemFile(preferredDefault);
  if (primary.pem) {
    return { pem: primary.pem, source: "default", path: preferredDefault };
  }
  if (fallbackDefault) {
    const fallback = readPemFile(fallbackDefault);
    if (fallback.pem) {
      return {
        pem: fallback.pem,
        source: "default",
        path: fallbackDefault,
        fallback: true,
      };
    }
  }
  return {
    pem: "",
    source: "none",
    error: `Kunci tidak ditemukan (default: ${preferredDefault}).`,
  };
}

function resolveKeySource(
  rawEnv: Record<string, string | undefined>,
  inlineName: string,
  pathName: string,
  preferredDefault: string,
  fallbackDefault?: string,
): LoadedPem {
  const inline = readPemInline(rawEnv, inlineName);
  const configuredPath = readEnv(rawEnv, pathName);

  if (configuredPath && isPemBlock(configuredPath)) {
    return {
      pem: "",
      source: "path",
      error: pemPathError(inlineName, pathName),
    };
  }

  if (inline && configuredPath) {
    const inlinePem =
      inline.includes("-----BEGIN") && inline.includes("-----END")
        ? inline
        : "";
    const pathLoaded = readPemFile(configuredPath);

    if (inlinePem && pathLoaded.pem) {
      if (inlinePem !== pathLoaded.pem) {
        return {
          pem: "",
          source: "conflict",
          path: configuredPath,
          error: `Konflik: ${inlineName} dan ${pathName} memuat kunci berbeda.`,
        };
      }
      return { pem: inlinePem, source: "env" };
    }

    return {
      pem: "",
      source: "conflict",
      path: configuredPath,
      error: `Konflik: ${inlineName} dan ${pathName} tidak konsisten (salah satu bukan blok PEM atau kosong).`,
    };
  }

  return loadPem(
    rawEnv,
    inlineName,
    pathName,
    preferredDefault,
    fallbackDefault,
  );
}

export type BinderPayMode = "live" | "simulator" | "disabled";

export type BinderPayKeySource =
  | "env"
  | "path"
  | "default"
  | "none"
  | "conflict";

export interface BinderPayKeyInfo {
  present: boolean;
  valid: boolean;
  type: string | null;
  bits: number | null;
  source: BinderPayKeySource;
  path?: string;
  error?: string;
}

export interface BinderPayRuntimeConfig {
  mode: BinderPayMode;
  baseUrl: string;
  partnerId: string;
  privateKeyPem: string;
  publicKeyPem: string;
  channelId: string;
  callbackPath: string;
  generatePath: string;
  queryPath: string;
  cancelPath: string;
}

export interface BinderPayResolution {
  config: BinderPayRuntimeConfig;
  privateKey: BinderPayKeyInfo;
  publicKey: BinderPayKeyInfo;
  readyForLive: boolean;
  reasons: string[];
  warnings: string[];
}

function inspectKey(
  pem: string,
  kind: "private" | "public",
  loaded: LoadedPem,
): BinderPayKeyInfo {
  const base = {
    present: loaded.source !== "none" || Boolean(loaded.error),
    valid: false,
    type: null as string | null,
    bits: null as number | null,
    source: loaded.source,
    path: loaded.path,
  };

  if (!pem) {
    return {
      ...base,
      error:
        loaded.error ??
        (loaded.source === "none"
          ? "Kunci tidak ditemukan."
          : "Kunci kosong."),
    };
  }

  try {
    const key =
      kind === "private" ? createPrivateKey(pem) : createPublicKey(pem);
    return {
      ...base,
      valid: true,
      type: key.asymmetricKeyType ?? null,
      bits: key.asymmetricKeyDetails?.modulusLength ?? null,
    };
  } catch (error) {
    return {
      ...base,
      error: error instanceof Error ? error.message : "PEM tidak valid.",
    };
  }
}

function publicFingerprint(pem: string): string | null {
  try {
    const key = createPublicKey(pem);
    return createHash("sha256")
      .update(key.export({ type: "spki", format: "der" }))
      .digest("hex");
  } catch {
    return null;
  }
}

export function normalizeBinderPayMode(
  raw: string,
  isProd: boolean,
): { mode: BinderPayMode; recognized: boolean; empty: boolean } {
  const value = raw.trim().toLowerCase();
  if (LIVE_MODE_ALIASES.has(value)) {
    return { mode: "live", recognized: true, empty: false };
  }
  if (SIMULATOR_MODE_ALIASES.has(value)) {
    return { mode: "simulator", recognized: true, empty: false };
  }
  if (DISABLED_MODE_ALIASES.has(value)) {
    return { mode: "disabled", recognized: true, empty: false };
  }
  if (value === "") {
    return {
      mode: isProd ? "disabled" : "simulator",
      recognized: true,
      empty: true,
    };
  }
  return { mode: "disabled", recognized: false, empty: false };
}

export function resolveBinderPayConfig(
  rawEnv: Record<string, string | undefined>,
  options: { isProd: boolean } = { isProd: process.env.NODE_ENV === "production" },
): BinderPayResolution {
  const modeRaw = readEnv(rawEnv, "BINDERPAY_MODE");
  const { mode, recognized, empty } = normalizeBinderPayMode(
    modeRaw,
    options.isProd,
  );

  const baseUrl = (
    readEnv(rawEnv, "BINDERPAY_BASE_URL") ||
    (mode === "simulator" ? SANDBOX_BASE_URL : "")
  ).replace(/\/$/, "");
  const partnerId = readEnv(rawEnv, "BINDERPAY_PARTNER_ID");
  const channelId = readEnv(rawEnv, "BINDERPAY_CHANNEL_ID") || "QRIS";

  const privateLoaded = resolveKeySource(
    rawEnv,
    "BINDERPAY_PRIVATE_KEY_PEM",
    "BINDERPAY_PRIVATE_KEY_PATH",
    "private_key.pem",
  );
  const publicLoaded = resolveKeySource(
    rawEnv,
    "BINDERPAY_PUBLIC_KEY_PEM",
    "BINDERPAY_PUBLIC_KEY_PATH",
    "binderpay-public.pem",
    "public_key.pem",
  );

  const privateKey = inspectKey(privateLoaded.pem, "private", privateLoaded);
  const publicKey = inspectKey(publicLoaded.pem, "public", publicLoaded);

  const reasons: string[] = [];
  const warnings: string[] = [];

  if (!recognized) {
    reasons.push(
      `BINDERPAY_MODE "${modeRaw || "(kosong)"}" tidak dikenali. Gunakan live, production, simulator, sandbox, atau disabled.`,
    );
  } else if (empty && options.isProd) {
    reasons.push("BINDERPAY_MODE kosong; production default nonaktif.");
  }

  if (mode === "disabled") {
    reasons.push("BinderPay nonaktif untuk environment ini.");
  }

  if (mode === "live") {
    if (!partnerId) reasons.push("BINDERPAY_PARTNER_ID kosong.");
    if (!privateKey.valid) {
      reasons.push(
        privateKey.error ?? "Kunci private tidak tersedia atau tidak valid.",
      );
    }
    if (!publicKey.valid) {
      reasons.push(
        publicKey.error ?? "Kunci public callback tidak tersedia atau tidak valid.",
      );
    }
    if (privateKey.valid && privateKey.type !== "rsa") {
      reasons.push("Kunci private harus RSA.");
    }
    if (
      privateKey.valid &&
      privateKey.bits != null &&
      privateKey.bits < 2048
    ) {
      reasons.push("Kunci private harus 2048-bit atau lebih.");
    }
    if (publicKey.valid && publicKey.type !== "rsa") {
      reasons.push("Kunci public callback harus RSA.");
    }
    if (!channelId) reasons.push("BINDERPAY_CHANNEL_ID kosong.");
    if (baseUrl !== PRODUCTION_BASE_URL) {
      reasons.push(
        `Mode live tetapi BINDERPAY_BASE_URL bukan ${PRODUCTION_BASE_URL}.`,
      );
    }

    const privateFingerprint = privateKey.valid
      ? publicFingerprint(privateLoaded.pem)
      : null;
    const publicFingerprintValue = publicKey.valid
      ? publicFingerprint(publicLoaded.pem)
      : null;
    if (
      privateFingerprint &&
      publicFingerprintValue &&
      privateFingerprint === publicFingerprintValue
    ) {
      reasons.push(
        "Kunci public callback identik dengan pasangan private key; ini bukan public key BinderPay.",
      );
    }
    if (
      publicKey.valid &&
      publicFingerprintValue !== OFFICIAL_CALLBACK_FINGERPRINT
    ) {
      warnings.push(
        "Kunci public callback bukan fingerprint resmi BinderPay yang tercatat di docs; verifikasi manual.",
      );
    }

    if (publicLoaded.fallback) {
      warnings.push(
        `Kunci public callback diambil dari fallback ${publicLoaded.path}; gunakan binderpay-public.pem.`,
      );
    }
    if (publicLoaded.path === "public_key.pem" && publicKey.valid) {
      const official = readPemFile("binderpay-public.pem").pem;
      const officialFingerprint = official
        ? publicFingerprint(official)
        : null;
      if (officialFingerprint && officialFingerprint !== publicFingerprintValue) {
        warnings.push(
          "BINDERPAY_PUBLIC_KEY_PATH menunjuk public_key.pem, tetapi binderpay-public.pem berbeda; gunakan file resmi.",
        );
      }
    }
    if (
      publicKey.valid &&
      publicKey.bits != null &&
      publicKey.bits < 2048
    ) {
      warnings.push(
        `Kunci public callback ${publicKey.bits}-bit; non-standar, verifikasi dengan BinderPay.`,
      );
    }
  }

  if (mode === "simulator") {
    if (baseUrl === PRODUCTION_BASE_URL) {
      warnings.push(
        "Mode simulator tidak melakukan request provider; base URL production hanya untuk referensi.",
      );
    }
  }

  const readyForLive = mode === "live" && reasons.length === 0;

  return {
    config: {
      mode,
      baseUrl,
      partnerId,
      privateKeyPem: privateLoaded.pem,
      publicKeyPem: publicLoaded.pem,
      channelId,
      callbackPath: "/v1.0/qr/qr-mpm-notify",
      generatePath: "/v1.0/qr/qr-mpm-generate",
      queryPath: "/v1.0/qr/qr-mpm-query",
      cancelPath: "/v1.0/qr/qr-mpm-cancel",
    },
    privateKey,
    publicKey,
    readyForLive,
    reasons,
    warnings,
  };
}

function maskPartnerId(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 4) return "****";
  return `${trimmed.slice(0, 2)}****${trimmed.slice(-2)}`;
}

function keyStatus(key: BinderPayKeyInfo) {
  return {
    present: key.present,
    valid: key.valid,
    type: key.type,
    bits: key.bits,
    source: key.source,
    path: key.path,
    error: key.error,
  };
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

const binderPayResolution = resolveBinderPayConfig(process.env, { isProd });

const appUrl = env("NEXT_PUBLIC_APP_URL", "http://localhost:3000").replace(/\/$/, "");

function deriveApiUrl(mainUrl: string): string {
  if (!isProd) return mainUrl;
  try {
    const url = new URL(mainUrl);
    if (url.port) return mainUrl;
    const host = url.hostname.replace(/^www\./, "");
    return `${url.protocol}//api.${host}`;
  } catch {
    return mainUrl;
  }
}

function normalizeUrl(value: string, fallback: string): string {
  try {
    return new URL(value).toString().replace(/\/$/, "");
  } catch {
    return fallback;
  }
}

const apiUrl = normalizeUrl(env("NEXT_PUBLIC_API_URL") || deriveApiUrl(appUrl), appUrl);

export const config = {
  isProd,
  isDev,
  isTest,
  appUrl,
  apiUrl,
  databaseUrl: env("DATABASE_URL"),
  pgPoolMax: Math.max(1, Number(env("PG_POOL_MAX", "5")) || 5),
  pgSslNoVerify: env("PGSSL_NO_VERIFY") === "true",
  superAdmin: {
    email: env("SUPER_ADMIN_EMAIL").toLowerCase(),
    password: env("SUPER_ADMIN_PASSWORD"),
  },
  binderpay: {
    ...binderPayResolution.config,
    privateKeyInfo: binderPayResolution.privateKey,
    publicKeyInfo: binderPayResolution.publicKey,
    readyForLive: binderPayResolution.readyForLive,
    reasons: binderPayResolution.reasons,
    warnings: binderPayResolution.warnings,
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

export function isBinderPayConfigured(): boolean {
  return config.binderpay.mode === "live" && config.binderpay.readyForLive;
}

export function isPaymentProviderConfigured(): boolean {
  return config.binderpay.mode === "simulator" || isBinderPayConfigured();
}

export function requireBinderPayConfig(): BinderPayRuntimeConfig {
  if (config.binderpay.mode !== "live" || !config.binderpay.readyForLive) {
    const detail =
      config.binderpay.reasons.length > 0
        ? ` ${config.binderpay.reasons.join(" ")}`
        : "";
    throw new ProviderError(
      BINDERPAY_NOT_CONFIGURED,
      `Konfigurasi BinderPay live belum siap.${detail}`,
    );
  }
  return config.binderpay;
}

export function getBinderPayConfig() {
  return {
    mode: config.binderpay.mode,
    baseUrl: config.binderpay.baseUrl,
    partnerId: maskPartnerId(config.binderpay.partnerId),
    channelId: config.binderpay.channelId,
    readyForLive: config.binderpay.readyForLive,
    configured: isBinderPayConfigured(),
    simulator: config.binderpay.mode === "simulator",
    reasons: [...config.binderpay.reasons],
    warnings: [...config.binderpay.warnings],
    privateKey: keyStatus(config.binderpay.privateKeyInfo),
    publicKey: keyStatus(config.binderpay.publicKeyInfo),
    // SHA-256 SPKI fingerprint of the public key that BinderPay must have
    // registered for request-signature verification. Read-only metadata; it
    // never exposes private key material.
    requestKeyFingerprint:
      config.binderpay.privateKeyInfo.valid && config.binderpay.privateKeyPem
        ? publicFingerprint(config.binderpay.privateKeyPem)
        : null,
  };
}
