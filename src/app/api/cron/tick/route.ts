import { NextResponse } from "next/server";
import { serverSecret } from "@/server/config";
import { timingSafeEqualString } from "@/server/crypto";
import { runMaintenance } from "@/server/services/maintenance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function readSecret(request: Request): string {
  const authorization = request.headers.get("authorization") ?? "";
  if (authorization.toLowerCase().startsWith("bearer ")) {
    return authorization.slice(7).trim();
  }
  return request.headers.get("x-cron-secret")?.trim() ?? "";
}

async function handle(request: Request): Promise<NextResponse> {
  const expected = serverSecret("CRON_SECRET");
  if (!timingSafeEqualString(readSecret(request), expected)) {
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: "Cron secret tidak valid." } },
      { status: 401 },
    );
  }
  const result = await runMaintenance();
  return NextResponse.json({ ok: true, ...result });
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
