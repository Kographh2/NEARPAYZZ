import {
  authenticateApiRequest,
  apiError,
  handleApiException,
  jsonResponse,
} from "@/server/http";
import {
  checkDeveloperTransaction,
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

  const shouldCheck = new URL(request.url).searchParams.get("check") === "true";

  try {
    const txn = shouldCheck
      ? await checkDeveloperTransaction(id, context.project.id)
      : await getTransactionByIdForProject(id, context.project.id);
    if (!txn) {
      return apiError(404, "NOT_FOUND", "Transaksi tidak ditemukan.", context.requestId);
    }
    return jsonResponse(
      {
        data: {
          ...serializeTransaction(txn),
          qrContent: txn.qr_content,
        },
      },
      200,
      context.requestId,
    );
  } catch (error) {
    return handleApiException(error, context.requestId);
  }
}
