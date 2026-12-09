import { getDb } from "@/server/db";
import { newId, nowIso } from "@/server/crypto";

export async function recordAudit(input: {
  actorId: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
  ip?: string | null;
}): Promise<void> {
  const db = await getDb();
  await db.run(
    `INSERT INTO admin_audit_logs (id, actor_id, action, target_type, target_id, metadata, ip, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId(),
      input.actorId,
      input.action,
      input.targetType ?? null,
      input.targetId ?? null,
      JSON.stringify(input.metadata ?? {}),
      input.ip ?? null,
      nowIso(),
    ],
  );
}
