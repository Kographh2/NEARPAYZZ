import { expect, it } from "vitest";

process.env.BINDERPAY_MODE = "live";
process.env.BINDERPAY_PARTNER_ID = "partner-test";
process.env.BINDERPAY_PUBLIC_KEY_PEM =
  "-----BEGIN PUBLIC KEY-----\nnot-a-real-key\n-----END PUBLIC KEY-----";

const { handleBinderPayCallback } = await import(
  "@/server/api/binderpay-callback"
);

interface ErrorBody {
  error: { code: string };
}

it("returns 503 when the callback public key is invalid", async () => {
  const request = new Request("http://localhost/v1/webhooks/binderpay/qris", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-timestamp": new Date().toISOString(),
      "x-signature": "abc",
      "x-partner-id": "partner-test",
      "x-external-id": "ext-invalid-key",
    },
    body: JSON.stringify({
      originalPartnerReferenceNo: "NP-TRX-SIG",
      latestTransactionStatus: "00",
    }),
  });

  const response = await handleBinderPayCallback(request);
  expect(response.status).toBe(503);
  const body = (await response.json()) as ErrorBody;
  expect(body.error.code).toBe("CALLBACK_KEY_INVALID");
});