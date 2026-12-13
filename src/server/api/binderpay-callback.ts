import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/server/db";
import { newId, nowIso, sha256Hex } from "@/server/crypto";
import { config } from "@/server/config";
import {
  mapProviderStatusCode,
  normalizeProviderAmount,
  validateBinderPayTimestamp,
  verifySnapSignature,
} from "@/server/providers/binderpay";
import { reconcileTransactionPayment } from "@/server/services/transactions";
import { reconcileLicensePayment } from "@/server/services/licenses";

const SUCCESS_BODY = { responseCode: "2005200", responseMessage: "success" };

const callbackSchema = z
  .object({
    originalPartnerReferenceNo: z.string().optional(),
    partnerReferenceNo: z.string().optional(),
    latestTransactionStatus: z
      .union([z.string(), z.object({ code: z.string() }).passthrough()])
      .optional(),
    amount: z
      .object({
        value: z.union([z.string(), z.number()]).nullish(),
        currency: z.string().nullish(),
      })
      .nullish(),
    paidTime: z.string().nullish(),
    additionalInfo: z
      .object({ contractId: z.string().nullish() })
      .passthrough()
      .nullish(),
  })
  .passthrough();

function errorResponse(status: number, code: string, message: string): NextResponse {
  return NextResponse.json(
    { error: { code, message, request_id: `callback-${Date.now()}` } },
    { status },
  );
}

function successResponse(): NextResponse {
  return NextResponse.json(SUCCESS_BODY, { status: 200 });
}

export async function handleBinderPayCallback(request: Request): Promise<NextResponse> {
  const rawBody = await request.text();

  const timestamp = request.headers.get("x-timestamp") ?? "";
  const signature = request.headers.get("x-signature") ?? "";
  const partnerId = request.headers.get("x-partner-id") ?? "";
  const externalId = request.headers.get("x-external-id") ?? "";
  const simulatorBypass = config.binderpay.mode === "simulator";

  let signatureValid = false;
  if (!simulatorBypass) {
    if (!timestamp || !signature || !partnerId || !externalId) {
      return errorResponse(
        400,
        "INVALID_CALLBACK",
        "Header X-TIMESTAMP, X-SIGNATURE, X-PARTNER-ID, dan X-EXTERNAL-ID wajib ada.",
      );
    }
    if (!config.binderpay.partnerId || partnerId !== config.binderpay.partnerId) {
      return errorResponse(401, "INVALID_PARTNER", "Partner ID tidak dikenal.");
    }
    if (
      !config.binderpay.publicKeyPem ||
      !config.binderpay.publicKeyInfo.valid
    ) {
      return errorResponse(
        503,
        config.binderpay.publicKeyPem
          ? "CALLBACK_KEY_INVALID"
          : "CALLBACK_KEY_MISSING",
        config.binderpay.publicKeyPem
          ? "Kunci public callback BinderPay tidak valid di server."
          : "Public key BinderPay belum dikonfigurasi di server.",
      );
    }
    if (!validateBinderPayTimestamp(timestamp)) {
      return errorResponse(401, "STALE_CALLBACK", "Timestamp callback di luar toleransi.");
    }
    signatureValid = verifySnapSignature({
      publicKeyPem: config.binderpay.publicKeyPem,
      method: "POST",
      endpointPath: config.binderpay.callbackPath,
      rawBody,
      timestamp,
      signature,
    });
    if (!signatureValid) {
      return errorResponse(401, "INVALID_SIGNATURE", "Signature callback tidak valid.");
    }
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return errorResponse(400, "INVALID_JSON", "Body callback bukan JSON valid.");
  }

  const parsed = callbackSchema.safeParse(parsedBody);
  if (!parsed.success) {
    return errorResponse(400, "INVALID_CALLBACK", "Struktur callback tidak dikenali.");
  }
  const callback = parsed.data;

  const reference =
    callback.originalPartnerReferenceNo?.trim() ||
    callback.partnerReferenceNo?.trim() ||
    "";
  const statusRaw =
    typeof callback.latestTransactionStatus === "string"
      ? callback.latestTransactionStatus
      : (callback.latestTransactionStatus?.code ?? "");
  if (!reference || !statusRaw) {
    return errorResponse(
      400,
      "INVALID_CALLBACK",
      "Reference atau status transaksi tidak ditemukan pada callback.",
    );
  }

  const mappedStatus = mapProviderStatusCode(statusRaw);
  const amountIdr = normalizeProviderAmount(callback.amount?.value);
  const currency = callback.amount?.currency ?? null;
  const contractId = callback.additionalInfo?.contractId ?? null;
  let paidAt: string | null = null;
  if (callback.paidTime) {
    const parsedDate = new Date(callback.paidTime);
    if (!Number.isNaN(parsedDate.getTime())) paidAt = parsedDate.toISOString();
  }

  const redacted = {
    reference,
    status: statusRaw,
    mappedStatus,
    amountIdr,
    currency,
    contractId,
  };

  const dedupeKey = externalId || `body:${sha256Hex(rawBody)}`;
  const db = await getDb();
  const inserted = await db.run(
    `INSERT INTO provider_events
      (id, provider, external_id, event_type, raw_payload_redacted, signature_valid, processed_at, created_at)
     VALUES (?, 'binderpay', ?, 'qris.callback', ?, ?, NULL, ?)
     ON CONFLICT(external_id) DO NOTHING`,
    [
      newId(),
      dedupeKey,
      JSON.stringify(redacted),
      signatureValid || simulatorBypass ? 1 : 0,
      nowIso(),
    ],
  );
  if (inserted === 0) {
    return successResponse();
  }

  try {
    const txnResult = await reconcileTransactionPayment({
      partnerReferenceNo: reference,
      status: mappedStatus,
      amountIdr,
      currency,
      paidAt,
      contractId,
      source: "callback",
      rawRedacted: redacted,
    });
    if (txnResult.result === "not_found") {
      await reconcileLicensePayment({
        partnerReferenceNo: reference,
        status: mappedStatus,
        amountIdr,
        currency,
        paidAt,
        contractId,
        source: "callback",
        rawRedacted: redacted,
      });
    }
    await db.run(
      "UPDATE provider_events SET processed_at = ? WHERE external_id = ?",
      [nowIso(), dedupeKey],
    );
    return successResponse();
  } catch (error) {
    await db.run(
      "DELETE FROM provider_events WHERE external_id = ? AND processed_at IS NULL",
      [dedupeKey],
    );
    console.error(
      "[binderpay callback]",
      error instanceof Error ? error.message : "unknown error",
    );
    return errorResponse(
      500,
      "CALLBACK_PROCESSING_FAILED",
      "Callback gagal diproses. Coba ulang.",
    );
  }
}
