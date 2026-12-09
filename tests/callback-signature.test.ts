import { describe, expect, it } from "vitest";

process.env.BINDERPAY_MODE = "live";
process.env.BINDERPAY_PARTNER_ID = "partner-test";
process.env.BINDERPAY_PUBLIC_KEY_PEM = "not-a-valid-public-key";

const { handleBinderPayCallback } = await import("@/server/api/binderpay-callback");

interface ErrorBody {
  error: { code: string };
}

function signedRequest(input: {
  timestamp: string;
  signature: string;
  partnerId: string;
  externalId: string;
}): Request {
  return new Request("http://localhost/v1/webhooks/binderpay/qris", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-timestamp": input.timestamp,
      "x-signature": input.signature,
      "x-partner-id": input.partnerId,
      "x-external-id": input.externalId,
    },
    body: JSON.stringify({
      originalPartnerReferenceNo: "NP-TRX-SIG",
      latestTransactionStatus: "00",
      amount: { value: "10000.00", currency: "IDR" },
    }),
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
    const response = await handleBinderPayCallback(
      signedRequest({
        timestamp: new Date().toISOString(),
        signature: "abc",
        partnerId: "someone-else",
        externalId: "ext-sig-1",
      }),
    );
    expect(response.status).toBe(401);
    const body = (await response.json()) as ErrorBody;
    expect(body.error.code).toBe("INVALID_PARTNER");
  });

  it("rejects stale timestamps", async () => {
    const response = await handleBinderPayCallback(
      signedRequest({
        timestamp: new Date(Date.now() - 10 * 60_000).toISOString(),
        signature: "abc",
        partnerId: "partner-test",
        externalId: "ext-sig-2",
      }),
    );
    expect(response.status).toBe(401);
    const body = (await response.json()) as ErrorBody;
    expect(body.error.code).toBe("STALE_CALLBACK");
  });

  it("rejects invalid signatures", async () => {
    const response = await handleBinderPayCallback(
      signedRequest({
        timestamp: new Date().toISOString(),
        signature: "invalid-signature",
        partnerId: "partner-test",
        externalId: "ext-sig-3",
      }),
    );
    expect(response.status).toBe(401);
    const body = (await response.json()) as ErrorBody;
    expect(body.error.code).toBe("INVALID_SIGNATURE");
  });
});
