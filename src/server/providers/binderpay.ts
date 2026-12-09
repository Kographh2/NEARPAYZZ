import { createSign, createVerify } from "node:crypto";
import QRCode from "qrcode";
import { sha256Hex } from "@/server/crypto";
import { config } from "@/server/config";

export type ProviderPaymentStatus =
  | "pending"
  | "paid"
  | "expired"
  | "cancelled"
  | "failed"
  | "refunded"
  | "unknown";

export interface GenerateQrisInput {
  partnerReferenceNo: string;
  amountIdr: number;
  expiresAt: string;
  externalId: string;
}

export interface GeneratedQris {
  qrUrl: string | null;
  qrContent: string | null;
  contractId: string | null;
  expiresAt: string | null;
  amountIdr: number | null;
  currency: string | null;
  responseCode: string | null;
  rawRedacted: Record<string, unknown>;
}

export interface QueriedQris {
  status: ProviderPaymentStatus;
  providerStatusCode: string | null;
  amountIdr: number | null;
  currency: string | null;
  paidAt: string | null;
  contractId: string | null;
  rawRedacted: Record<string, unknown>;
}

export class ProviderError extends Error {
  code: string;
  providerCode?: string;

  constructor(code: string, message: string, providerCode?: string) {
    super(message);
    this.name = "ProviderError";
    this.code = code;
    this.providerCode = providerCode;
  }
}

export function isBinderPayModeLive(): boolean {
  return config.binderpay.mode === "live";
}

export function isSimulatorMode(): boolean {
  return config.binderpay.mode === "simulator";
}

export function wibIso(date: Date = new Date()): string {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return wib.toISOString().replace(/\.\d{3}Z$/, "+07:00");
}

export function validateBinderPayTimestamp(
  timestamp: string,
  nowMs = Date.now(),
  toleranceMs = 5 * 60 * 1000,
): boolean {
  const parsed = new Date(timestamp).getTime();
  if (Number.isNaN(parsed)) return false;
  return Math.abs(nowMs - parsed) <= toleranceMs;
}

export function buildSnapSignature(
  privateKeyPem: string,
  method: string,
  endpointPath: string,
  body: string,
  timestamp: string,
): string {
  const hashedBody = sha256Hex(body);
  const stringToSign = `${method.toUpperCase()}:${endpointPath}:${hashedBody}:${timestamp}`;
  const signer = createSign("RSA-SHA256");
  signer.update(stringToSign);
  signer.end();
  return signer.sign(privateKeyPem, "base64");
}

export function verifySnapSignature(input: {
  publicKeyPem: string;
  method: string;
  endpointPath: string;
  rawBody: string;
  timestamp: string;
  signature: string;
}): boolean {
  try {
    const hashedBody = sha256Hex(input.rawBody);
    const stringToSign = `${input.method.toUpperCase()}:${input.endpointPath}:${hashedBody}:${input.timestamp}`;
    const verifier = createVerify("RSA-SHA256");
    verifier.update(stringToSign);
    verifier.end();
    return verifier.verify(input.publicKeyPem, input.signature, "base64");
  } catch {
    return false;
  }
}

export function isAllowedBinderPayQrUrl(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "https:") return false;
    return (
      url.hostname === "binderpay.id" || url.hostname.endsWith(".binderpay.id")
    );
  } catch {
    return false;
  }
}

export function isAllowedQrDisplayUrl(rawUrl: string | null): boolean {
  if (!rawUrl) return false;
  if (rawUrl.startsWith("data:image/png;base64,")) {
    return config.binderpay.mode === "simulator" && !config.isProd;
  }
  return isAllowedBinderPayQrUrl(rawUrl);
}

export function normalizeProviderAmount(value: unknown): number | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) return null;
    return Number.isSafeInteger(Math.round(value)) ? Math.round(value) : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) return null;
    return Math.round(parsed);
  }
  return null;
}

export function mapProviderStatusCode(code: string | null | undefined): ProviderPaymentStatus {
  switch (code) {
    case "00":
      return "paid";
    case "01":
    case "02":
    case "03":
      return "pending";
    case "04":
      return "refunded";
    case "05":
      return "cancelled";
    case "06":
      return "failed";
    case "07":
    case "08":
      return "unknown";
    default:
      return "unknown";
  }
}

