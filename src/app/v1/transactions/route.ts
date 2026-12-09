import { z } from "zod";
import {
  authenticateApiRequest,
  handleApiException,
  jsonResponse,
} from "@/server/http";
import {
  listProjectTransactions,
  serializeTransaction,
} from "@/server/services/transactions";
import { paginationFrom } from "@/server/api/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const statusSchema = z
  .enum(["pending", "paid", "expired", "cancelled", "failed", "review", "all"])
  .catch("all");

export async function GET(request: Request) {
  const auth = await authenticateApiRequest(request);
  if (!auth.ok) return auth.response;
  const { context } = auth;

  const url = new URL(request.url);
  const { page, limit } = paginationFrom(url);
  const status = statusSchema.parse(url.searchParams.get("status") ?? "all");

  try {
    const { rows, total } = await listProjectTransactions(context.project.id, {
      status,
      page,
      limit,
    });
    return jsonResponse(
      {
        data: rows.map(serializeTransaction),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
      200,
      context.requestId,
    );
  } catch (error) {
    return handleApiException(error, context.requestId);
  }
}
