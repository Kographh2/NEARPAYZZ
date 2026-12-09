import { handleBinderPayCallback } from "@/server/api/binderpay-callback";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleBinderPayCallback(request);
}
