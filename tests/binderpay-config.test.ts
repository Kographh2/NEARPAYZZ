import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createHash,
  createPublicKey,
  createSign,
  createVerify,
  generateKeyPairSync,
} from "node:crypto";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import {
  BINDERPAY_NOT_CONFIGURED,
  getBinderPayConfig,
  isBinderPayConfigured,
  isPaymentProviderConfigured,
  normalizeBinderPayMode,
  requireBinderPayConfig,
  resolveBinderPayConfig,
} from "@/server/config";
import {
  buildSnapSignature,
  fingerprintPrivateKey,
  fingerprintPublicKey,
  verifySnapSignature,
  wibIso,
} from "@/server/providers/binderpay";

function generateKeyPair(): {
  privateKey: string;
  publicKey: string;
} {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  return {
    privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    publicKey: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
}

const merchant = generateKeyPair();
const callback = generateKeyPair();

function baseEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    BINDERPAY_MODE: "production",
    BINDERPAY_BASE_URL: "https://api.binderpay.id",
    BINDERPAY_PARTNER_ID: "BP_TEST_123",
    BINDERPAY_CHANNEL_ID: "QRIS",
    BINDERPAY_PRIVATE_KEY_PEM: merchant.privateKey,
    BINDERPAY_PUBLIC_KEY_PEM: callback.publicKey,
    ...overrides,
  };
}

function expectProviderError(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (error) {
    expect((error as { code?: string }).code).toBe(code);
    return;
  }
  throw new Error("Expected function to throw");
}

describe("normalizeBinderPayMode", () => {
  it("maps production, live, and prod to live", () => {
    expect(normalizeBinderPayMode("production", true).mode).toBe("live");
    expect(normalizeBinderPayMode("live", true).mode).toBe("live");
    expect(normalizeBinderPayMode("prod", true).mode).toBe("live");
  });

  it("maps sandbox, simulator, test, and dev to simulator", () => {
    expect(normalizeBinderPayMode("sandbox", true).mode).toBe("simulator");
    expect(normalizeBinderPayMode("simulator", true).mode).toBe("simulator");
    expect(normalizeBinderPayMode("test", true).mode).toBe("simulator");
    expect(normalizeBinderPayMode("dev", true).mode).toBe("simulator");
  });

  it("maps disabled aliases to disabled", () => {
    expect(normalizeBinderPayMode("disabled", true).mode).toBe("disabled");
    expect(normalizeBinderPayMode("off", true).mode).toBe("disabled");
    expect(normalizeBinderPayMode("none", true).mode).toBe("disabled");
  });

  it("fails closed for unknown modes", () => {
    const result = normalizeBinderPayMode("banana", true);
    expect(result.mode).toBe("disabled");
    expect(result.recognized).toBe(false);
  });

  it("defaults empty mode by environment", () => {
    expect(normalizeBinderPayMode("", true).mode).toBe("disabled");
    expect(normalizeBinderPayMode("", false).mode).toBe("simulator");
  });
});

