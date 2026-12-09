import { authenticateApiRequest, handleApiException, jsonResponse } from "@/server/http";
import { listApiKeys } from "@/server/services/projects";
import { webhookEndpointPublicInfo } from "@/server/services/webhooks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await authenticateApiRequest(request);
  if (!auth.ok) return auth.response;
  const { context } = auth;

  try {
    const { project } = context;
    const activeKeys = (await listApiKeys(project.id)).filter(
      (key) => !key.revoked_at,
    );
    return jsonResponse(
      {
        data: {
          id: project.id,
          name: project.name,
          slug: project.slug,
          status: project.status,
          environment: project.environment,
          createdAt: project.created_at,
          activeApiKeys: activeKeys.length,
          webhook: await webhookEndpointPublicInfo(project.id),
        },
      },
      200,
      context.requestId,
    );
  } catch (error) {
    return handleApiException(error, context.requestId);
  }
}
