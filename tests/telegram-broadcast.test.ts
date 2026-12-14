import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { getDb } from "@/server/db";
import { newId, nowIso } from "@/server/crypto";
import {
  createBroadcast,
  listBroadcasts,
  processBroadcastMessages,
  reconcileBroadcastStatuses,
} from "@/server/services/telegram";
import { describeDb } from "./db-gate";
import { bootstrapDb, createUser } from "./helpers";

vi.mock("@/server/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/config")>();
  return {
    ...actual,
    config: {
      ...actual.config,
      telegram: {
        ...actual.config.telegram,
        botToken: "test-bot-token",
      },
    },
  };
});

const originalFetch = global.fetch;
afterAll(() => {
  global.fetch = originalFetch;
  vi.unstubAllGlobals();
});
beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    ),
  );
});

beforeAll(async () => {
  if (!process.env.TEST_DATABASE_URL) return;
  await bootstrapDb();
});

async function linkTelegramUser(userId: string): Promise<void> {
  const db = await getDb();
  const timestamp = nowIso();
  await db.run(
    `INSERT INTO telegram_users
      (id, telegram_user_id, user_id, username, linked_at, is_blocked, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?)`,
    [newId(), `tg-${newId()}`, userId, "test-user", timestamp, timestamp],
  );
}

async function findBroadcast(id: string) {
  return (await listBroadcasts(500)).find((broadcast) => broadcast.id === id);
}

describeDb("Telegram broadcast status", () => {
  it("leaves the queue once every recipient has been processed", async () => {
    const admin = await createUser({ role: "super_admin" });
    const recipient = await createUser();
    await linkTelegramUser(recipient.userId);

    const created = await createBroadcast(admin.userId, "Broadcast status test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const db = await getDb();
    const before = (await listBroadcasts(50)).find(
      (broadcast) => broadcast.id === created.broadcastId,
    );
    expect(before?.status).toBe("queued");
    expect(before?.queued).toBeGreaterThan(0);

    await db.run(
      "UPDATE telegram_messages SET status = 'sent', updated_at = ? WHERE metadata->>'broadcast_id' = ?",
      [nowIso(), created.broadcastId],
    );
    await reconcileBroadcastStatuses();

    const after = (await listBroadcasts(50)).find(
      (broadcast) => broadcast.id === created.broadcastId,
    );
    expect(after?.status).toBe("completed");
    expect(after?.sent).toBe(before?.total);
    expect(after?.queued).toBe(0);
    expect(after?.failed).toBe(0);
  });

  it("marks a broadcast failed when every delivery attempt fails", async () => {
    const admin = await createUser({ role: "super_admin" });
    const recipient = await createUser();
    await linkTelegramUser(recipient.userId);

    const created = await createBroadcast(admin.userId, "Broadcast failure test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const db = await getDb();
    await db.run(
      "UPDATE telegram_messages SET status = 'failed', updated_at = ? WHERE metadata->>'broadcast_id' = ?",
      [nowIso(), created.broadcastId],
    );
    await reconcileBroadcastStatuses();

    const after = (await listBroadcasts(50)).find(
      (broadcast) => broadcast.id === created.broadcastId,
    );
    expect(after?.status).toBe("failed");
    expect(after?.sent).toBe(0);
    expect(after?.failed).toBeGreaterThan(0);
  });

  it("repairs legacy broadcasts that have no recipient rows", async () => {
    const admin = await createUser({ role: "super_admin" });
    const db = await getDb();
    const broadcastId = newId();
    const timestamp = nowIso();
    await db.run(
      "INSERT INTO telegram_broadcasts (id, created_by, message, audience, status, scheduled_at, created_at, updated_at) VALUES (?, ?, ?, 'linked', 'queued', ?, ?, ?)",
      [
        broadcastId,
        admin.userId,
        "Legacy broadcast without recipients",
        timestamp,
        timestamp,
        timestamp,
      ],
    );

    await reconcileBroadcastStatuses();

    const row = await db.get<{ status: string }>(
      "SELECT status FROM telegram_broadcasts WHERE id = ?",
      [broadcastId],
    );
    expect(row?.status).toBe("failed");
  });

  it("sends a broadcast progressively and marks it completed", async () => {
    const admin = await createUser({ role: "super_admin" });
    const recipient = await createUser();
    await linkTelegramUser(recipient.userId);
    const secondRecipient = await createUser();
    await linkTelegramUser(secondRecipient.userId);

    const created = await createBroadcast(
      admin.userId,
      "Broadcast processing test",
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const first = await processBroadcastMessages(created.broadcastId, 1);
    expect(first.sent).toBe(1);
    expect(first.queued).toBeGreaterThan(0);

    const afterFirst = await findBroadcast(created.broadcastId);
    expect(afterFirst?.status).toBe("sending");
    expect(afterFirst?.queued).toBeGreaterThan(0);

    const rest = await processBroadcastMessages(created.broadcastId, 1000);
    expect(rest.queued).toBe(0);

    const after = await findBroadcast(created.broadcastId);
    expect(after?.status).toBe("completed");
    expect(after?.sent).toBe(after?.total);
    expect(after?.failed).toBe(0);
  });

  it("marks a broadcast failed when every delivery fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ ok: false, description: "blocked" }), {
          status: 403,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    const admin = await createUser({ role: "super_admin" });
    const recipient = await createUser();
    await linkTelegramUser(recipient.userId);

    const created = await createBroadcast(
      admin.userId,
      "Broadcast processing failure test",
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const result = await processBroadcastMessages(created.broadcastId, 1000);
    expect(result.failed).toBeGreaterThan(0);
    expect(result.queued).toBe(0);

    const after = await findBroadcast(created.broadcastId);
    expect(after?.status).toBe("failed");
  });
});
