import path from "node:path";

for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(path.join(process.cwd(), file));
  } catch {
    // File may not exist; environment may be provided by the shell instead.
  }
}

async function main() {
  const { closeDb, getDb } = await import("../src/server/db");
  const { seedDatabase } = await import("../src/server/db/seed");

  try {
    const db = await getDb();
    await seedDatabase(db, {
      includeDemoPlans: true,
      adminEmail: process.env.SUPER_ADMIN_EMAIL || undefined,
      adminPassword: process.env.SUPER_ADMIN_PASSWORD || undefined,
    });

    const plans = await db.get<{ count: number }>(
      "SELECT COUNT(*) as count FROM license_plans",
    );
    const admin = process.env.SUPER_ADMIN_EMAIL ?? "(tidak diatur)";
    console.log(
      `Seed selesai. ${plans?.count ?? 0} paket lisensi tersedia. Super admin: ${admin}`,
    );
  } finally {
    await closeDb();
  }
}

main().catch((error) => {
  console.error("Seed gagal:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
