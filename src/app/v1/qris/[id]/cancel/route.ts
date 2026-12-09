import {
  authenticateApiRequest,
  apiError,
  handleApiException,
  jsonResponse,
  readJsonBody,
  requireIdempotencyKey,
} from "@/server/http";
import { withIdempotency } from "@/server/services/idempotency";
import {
  cancelDeveloperTransaction,
  serializeTransaction,
} from "@/server/services/transactions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authenticateApiRequest(request);
  if (!auth.ok) return auth.response;
  const { context } = auth;
  const { id } = await params;

  const body = await readJsonBody(request, context.requestId);
  if (!body.ok) return body.response;

  const idempotency = requireIdempotencyKey(request, context.requestId);
  if (!idempotency.ok) return idempotency.response;

  try {
    const result = await withIdempotency({
      scope: `api:qris:cancel:${context.project.id}:${id}`,
      key: idempotency.key,
      payload: { id },
      handler: async () => {
        const txn = await cancelDeveloperTransaction(context.userId, id);
        return { status: 200, body: { data: serializeTransaction(txn) } };
      },
    });
    return jsonResponse(result.body, result.status, context.requestId);
  } catch (error) {
    return handleApiException(error, context.requestId);
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  void params;
  const auth = await authenticateApiRequest(request);
  if (!auth.ok) return auth.response;
  return apiError(
    405,
    "METHOD_NOT_ALLOWED",
    "Gunakan POST untuk membatalkan QRIS.",
    auth.context.requestId,
  );
}
