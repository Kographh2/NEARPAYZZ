import {
  authenticateApiRequest,
  handleApiException,
  jsonResponse,
} from "@/server/http";
import { listWalletLedger } from "@/server/services/wallet";
import { paginationFrom } from "@/server/api/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await authenticateApiRequest(request);
  if (!auth.ok) return auth.response;
  const { context } = auth;

  const { page, limit } = paginationFrom(new URL(request.url));

  try {
    const entries = await listWalletLedger(context.userId, { page, limit });
    return jsonResponse(
      {
        data: entries.map((entry) => ({
          id: entry.id,
          entryType: entry.entry_type,
          amountIdr: entry.amount_idr,
          referenceType: entry.reference_type,
          referenceId: entry.reference_id,
          metadata: entry.metadata,
          createdAt: entry.created_at,
        })),
        pagination: {
          page,
          limit,
          hasMore: entries.length === limit,
        },
      },
      200,
      context.requestId,
    );
  } catch (error) {
    return handleApiException(error, context.requestId);
  }
}
