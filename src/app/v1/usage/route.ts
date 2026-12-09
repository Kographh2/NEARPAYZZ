import { authenticateApiRequest, handleApiException, jsonResponse } from "@/server/http";
import { getApiUsage, listApiKeys } from "@/server/services/projects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await authenticateApiRequest(request);
  if (!auth.ok) return auth.response;
  const { context } = auth;

  try {
    const keys = (await listApiKeys(context.project.id)).filter(
      (key) => !key.revoked_at,
    );
    const perKey = [];
    for (const key of keys) {
      const usage = await getApiUsage(key.id);
      perKey.push({
        id: key.id,
        name: key.name,
        prefix: key.prefix,
        environment: key.environment,
        lastUsedAt: key.last_used_at,
        today: usage.today,
        last30Days: usage.last30Days,
      });
    }
    const totals = perKey.reduce(
      (acc, item) => ({
        today: acc.today + item.today,
        last30Days: acc.last30Days + item.last30Days,
      }),
      { today: 0, last30Days: 0 },
    );
    return jsonResponse(
      {
        data: {
          projectId: context.project.id,
          apiKeys: perKey,
          totals,
        },
      },
      200,
      context.requestId,
    );
  } catch (error) {
    return handleApiException(error, context.requestId);
  }
}
