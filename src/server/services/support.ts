import { getDb } from "@/server/db";
import { newId, nowIso } from "@/server/crypto";

export interface SupportRoom {
  id: string;
  user_id: string;
  status: "open" | "closed";
  created_at: string;
  updated_at: string;
}

export interface SupportMessage {
  id: string;
  room_id: string;
  sender: "user" | "admin";
  sender_id: string;
  body: string;
  created_at: string;
}

export async function getOrCreateSupportRoom(userId: string): Promise<SupportRoom> {
  const db = await getDb();
  const existing = await db.get<SupportRoom>(
    "SELECT * FROM support_rooms WHERE user_id = ?",
    [userId],
  );
  if (existing) return existing;
  const timestamp = nowIso();
  const room: SupportRoom = {
    id: newId(),
    user_id: userId,
    status: "open",
    created_at: timestamp,
    updated_at: timestamp,
  };
  await db.run(
    "INSERT INTO support_rooms (id, user_id, status, created_at, updated_at) VALUES (?, ?, 'open', ?, ?)",
    [room.id, userId, timestamp, timestamp],
  );
  return room;
}

export async function listSupportMessages(roomId: string): Promise<SupportMessage[]> {
  const db = await getDb();
  return db.all<SupportMessage>(
    "SELECT * FROM support_messages WHERE room_id = ? ORDER BY created_at ASC LIMIT 200",
    [roomId],
  );
}

export async function sendSupportMessage(input: {
  userId: string;
  body: string;
  sender?: "user" | "admin";
  senderId?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const body = input.body.trim();
  if (body.length < 2) return { ok: false, error: "Pesan terlalu pendek." };
  if (body.length > 2000) return { ok: false, error: "Pesan maksimal 2000 karakter." };
  const room = await getOrCreateSupportRoom(input.userId);
  const timestamp = nowIso();
  const sender = input.sender ?? "user";
  const db = await getDb();
  await db.run(
    "INSERT INTO support_messages (id, room_id, sender, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    [
      newId(),
      room.id,
      sender,
      input.senderId ?? input.userId,
      body,
      timestamp,
    ],
  );
  await db.run(
    "UPDATE support_rooms SET status = 'open', updated_at = ? WHERE id = ?",
    [timestamp, room.id],
  );
  return { ok: true };
}

export async function listSupportRooms(): Promise<
  Array<
    SupportRoom & {
      user_email: string;
      display_name: string | null;
      last_message: string | null;
      message_count: number;
    }
  >
> {
  const db = await getDb();
  return db.all<
    SupportRoom & {
      user_email: string;
      display_name: string | null;
      last_message: string | null;
      message_count: number;
    }
  >(
    `SELECT r.*, u.email as user_email, p.display_name,
            (SELECT body FROM support_messages m WHERE m.room_id = r.id ORDER BY m.created_at DESC LIMIT 1) as last_message,
            (SELECT COUNT(*) FROM support_messages m WHERE m.room_id = r.id) as message_count
     FROM support_rooms r
     JOIN users u ON u.id = r.user_id
     LEFT JOIN profiles p ON p.id = u.id
     ORDER BY r.updated_at DESC`,
  );
}

export async function getSupportRoomForAdmin(
  roomId: string,
): Promise<(SupportRoom & { user_email: string }) | null> {
  const db = await getDb();
  const row = await db.get<SupportRoom & { user_email: string }>(
    `SELECT r.*, u.email as user_email FROM support_rooms r
     JOIN users u ON u.id = r.user_id WHERE r.id = ?`,
    [roomId],
  );
  return row ?? null;
}
