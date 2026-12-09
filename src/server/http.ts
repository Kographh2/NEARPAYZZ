import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { checkRateLimit } from "@/server/rate-limit";
import { resolveApiKey, touchApiKey, type Project } from "@/server/services/projects";
import { getLicenseState } from "@/server/services/licenses";
import { ServiceError } from "@/server/errors";

export interface ApiContext {
  requestId: string;
  apiKeyId: string;
  userId: string;
  project: Project;
}

export function getRequestId(request: Request): string {
  const header = request.headers.get("x-request-id")?.trim();
  if (header && header.length <= 100) return header;
  return randomUUID();
}

export function getRequestIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  return (
    forwarded.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  );
}

export function apiError(
  status: number,
  code: string,
  message: string,
  requestId: string,
  extraHeaders?: Record<string, string>,
): NextResponse {
  return NextResponse.json(
    { error: { code, message, request_id: requestId } },
    { status, headers: extraHeaders },
  );
}

export function handleApiException(error: unknown, requestId: string): NextResponse {
  if (error instanceof ServiceError) {
    return apiError(error.status, error.code, error.message, requestId);
  }
  console.error(`[api ${requestId}]`, error instanceof Error ? error.message : "unknown error");
  return apiError(
    500,
    "INTERNAL_ERROR",
    "Terjadi kesalahan internal. Hubungi dukungan dengan request ID ini.",
    requestId,
  );
}

export async function authenticateApiRequest(
  request: Request,
): Promise<{ ok: true; context: ApiContext } | { ok: false; response: NextResponse }> {
  const requestId = getRequestId(request);
  const authorization = request.headers.get("authorization") ?? "";
  if (!authorization.toLowerCase().startsWith("bearer ")) {
    return {
      ok: false,
      response: apiError(
        401,
        "UNAUTHORIZED",
        "Gunakan header Authorization: Bearer <api_key>.",
        requestId,
      ),
    };
  }
  const rawKey = authorization.slice(7).trim();
  const resolved = await resolveApiKey(rawKey);
  if (!resolved) {
    return {
      ok: false,
      response: apiError(401, "INVALID_API_KEY", "API key tidak valid.", requestId),
    };
  }

  const keyLimit = checkRateLimit(`api:key:${resolved.apiKeyId}`, 120, 60_000);
  if (!keyLimit.allowed) {
    return {
      ok: false,
      response: apiError(
        429,
        "RATE_LIMITED",
        "Terlalu banyak permintaan. Coba lagi nanti.",
        requestId,
        { "Retry-After": String(keyLimit.retryAfterSeconds) },
      ),
    };
  }
  const ipLimit = checkRateLimit(`api:ip:${getRequestIp(request)}`, 300, 60_000);
  if (!ipLimit.allowed) {
    return {
      ok: false,
      response: apiError(
        429,
        "RATE_LIMITED",
        "Terlalu banyak permintaan dari alamat ini.",
        requestId,
        { "Retry-After": String(ipLimit.retryAfterSeconds) },
      ),
    };
  }

  await touchApiKey(resolved.apiKeyId);

  if (resolved.project.status === "suspended" || resolved.project.status === "terminated") {
    return {
      ok: false,
      response: apiError(403, "PROJECT_INACTIVE", "Project sedang tidak aktif.", requestId),
    };
  }
  if (resolved.project.status === "rejected") {
    return {
      ok: false,
      response: apiError(403, "PROJECT_REJECTED", "Project tidak disetujui.", requestId),
    };
  }

  const license = await getLicenseState(resolved.ownerUserId);
  if (license.locked) {
    return {
      ok: false,
      response: apiError(
        403,
        "LICENSE_REQUIRED",
        "Lisensi aktif diperlukan untuk menggunakan API ini.",
        requestId,
      ),
    };
  }

  return {
    ok: true,
    context: {
      requestId,
      apiKeyId: resolved.apiKeyId,
      userId: resolved.ownerUserId,
      project: resolved.project,
    },
  };
}

export async function readJsonBody(
  request: Request,
  requestId: string,
): Promise<{ ok: true; body: unknown } | { ok: false; response: NextResponse }> {
  try {
    const text = await request.text();
    if (!text.trim()) return { ok: true, body: {} };
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return {
      ok: false,
      response: apiError(400, "INVALID_JSON", "Body JSON tidak valid.", requestId),
    };
  }
}

export function requireIdempotencyKey(
  request: Request,
  requestId: string,
): { ok: true; key: string } | { ok: false; response: NextResponse } {
  const key = request.headers.get("idempotency-key")?.trim();
  if (!key || key.length < 8 || key.length > 200) {
    return {
      ok: false,
      response: apiError(
        400,
        "IDEMPOTENCY_KEY_REQUIRED",
        "Header Idempotency-Key wajib diisi (8-200 karakter).",
        requestId,
      ),
    };
  }
  return { ok: true, key };
}

export function jsonResponse(
  body: unknown,
  status = 200,
  requestId?: string,
): NextResponse {
  const response = NextResponse.json(body, { status });
  if (requestId) response.headers.set("X-Request-Id", requestId);
  return response;
}
