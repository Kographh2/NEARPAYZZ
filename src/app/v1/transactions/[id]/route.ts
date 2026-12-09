import {
  authenticateApiRequest,
  apiError,
  handleApiException,
  jsonResponse,
} from "@/server/http";
import {
  getTransactionByIdForProject,
  serializeTransaction,
} from "@/server/services/transactions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authenticateApiRequest(request);
  if (!auth.ok) return auth.response;
  const { context } = auth;
  const { id } = await params;

  try {
    const txn = await getTransactionByIdForProject(id, context.project.id);
    if (!txn) {
      return apiError(404, "NOT_FOUND", "Transaksi tidak ditemukan.", context.requestId);
    }
    return jsonResponse({ data: serializeTransaction(txn) }, 200, context.requestId);
  } catch (error) {
    return handleApiException(error, context.requestId);
  }
}