function requiredLiveCredentials(): {
  partnerId: string;
  privateKeyPem: string;
} {
  const { partnerId, privateKeyPem, mode } = config.binderpay;
  if (mode !== "live") {
    throw new ProviderError(
      "PROVIDER_NOT_CONFIGURED",
      "BinderPay belum dikonfigurasi untuk mode live.",
    );
  }
  if (!partnerId || !privateKeyPem) {
    throw new ProviderError(
      "PROVIDER_NOT_CONFIGURED",
      "Kredensial BinderPay (partner ID / private key) belum tersedia.",
    );
  }
  return { partnerId, privateKeyPem };
}

async function snapRequest(
  endpointPath: string,
  payload: unknown,
  externalId: string,
): Promise<Record<string, unknown>> {
  const { partnerId, privateKeyPem } = requiredLiveCredentials();
  const body = JSON.stringify(payload);
  const timestamp = wibIso();
  const signature = buildSnapSignature(
    privateKeyPem,
    "POST",
    endpointPath,
    body,
    timestamp,
  );

  let response: Response;
  try {
    response = await fetch(`${config.binderpay.baseUrl}${endpointPath}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-TIMESTAMP": timestamp,
        "X-SIGNATURE": signature,
        "X-PARTNER-ID": partnerId,
        "X-EXTERNAL-ID": externalId,
        "CHANNEL-ID": config.binderpay.channelId,
      },
      body,
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ProviderError(
      "PROVIDER_UNREACHABLE",
      "Tidak dapat menghubungi BinderPay. Coba lagi.",
    );
  }

  let parsed: Record<string, unknown> = {};
  try {
    parsed = (await response.json()) as Record<string, unknown>;
  } catch {
    throw new ProviderError(
      "PROVIDER_INVALID_RESPONSE",
      "Respons BinderPay tidak dapat dibaca.",
    );
  }

  const responseCode =
    typeof parsed.responseCode === "string" ? parsed.responseCode : null;
  if (!response.ok || !responseCode || !responseCode.startsWith("200")) {
    const providerMessage =
      typeof parsed.responseMessage === "string"
        ? parsed.responseMessage
        : "Permintaan ke BinderPay ditolak.";
    throw new ProviderError(
      "PROVIDER_REJECTED",
      responseCode ? `${responseCode}: ${providerMessage}` : providerMessage,
      responseCode ?? undefined,
    );
  }
  return parsed;
}

function getRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

export async function generateQris(
  input: GenerateQrisInput,
): Promise<GeneratedQris> {
  if (config.binderpay.mode === "simulator") {
    const payload = `NEARPAY-SIM-QRIS|${input.partnerReferenceNo}|${input.amountIdr}`;
    const dataUrl = await QRCode.toDataURL(payload, {
      margin: 1,
      width: 512,
      color: { dark: "#0B0B0F", light: "#FFFFFF" },
    });
    return {
      qrUrl: dataUrl,
      qrContent: payload,
      contractId: "SIM-CONTRACT",
      expiresAt: input.expiresAt,
      amountIdr: input.amountIdr,
      currency: "IDR",
      responseCode: "2004700",
      rawRedacted: { simulator: true, partnerReferenceNo: input.partnerReferenceNo },
    };
  }

  if (config.binderpay.mode !== "live") {
    throw new ProviderError(
      "PROVIDER_DISABLED",
      "Pembayaran belum dikonfigurasi. Hubungi admin NearPay.",
    );
  }

  const response = await snapRequest(
    config.binderpay.generatePath,
    {
      partnerReferenceNo: input.partnerReferenceNo,
      amount: { value: input.amountIdr.toFixed(2), currency: "IDR" },
      validityPeriod: wibIso(new Date(input.expiresAt)),
      additionalInfo: { isStatic: false },
    },
    input.externalId,
  );

  const additionalInfo = getRecord(response.additionalInfo);
  const returnedAmount = getRecord(response.amount);
  const qrUrlRaw = typeof response.qrUrl === "string" ? response.qrUrl : null;
  const qrContent = typeof response.qrContent === "string" ? response.qrContent : null;
  const contractId =
    typeof additionalInfo.contractId === "string" ? additionalInfo.contractId : null;
  const expiresAtRaw =
    typeof additionalInfo.expiredAt === "string" ? additionalInfo.expiredAt : null;
  const parsedExpiry = expiresAtRaw ? new Date(expiresAtRaw) : null;

  return {
    qrUrl: qrUrlRaw && isAllowedBinderPayQrUrl(qrUrlRaw) ? qrUrlRaw : null,
    qrContent,
    contractId,
    expiresAt:
      parsedExpiry && !Number.isNaN(parsedExpiry.getTime())
        ? parsedExpiry.toISOString()
        : null,
    amountIdr: normalizeProviderAmount(returnedAmount.value),
    currency: typeof returnedAmount.currency === "string" ? returnedAmount.currency : null,
    responseCode: typeof response.responseCode === "string" ? response.responseCode : null,
    rawRedacted: {
      responseCode: response.responseCode ?? null,
      responseMessage: response.responseMessage ?? null,
      hasQrUrl: Boolean(qrUrlRaw),
      hasQrContent: Boolean(qrContent),
      contractId,
      amount: returnedAmount,
    },
  };
}

export async function queryQris(input: {
  partnerReferenceNo: string;
  contractId: string | null;
  externalId: string;
}): Promise<QueriedQris> {
  if (config.binderpay.mode !== "live") {
    throw new ProviderError(
      "PROVIDER_NOT_LIVE",
      "Query provider hanya tersedia pada mode live.",
    );
  }

  const response = await snapRequest(
    config.binderpay.queryPath,
    {
      originalPartnerReferenceNo: input.partnerReferenceNo,
      serviceCode: "47",
      additionalInfo: input.contractId ? { contractId: input.contractId } : {},
    },
    input.externalId,
  );

  const latest = getRecord(response.latestTransactionStatus);
  const statusCode =
    typeof response.latestTransactionStatus === "string"
      ? response.latestTransactionStatus
      : typeof latest.code === "string"
        ? latest.code
        : null;
  const additionalInfo = getRecord(response.additionalInfo);
  const amount = getRecord(response.amount);
  const paidTimeRaw = typeof response.paidTime === "string" ? new Date(response.paidTime) : null;

  return {
    status: mapProviderStatusCode(statusCode),
    providerStatusCode: statusCode,
    amountIdr: normalizeProviderAmount(amount.value),
    currency: typeof amount.currency === "string" ? amount.currency : null,
    paidAt:
      paidTimeRaw && !Number.isNaN(paidTimeRaw.getTime())
        ? paidTimeRaw.toISOString()
        : null,
    contractId:
      typeof additionalInfo.contractId === "string"
        ? additionalInfo.contractId
        : input.contractId,
    rawRedacted: {
      responseCode: response.responseCode ?? null,
      latestTransactionStatus: response.latestTransactionStatus ?? null,
      transactionStatusDesc: response.transactionStatusDesc ?? null,
      amount,
    },
  };
}

export async function cancelQris(input: {
  partnerReferenceNo: string;
  reason: string;
  contractId: string | null;
  externalId: string;
}): Promise<Record<string, unknown>> {
  if (config.binderpay.mode === "simulator") {
    return { responseCode: "2005700", simulated: true };
  }
  if (config.binderpay.mode !== "live") {
    throw new ProviderError(
      "PROVIDER_DISABLED",
      "Pembayaran belum dikonfigurasi. Hubungi admin NearPay.",
    );
  }
  const response = await snapRequest(
    config.binderpay.cancelPath,
    {
      originalPartnerReferenceNo: input.partnerReferenceNo,
      reason: input.reason,
      additionalInfo: input.contractId ? { contractId: input.contractId } : {},
    },
    input.externalId,
  );
  return {
    responseCode: response.responseCode ?? null,
    responseMessage: response.responseMessage ?? null,
  };
}
