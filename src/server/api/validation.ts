import type { NextResponse } from "next/server";
import type { ZodError } from "zod";
import { apiError } from "@/server/http";

export function validationErrorResponse(
  error: ZodError,
  requestId: string,
): NextResponse {
  const message =
    error.issues
      .slice(0, 3)
      .map((issue) => {
        const path = issue.path.join(".");
        return path ? `${path}: ${issue.message}` : issue.message;
      })
      .join("; ") || "Input tidak valid.";
  return apiError(400, "VALIDATION_ERROR", message, requestId);
}

export function paginationFrom(url: URL): { page: number; limit: number } {
  const pageRaw = Number(url.searchParams.get("page") ?? "1");
  const limitRaw = Number(url.searchParams.get("limit") ?? "20");
  const page = Number.isSafeInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  const limit =
    Number.isSafeInteger(limitRaw) && limitRaw > 0
      ? Math.min(limitRaw, 100)
      : 20;
  return { page, limit };
}
