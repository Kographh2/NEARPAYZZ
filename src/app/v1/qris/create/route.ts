import { z } from "zod";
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
  createDeveloperTransaction,
  serializeTransaction,
} from "@/server/services/transactions";
import { validationErrorResponse } from "@/server/api/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  externalId: z.string().trim().min(1).max(64),
  amount: z.number().int().positive(),
  description: z.string().trim().max(200).optional(),
});

export async function POST(request: Request) {
  const auth = await authenticateApiRequest(request);
  if (!auth.ok) return auth.response;
  const { context } = auth;

  const body = await readJsonBody(request, context.requestId);
  if (!body.ok) return body.response;

  const parsed = schema.safeParse(body.body);
  if (!parsed.success) return validationErrorResponse(parsed.error, context.requestId);

  const idempotency = requireIdempotencyKey(request, context.requestId);
  if (!idempotency.ok) return idempotency.response;

  try {
    const result = await withIdempotency({
      scope: `api:qris:create:${context.project.id}`,
      key: idempotency.key,
      payload: parsed.data,
      handler: async () => {
        const created = await createDeveloperTransaction({
          userId: context.userId,
          project: context.project,
          externalId: parsed.data.externalId,
          amountIdr: parsed.data.amount,
          description: parsed.data.description ?? null,
        });
        return {
          status: created.reused ? 200 : 201,
          body: {
            data: serializeTransaction(created.transaction),
            reused: created.reused,
          },
        };
      },
    });
    return jsonResponse(result.body, result.status, context.requestId);
  } catch (error) {
    return handleApiException(error, context.requestId);
  }
}

export async function GET(request: Request) {
  const auth = await authenticateApiRequest(request);
  if (!auth.ok) return auth.response;
  return apiError(
    405,
    "METHOD_NOT_ALLOWED",
    "Gunakan POST untuk membuat QRIS.",
    auth.context.requestId,
  );
}