describe("resolveBinderPayConfig", () => {
  it("accepts a complete live configuration with production mode", () => {
    const result = resolveBinderPayConfig(baseEnv(), { isProd: true });

    expect(result.config.mode).toBe("live");
    expect(result.readyForLive).toBe(true);
    expect(result.reasons).toEqual([]);
    expect(result.privateKey.valid).toBe(true);
    expect(result.privateKey.bits).toBe(2048);
    expect(result.publicKey.valid).toBe(true);
    expect(result.config.privateKeyPem).toBe(merchant.privateKey.trim());
    expect(result.config.publicKeyPem).toBe(callback.publicKey.trim());
  });

  it("rejects a live configuration without partner ID", () => {
    const result = resolveBinderPayConfig(
      baseEnv({ BINDERPAY_PARTNER_ID: "" }),
      { isProd: true },
    );

    expect(result.readyForLive).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/PARTNER_ID/);
  });

  it("rejects an explicit missing private key path without falling back", () => {
    const result = resolveBinderPayConfig(
      baseEnv({
        BINDERPAY_PRIVATE_KEY_PEM: undefined,
        BINDERPAY_PRIVATE_KEY_PATH: "/nonexistent/nearpay-private.pem",
      }),
      { isProd: true },
    );

    expect(result.readyForLive).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/Path tidak ditemukan/);
  });

  it("rejects an invalid private PEM", () => {
    const result = resolveBinderPayConfig(
      baseEnv({ BINDERPAY_PRIVATE_KEY_PEM: "not-a-pem" }),
      { isProd: true },
    );

    expect(result.readyForLive).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/bukan blok PEM/i);
  });

  it("rejects an invalid callback public PEM", () => {
    const result = resolveBinderPayConfig(
      baseEnv({ BINDERPAY_PUBLIC_KEY_PEM: "not-a-pem" }),
      { isProd: true },
    );

    expect(result.readyForLive).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/bukan blok PEM/i);
  });

  it("rejects an unrecognized production mode", () => {
    const result = resolveBinderPayConfig(
      baseEnv({ BINDERPAY_MODE: "banana" }),
      { isProd: true },
    );

    expect(result.config.mode).toBe("disabled");
    expect(result.readyForLive).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/tidak dikenali/);
  });

  it("maps sandbox mode to simulator, not live", () => {
    const result = resolveBinderPayConfig(
      baseEnv({ BINDERPAY_MODE: "sandbox" }),
      { isProd: true },
    );

    expect(result.config.mode).toBe("simulator");
    expect(result.readyForLive).toBe(false);
  });

  it("rejects live mode with a sandbox base URL", () => {
    const result = resolveBinderPayConfig(
      baseEnv({ BINDERPAY_BASE_URL: "https://api-sandbox.binderpay.id" }),
      { isProd: true },
    );

    expect(result.readyForLive).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/BASE_URL/);
  });

  it("rejects a callback public key identical to the private key", () => {
    const result = resolveBinderPayConfig(
      baseEnv({ BINDERPAY_PUBLIC_KEY_PEM: merchant.publicKey }),
      { isProd: true },
    );

    expect(result.readyForLive).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/identik dengan pasangan private key/);
  });

  it("accepts inline PEM values with literal newline escapes (Vercel format)", () => {
    const result = resolveBinderPayConfig(
      baseEnv({
        BINDERPAY_PRIVATE_KEY_PEM: merchant.privateKey.replace(/\n/g, "\\n"),
        BINDERPAY_PUBLIC_KEY_PEM: callback.publicKey.replace(/\n/g, "\\n"),
        BINDERPAY_PRIVATE_KEY_PATH: undefined,
        BINDERPAY_PUBLIC_KEY_PATH: undefined,
      }),
      { isProd: true },
    );

    expect(result.readyForLive).toBe(true);
    expect(result.reasons).toEqual([]);
  });
});

describe("BinderPay key source conflict", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "nearpay-binderpay-"));
  const otherKeyPath = path.join(tempDir, "other-private.pem");
  fs.writeFileSync(otherKeyPath, callback.privateKey);

  afterAll(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("rejects an inline private PEM that differs from the explicit path", () => {
    const result = resolveBinderPayConfig(
      baseEnv({
        BINDERPAY_PRIVATE_KEY_PATH: otherKeyPath,
      }),
      { isProd: true },
    );

    expect(result.readyForLive).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/Konflik/);
  });

  it("explains when KEY_PATH contains PEM contents", () => {
    const result = resolveBinderPayConfig(
      baseEnv({
        BINDERPAY_PRIVATE_KEY_PEM: undefined,
        BINDERPAY_PRIVATE_KEY_PATH: merchant.privateKey,
      }),
      { isProd: true },
    );

    expect(result.readyForLive).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/berisi isi PEM, bukan path file/);
    expect(result.reasons.join(" ")).not.toContain(merchant.privateKey);
  });
});

