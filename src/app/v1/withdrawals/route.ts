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
  createWithdrawal,
  listUserWithdrawals,
  withdrawalStatusLabel,
} from "@/server/services/wallet";
import { MIN_WITHDRAWAL_IDR } from "@/shared";
import { validationErrorResponse } from "@/server/api/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  amount: z.number().int().min(MIN_WITHDRAWAL_IDR),
  destination: z.object({
    bankName: z.string().trim().min(1).max(80),
    accountNumber: z.string().trim().min(4).max(40),
    accountName: z.string().trim().min(1).max(120),
  }),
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
      scope: `api:withdrawals:create:${context.userId}`,
      key: idempotency.key,
      payload: parsed.data,
      handler: async () => {
        const created = await createWithdrawal({
          userId: context.userId,
          amountIdr: parsed.data.amount,
          destination: parsed.data.destination,
        });
        if (!created.ok) {
          return {
            status: 422,
            body: {
              error: {
                code: "WITHDRAWAL_REJECTED",
                message: created.error,
                request_id: context.requestId,
              },
            },
          };
        }
        return {
          status: 201,
          body: {
            data: {
              id: created.id,
              amountIdr: parsed.data.amount,
              status: "pending",
              statusLabel: withdrawalStatusLabel("pending"),
            },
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
  const { context } = auth;

  const limitRaw = Number(new URL(request.url).searchParams.get("limit") ?? "20");
  const limit =
    Number.isSafeInteger(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 100) : 20;

  try {
    const withdrawals = await listUserWithdrawals(context.userId, limit);
    return jsonResponse(
      {
        data: withdrawals.map((item) => ({
          id: item.id,
          amountIdr: item.amount_idr,
          status: item.status,
          statusLabel: withdrawalStatusLabel(item.status),
          reviewNote: item.review_note,
          paidAt: item.paid_at,
          createdAt: item.created_at,
        })),
      },
      200,
      context.requestId,
    );
  } catch (error) {
    return handleApiException(error, context.requestId);
  }
}

export async function PUT(request: Request) {
  const auth = await authenticateApiRequest(request);
  if (!auth.ok) return auth.response;
  return apiError(
    405,
    "METHOD_NOT_ALLOWED",
    "Gunakan POST atau GET.",
    auth.context.requestId,
  );
}
