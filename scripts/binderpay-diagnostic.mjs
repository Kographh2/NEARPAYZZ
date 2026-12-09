import { createHash, createPublicKey, createSign, createVerify, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(path.join(process.cwd(), file));
  } catch {
    // Optional file; shell environment may provide the values instead.
  }
}

const ENDPOINT_PATH = "/v1.0/qr/qr-mpm-generate";
const SANDBOX_ORIGIN = "https://api-sandbox.binderpay.id";

function envValue(name, fallback = "") {
  const value = process.env[name];
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function readPem(envName, pathEnvName, defaultFile) {
  const inline = envValue(envName);
  if (inline.includes("-----BEGIN") && inline.includes("-----END")) {
    return inline.replace(/\\n/g, "\n");
  }
  const file = envValue(pathEnvName, defaultFile);
  return readFileSync(path.resolve(process.cwd(), file), "utf8");
}

function sha256Hex(value) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function wibIso(date = new Date()) {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return wib.toISOString().replace(/\.\d{3}Z$/, "+07:00");
}

function maskPartner(id) {
  if (!id) return null;
  if (id.length <= 4) return "****";
  return `${id.slice(0, 2)}****${id.slice(-2)}`;
}

function maskSignature(signature) {
  if (!signature) return null;
  return `${signature.slice(0, 10)}...(${signature.length} chars, base64)`;
}

function fingerprint(pem) {
  const der = createPublicKey(pem).export({ type: "spki", format: "der" });
  return createHash("sha256").update(der).digest("hex");
}

const baseUrl = envValue("BINDERPAY_BASE_URL", SANDBOX_ORIGIN).replace(/\/$/, "");
if (baseUrl !== SANDBOX_ORIGIN) {
  console.error(`Refusing to run: BINDERPAY_BASE_URL must be ${SANDBOX_ORIGIN} (got ${baseUrl}).`);
  process.exit(1);
}

const partnerId = envValue("BINDERPAY_PARTNER_ID");
const channelId = envValue("BINDERPAY_CHANNEL_ID", "QRIS");
const privateKeyPem = readPem("BINDERPAY_PRIVATE_KEY_PEM", "BINDERPAY_PRIVATE_KEY_PATH", "private_key.pem");

if (!partnerId) {
  console.error("Missing BINDERPAY_PARTNER_ID.");
  process.exit(1);
}

let callbackKeyFingerprint = null;
let callbackKeyVerifies = null;
try {
  const callbackKeyPem = readPem("BINDERPAY_PUBLIC_KEY_PEM", "BINDERPAY_PUBLIC_KEY_PATH", "public_key.pem");
  callbackKeyFingerprint = fingerprint(callbackKeyPem);
  callbackKeyVerifies = (stringToSign, signature) =>
    createVerify("RSA-SHA256").update(stringToSign, "utf8").verify(callbackKeyPem, Buffer.from(signature, "base64"));
} catch {
  // Callback key is optional for this diagnostic.
}

const signedAt = new Date();
const partnerReferenceNo = `NP-DIAG-${signedAt.getTime()}-${randomBytes(3).toString("hex")}`;
const externalId = randomUUID();
const expiresAt = new Date(signedAt.getTime() + 30 * 60 * 1000);

const payload = {
  partnerReferenceNo,
  amount: { value: "1000.00", currency: "IDR" },
  validityPeriod: wibIso(expiresAt),
  additionalInfo: { isStatic: false },
};
const body = JSON.stringify(payload);
const timestamp = wibIso(signedAt);
const hashedBody = sha256Hex(body);
const stringToSign = `POST:${ENDPOINT_PATH}:${hashedBody}:${timestamp}`;

const signer = createSign("RSA-SHA256");
signer.update(stringToSign, "utf8");
signer.end();
const signature = signer.sign(privateKeyPem, "base64");

const signerPublicKeyPem = createPublicKey(privateKeyPem).export({ type: "spki", format: "pem" });
const signerKeyFingerprint = fingerprint(signerPublicKeyPem);
const selfVerifies = createVerify("RSA-SHA256")
  .update(stringToSign, "utf8")
  .verify(signerPublicKeyPem, Buffer.from(signature, "base64"));

const headers = {
  "Content-Type": "application/json",
  "X-TIMESTAMP": timestamp,
  "X-SIGNATURE": signature,
  "X-PARTNER-ID": partnerId,
  "X-EXTERNAL-ID": externalId,
  "CHANNEL-ID": channelId,
};

const requestSentAt = new Date();
let response;
let rawBody;
let responseReadAt = null;

try {
  response = await fetch(`${baseUrl}${ENDPOINT_PATH}`, {
    method: "POST",
    headers,
    body,
    signal: AbortSignal.timeout(15_000),
  });
  rawBody = await response.text();
  responseReadAt = new Date();
} catch (error) {
  console.error(JSON.stringify({
    result: "TRANSPORT_ERROR",
    message: error instanceof Error ? error.message : String(error),
    endpoint: ENDPOINT_PATH,
    signedAtUtc: signedAt.toISOString(),
    xTimestamp: timestamp,
  }, null, 2));
  process.exit(1);
}

let parsedBody = null;
try {
  parsedBody = rawBody ? JSON.parse(rawBody) : null;
} catch {
  parsedBody = null;
}

const keepHeaders = ["content-type", "date", "server", "x-request-id", "x-correlation-id", "request-id", "trace-id"];
const responseHeaders = {};
for (const name of keepHeaders) {
  const value = response.headers.get(name);
  if (value) responseHeaders[name] = value;
}

const serverDate = response.headers.get("date");
const responseCode = parsedBody && typeof parsedBody === "object" && typeof parsedBody.responseCode === "string"
  ? parsedBody.responseCode
  : null;
const responseMessage = parsedBody && typeof parsedBody === "object" && typeof parsedBody.responseMessage === "string"
  ? parsedBody.responseMessage
  : null;

const report = {
  result: response.ok && responseCode === "2004700" ? "SUCCESS" : "REJECTED",
  generatedAtUtc: new Date().toISOString(),
  endpoint: {
    method: "POST",
    url: `${baseUrl}${ENDPOINT_PATH}`,
    path: ENDPOINT_PATH,
  },
  environment: {
    binderpayMode: envValue("BINDERPAY_MODE", "(unset)"),
    baseUrl,
    channelId,
    partnerId: maskPartner(partnerId),
  },
  request: {
    partnerReferenceNo,
    externalId,
    body,
    hashedBody,
    stringToSign,
    xTimestamp: timestamp,
    xSignature: maskSignature(signature),
    signedAtUtc: signedAt.toISOString(),
    requestSentAtUtc: requestSentAt.toISOString(),
    timestampMillisecondsTruncated: signedAt.getTime() - new Date(timestamp).getTime(),
    timestampUsedForSignatureEqualsHeader: true,
    sendDelayMs: requestSentAt.getTime() - signedAt.getTime(),
    timestampContainsMilliseconds: /\.\d{3}/.test(timestamp),
    timestampOffset: timestamp.slice(-6),
    headersSent: {
      "Content-Type": headers["Content-Type"],
      "X-TIMESTAMP": timestamp,
      "X-PARTNER-ID": maskPartner(partnerId),
      "X-EXTERNAL-ID": externalId,
      "CHANNEL-ID": channelId,
      "X-SIGNATURE": maskSignature(signature),
    },
  },
  signatureSelfCheck: {
    signerPublicKeySha256Fingerprint: signerKeyFingerprint,
    signatureVerifiesWithSignerPublicKey: selfVerifies,
    registeredCallbackKeySha256Fingerprint: callbackKeyFingerprint,
    signatureVerifiesWithRepoCallbackPublicKey: callbackKeyVerifies
      ? callbackKeyVerifies(stringToSign, signature)
      : null,
  },
  clockSkew: {
    localUtcAtRequest: requestSentAt.toISOString(),
    serverDateHeader: serverDate,
    serverMinusLocalMs: serverDate ? new Date(serverDate).getTime() - (responseReadAt ?? new Date()).getTime() : null,
    note: "Server Date header has one-second precision.",
  },
  response: {
    httpStatus: response.status,
    httpStatusText: response.statusText,
    responseCode,
    responseMessage,
    headers: responseHeaders,
    rawBody: rawBody.length > 4000 ? `${rawBody.slice(0, 4000)}...(${rawBody.length} chars)` : rawBody,
    responseReadAtUtc: responseReadAt ? responseReadAt.toISOString() : null,
  },
};

mkdirSync(path.join(process.cwd(), "diagnostics"), { recursive: true });
const reportPath = path.join(process.cwd(), "diagnostics", "binderpay-diagnostic.json");
writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

console.log(JSON.stringify({
  result: report.result,
  httpStatus: report.response.httpStatus,
  responseCode: report.response.responseCode,
  responseMessage: report.response.responseMessage,
  rawBody: report.response.rawBody,
  xTimestamp: report.request.xTimestamp,
  signedAtUtc: report.request.signedAtUtc,
  sendDelayMs: report.request.sendDelayMs,
  serverMinusLocalMs: report.clockSkew.serverMinusLocalMs,
  signatureVerifiesWithSignerPublicKey: report.signatureSelfCheck.signatureVerifiesWithSignerPublicKey,
  signatureVerifiesWithRepoCallbackPublicKey: report.signatureSelfCheck.signatureVerifiesWithRepoCallbackPublicKey,
  signerPublicKeySha256Fingerprint: report.signatureSelfCheck.signerPublicKeySha256Fingerprint,
  reportPath,
}, null, 2));

if (report.result !== "SUCCESS") {
  process.exitCode = 2;
}
