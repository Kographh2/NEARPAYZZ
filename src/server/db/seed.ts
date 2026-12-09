import type { Db } from "@/server/db";
import { hashPassword, newId, nowIso } from "@/server/crypto";

interface SeedOptions {
  adminEmail?: string;
  adminPassword?: string;
  includeDemoPlans?: boolean;
}

const DEMO_PLANS = [
  {
    name: "Starter",
    description: "Untuk mencoba API QRIS dan dashboard transaksi.",
    price: 49_000,
    durationType: "days" as const,
    durationDays: 30,
    features: { api: true, webhooks: true, transactions: true, support: false },
    sortOrder: 1,
  },
  {
    name: "Pro",
    description: "Untuk bisnis yang membutuhkan webhook dan dukungan prioritas.",
    price: 129_000,
    durationType: "days" as const,
    durationDays: 90,
    features: { api: true, webhooks: true, transactions: true, support: true },
    sortOrder: 2,
  },
  {
    name: "Lifetime",
    description: "Sekali bayar, akses API dan dashboard tanpa batas waktu.",
    price: 499_000,
    durationType: "lifetime" as const,
    durationDays: null,
    features: { api: true, webhooks: true, transactions: true, support: true },
    sortOrder: 3,
  },
];

export async function ensureAdminAccount(
  db: Db,
  email: string,
  password: string,
): Promise<{ created: boolean; userId: string | null }> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) return { created: false, userId: null };

  const existing = await db.get<{ id: string }>(
    "SELECT id FROM users WHERE email = ?",
    [normalizedEmail],
  );
  if (existing) {
    const profile = await db.get<{ role: string }>(
      "SELECT role FROM profiles WHERE id = ?",
      [existing.id],
    );
    if (profile && profile.role !== "super_admin") {
      await db.run(
        "UPDATE profiles SET role = 'super_admin', updated_at = ? WHERE id = ?",
        [nowIso(), existing.id],
      );
    }
    return { created: false, userId: existing.id };
  }

  const userId = newId();
  const timestamp = nowIso();
  await db.run(
    "INSERT INTO users (id, email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    [userId, normalizedEmail, hashPassword(password), timestamp, timestamp],
  );
  await db.run(
    "INSERT INTO profiles (id, display_name, phone, role, created_at, updated_at) VALUES (?, ?, NULL, 'super_admin', ?, ?)",
    [userId, "Super Admin", timestamp, timestamp],
  );
  await db.run(
    "INSERT INTO wallets (user_id, currency, cached_balance_idr, created_at, updated_at) VALUES (?, 'IDR', 0, ?, ?)",
    [userId, timestamp, timestamp],
  );
  return { created: true, userId };
}

export async function seedDatabase(
  db: Db,
  options: SeedOptions = {},
): Promise<void> {
  const includeDemoPlans = options.includeDemoPlans ?? true;
  if (includeDemoPlans) {
    const planCount = await db.get<{ count: number }>(
      "SELECT COUNT(*) as count FROM license_plans",
    );
    if (Number(planCount?.count ?? 0) === 0) {
      const timestamp = nowIso();
      for (const plan of DEMO_PLANS) {
        await db.run(
          `INSERT INTO license_plans
           (id, name, description, price_idr, duration_type, duration_days, feature_flags, is_active, sort_order, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
          [
            newId(),
            plan.name,
            plan.description,
            plan.price,
            plan.durationType,
            plan.durationDays,
            JSON.stringify(plan.features),
            plan.sortOrder,
            timestamp,
            timestamp,
          ],
        );
      }
    }
  }

  if (options.adminEmail && options.adminPassword) {
    await ensureAdminAccount(db, options.adminEmail, options.adminPassword);
  }

  await db.run(
    "INSERT INTO app_meta (key, value) VALUES ('seeded_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [nowIso()],
  );
}
