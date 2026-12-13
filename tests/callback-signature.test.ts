import { createHash, createSign, generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";

process.env.BINDERPAY_MODE = "live";
process.env.BINDERPAY_PARTNER_ID = "partner-test";

const callbackKeyPair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const callbackPublicKeyPem = callbackKeyPair.publicKey
  .export({ type: "spki", format: "pem" })
  .toString();
const wrongKeyPair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const wrongPrivateKey = wrongKeyPair.privateKey
  .export({ type: "pkcs8", format: "pem" })
  .toString();

process.env.BINDERPAY_PUBLIC_KEY_PEM = callbackPublicKeyPem;

const { handleBinderPayCallback } = await import(
  "@/server/api/binderpay-callback"
);

interface ErrorBody {
  error: { code: string };
}

function callbackBody(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    originalPartnerReferenceNo: "NP-TRX-SIG",
    latestTransactionStatus: "00",
    amount: { value: "10000.00", currency: "IDR" },
    ...overrides,
  });
}

function sign(body: string, timestamp: string, privateKey: string): string {
  const hashedBody = createHash("sha256").update(body).digest("hex");
  const stringToSign = `POST:/v1.0/qr/qr-mpm-notify:${hashedBody}:${timestamp}`;
  return createSign("RSA-SHA256").update(stringToSign).sign(privateKey, "base64");
}

function signedRequest(input: {
  timestamp: string;
  signature: string;
  partnerId: string;
  externalId: string;
  body?: string;
}): Request {
  const body = input.body ?? callbackBody();
  return new Request("http://localhost/v1/webhooks/binderpay/qris", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-timestamp": input.timestamp,
      "x-signature": input.signature,
      "x-partner-id": input.partnerId,
      "x-external-id": input.externalId,
    },
    body,
  });
}

describe("BinderPay callback signature gate (live mode)", () => {
  it("rejects callbacks missing security headers", async () => {
    const response = await handleBinderPayCallback(
      new Request("http://localhost/v1/webhooks/binderpay/qris", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ originalPartnerReferenceNo: "x" }),
      }),
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as ErrorBody;
    expect(body.error.code).toBe("INVALID_CALLBACK");
  });

  it("rejects unknown partners", async () => {
    const timestamp = new Date().toISOString();
    const response = await handleBinderPayCallback(
      signedRequest({
        timestamp,
        signature: "abc",
        partnerId: "someone-else",
        externalId: "ext-sig-1",
        body: callbackBody(),
      }),
    );
    expect(response.status).toBe(401);
    const body = (await response.json()) as ErrorBody;
    expect(body.error.code).toBe("INVALID_PARTNER");
  });

  it("rejects stale timestamps", async () => {
    const timestamp = new Date(Date.now() - 10 * 60_000).toISOString();
    const response = await handleBinderPayCallback(
      signedRequest({
        timestamp,
        signature: "abc",
        partnerId: "partner-test",
        externalId: "ext-sig-2",
        body: callbackBody(),
      }),
    );
    expect(response.status).toBe(401);
    const body = (await response.json()) as ErrorBody;
    expect(body.error.code).toBe("STALE_CALLBACK");
  });

  it("rejects a signature from the wrong key", async () => {
    const timestamp = new Date().toISOString();
    const body = callbackBody();
    const signature = sign(body, timestamp, wrongPrivateKey);
    const response = await handleBinderPayCallback(
      signedRequest({
        timestamp,
        signature,
        partnerId: "partner-test",
        externalId: "ext-sig-3",
        body,
      }),
    );
    expect(response.status).toBe(401);
    const bodyJson = (await response.json()) as ErrorBody;
    expect(bodyJson.error.code).toBe("INVALID_SIGNATURE");
  });

  it("rejects a tampered callback body", async () => {
    const timestamp = new Date().toISOString();
    const body = callbackBody();
    const signature = sign(body, timestamp, callbackKeyPair.privateKey
      .export({ type: "pkcs8", format: "pem" })
      .toString());
    const tampered = body.replace("10000.00", "99999.00");
    const response = await handleBinderPayCallback(
      signedRequest({
        timestamp,
        signature,
        partnerId: "partner-test",
        externalId: "ext-sig-4",
        body: tampered,
      }),
    );
    expect(response.status).toBe(401);
    const bodyJson = (await response.json()) as ErrorBody;
    expect(bodyJson.error.code).toBe("INVALID_SIGNATURE");
  });

  it("rejects malformed signatures", async () => {
    const timestamp = new Date().toISOString();
    const response = await handleBinderPayCallback(
      signedRequest({
        timestamp,
        signature: "invalid-signature",
        partnerId: "partner-test",
        externalId: "ext-sig-5",
        body: callbackBody(),
      }),
    );
    expect(response.status).toBe(401);
    const body = (await response.json()) as ErrorBody;
    expect(body.error.code).toBe("INVALID_SIGNATURE");
  });
});