describe("BinderPay signatures", () => {
  const body = JSON.stringify({ hello: "world" });
  const timestamp = new Date().toISOString();
  const hashedBody = createHash("sha256").update(body).digest("hex");
  const stringToSign = `POST:/v1.0/qr/qr-mpm-generate:${hashedBody}:${timestamp}`;

  it("accepts a valid request signature and rejects key mismatch", () => {
    const signature = buildSnapSignature(
      merchant.privateKey,
      "POST",
      "/v1.0/qr/qr-mpm-generate",
      body,
      timestamp,
    );
    const merchantPublicKey = createPublicKey(merchant.privateKey)
      .export({ type: "spki", format: "pem" })
      .toString();

    expect(
      verifySnapSignature({
        publicKeyPem: merchantPublicKey,
        method: "POST",
        endpointPath: "/v1.0/qr/qr-mpm-generate",
        rawBody: body,
        timestamp,
        signature,
      }),
    ).toBe(true);

    expect(
      verifySnapSignature({
        publicKeyPem: callback.publicKey,
        method: "POST",
        endpointPath: "/v1.0/qr/qr-mpm-generate",
        rawBody: body,
        timestamp,
        signature,
      }),
    ).toBe(false);
  });

  it("derives the same public fingerprint from private and public keys", () => {
    expect(fingerprintPrivateKey(merchant.privateKey)).toBe(
      fingerprintPublicKey(merchant.publicKey),
    );
    expect(fingerprintPrivateKey(merchant.privateKey)).not.toBe(
      fingerprintPublicKey(callback.publicKey),
    );
  });

  it("signs and verifies a WIB timestamp with +07:00", () => {
    const body = JSON.stringify({
      partnerReferenceNo: "WIB-TEST",
      amount: { value: "25000.00", currency: "IDR" },
      additionalInfo: { isStatic: false },
    });
    const timestamp = wibIso(new Date("2026-12-14T03:00:00.000Z"));
    expect(timestamp).toBe("2026-12-14T10:00:00+07:00");

    const signature = buildSnapSignature(
      merchant.privateKey,
      "POST",
      "/v1.0/qr/qr-mpm-generate",
      body,
      timestamp,
    );

    expect(
      verifySnapSignature({
        publicKeyPem: merchant.publicKey,
        method: "POST",
        endpointPath: "/v1.0/qr/qr-mpm-generate",
        rawBody: body,
        timestamp,
        signature,
      }),
    ).toBe(true);
  });

  it("rejects a tampered request body", () => {
    const signature = buildSnapSignature(
      merchant.privateKey,
      "POST",
      "/v1.0/qr/qr-mpm-generate",
      body,
      timestamp,
    );

    expect(
      verifySnapSignature({
        publicKeyPem: merchant.publicKey,
        method: "POST",
        endpointPath: "/v1.0/qr/qr-mpm-generate",
        rawBody: `${body}tampered`,
        timestamp,
        signature,
      }),
    ).toBe(false);
  });

  it("accepts a valid callback signature and rejects a mismatch", () => {
    const callbackBody = JSON.stringify({
      originalPartnerReferenceNo: "NP-TRX-SIG",
      latestTransactionStatus: "00",
    });
    const callbackTimestamp = new Date().toISOString();
    const callbackHashed = createHash("sha256")
      .update(callbackBody)
      .digest("hex");
    const callbackStringToSign = `POST:/v1.0/qr/qr-mpm-notify:${callbackHashed}:${callbackTimestamp}`;
    const signature = createSign("RSA-SHA256")
      .update(callbackStringToSign)
      .sign(callback.privateKey, "base64");

    expect(
      verifySnapSignature({
        publicKeyPem: callback.publicKey,
        method: "POST",
        endpointPath: "/v1.0/qr/qr-mpm-notify",
        rawBody: callbackBody,
        timestamp: callbackTimestamp,
        signature,
      }),
    ).toBe(true);

    expect(
      verifySnapSignature({
        publicKeyPem: merchant.publicKey,
        method: "POST",
        endpointPath: "/v1.0/qr/qr-mpm-notify",
        rawBody: callbackBody,
        timestamp: callbackTimestamp,
        signature,
      }),
    ).toBe(false);
  });

  it("rejects a callback signature made with the wrong key", () => {
    const callbackBody = JSON.stringify({ latestTransactionStatus: "00" });
    const callbackTimestamp = new Date().toISOString();
    const callbackHashed = createHash("sha256")
      .update(callbackBody)
      .digest("hex");
    const callbackStringToSign = `POST:/v1.0/qr/qr-mpm-notify:${callbackHashed}:${callbackTimestamp}`;
    const signature = createSign("RSA-SHA256")
      .update(callbackStringToSign)
      .sign(merchant.privateKey, "base64");

    expect(
      verifySnapSignature({
        publicKeyPem: callback.publicKey,
        method: "POST",
        endpointPath: "/v1.0/qr/qr-mpm-notify",
        rawBody: callbackBody,
        timestamp: callbackTimestamp,
        signature,
      }),
    ).toBe(false);
  });
});

