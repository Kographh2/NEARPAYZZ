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
  const { applyMigrations } = await import("../src/server/db/migrate");

  try {
    const db = await getDb();
    const applied = await applyMigrations(db);
    if (applied.length === 0) {
      console.log("Tidak ada migration yang diterapkan.");
      return;
    }
    for (const file of applied) {
      console.log(`Diterapkan: ${file}`);
    }
  } finally {
    await closeDb();
  }
}

main().catch((error) => {
  console.error(
    "Migrasi gagal:",
    error instanceof Error ? error.message : error,
  );
  process.exitCode = 1;
});
