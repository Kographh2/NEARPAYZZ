import { authenticateApiRequest, handleApiException, jsonResponse } from "@/server/http";
import { getWalletBalance } from "@/server/services/wallet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await authenticateApiRequest(request);
  if (!auth.ok) return auth.response;
  const { context } = auth;

  try {
    const balanceIdr = getWalletBalance(context.userId);
    return jsonResponse(
      { data: { currency: "IDR", balanceIdr } },
      200,
      context.requestId,
    );
  } catch (error) {
    return handleApiException(error, context.requestId);
  }
}