describe("BinderPay singleton configuration", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("reports live ready only with complete credentials", async () => {
    vi.stubEnv("BINDERPAY_MODE", "production");
    vi.stubEnv("BINDERPAY_BASE_URL", "https://api.binderpay.id");
    vi.stubEnv("BINDERPAY_PARTNER_ID", "BP_TEST_123");
    vi.stubEnv("BINDERPAY_CHANNEL_ID", "QRIS");
    vi.stubEnv("BINDERPAY_PRIVATE_KEY_PEM", merchant.privateKey);
    vi.stubEnv("BINDERPAY_PUBLIC_KEY_PEM", callback.publicKey);
    vi.resetModules();

    const mod = await import("@/server/config");

    expect(mod.isBinderPayConfigured()).toBe(true);
    expect(mod.isPaymentProviderConfigured()).toBe(true);
    expect(mod.getBinderPayConfig().readyForLive).toBe(true);
    expect(mod.getBinderPayConfig().partnerId).toBe("BP****23");
    expect(mod.getBinderPayConfig().requestKeyFingerprint).toBe(
      fingerprintPrivateKey(merchant.privateKey),
    );
    expect(JSON.stringify(mod.getBinderPayConfig())).not.toContain(
      "BEGIN PRIVATE KEY",
    );
  });

  it("does not treat a live mode with a missing partner as configured", async () => {
    vi.stubEnv("BINDERPAY_MODE", "production");
    vi.stubEnv("BINDERPAY_BASE_URL", "https://api.binderpay.id");
    vi.stubEnv("BINDERPAY_PARTNER_ID", "");
    vi.stubEnv("BINDERPAY_PRIVATE_KEY_PEM", merchant.privateKey);
    vi.stubEnv("BINDERPAY_PUBLIC_KEY_PEM", callback.publicKey);
    vi.resetModules();

    const mod = await import("@/server/config");

    expect(mod.isBinderPayConfigured()).toBe(false);
    expect(mod.isPaymentProviderConfigured()).toBe(false);
    expectProviderError(
      () => mod.requireBinderPayConfig(),
      BINDERPAY_NOT_CONFIGURED,
    );
  });

  it("rejects an invalid callback key in the singleton", async () => {
    vi.stubEnv("BINDERPAY_MODE", "production");
    vi.stubEnv("BINDERPAY_BASE_URL", "https://api.binderpay.id");
    vi.stubEnv("BINDERPAY_PARTNER_ID", "BP_TEST_123");
    vi.stubEnv("BINDERPAY_PRIVATE_KEY_PEM", merchant.privateKey);
    vi.stubEnv("BINDERPAY_PUBLIC_KEY_PEM", "not-a-pem");
    vi.resetModules();

    const mod = await import("@/server/config");

    expect(mod.isPaymentProviderConfigured()).toBe(false);
    expect(mod.getBinderPayConfig().reasons.join(" ")).toMatch(
      /bukan blok PEM/i,
    );
  });

  it("maps sandbox mode to simulator in the singleton", async () => {
    vi.stubEnv("BINDERPAY_MODE", "sandbox");
    vi.stubEnv("BINDERPAY_BASE_URL", "https://api-sandbox.binderpay.id");
    vi.stubEnv("BINDERPAY_PARTNER_ID", "BP_TEST_123");
    vi.stubEnv("BINDERPAY_PRIVATE_KEY_PEM", merchant.privateKey);
    vi.stubEnv("BINDERPAY_PUBLIC_KEY_PEM", callback.publicKey);
    vi.resetModules();

    const mod = await import("@/server/config");

    expect(mod.getBinderPayConfig().mode).toBe("simulator");
    expect(mod.isPaymentProviderConfigured()).toBe(true);
    expect(mod.isBinderPayConfigured()).toBe(false);
  });
});