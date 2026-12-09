import fs from "node:fs";
import path from "node:path";
import type { Db } from "@/server/db";

export async function applyMigrations(
  db: Db,
  directory?: string,
): Promise<string[]> {
  const migrationsDir =
    directory ?? path.resolve(process.cwd(), "supabase", "migrations");
  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  const applied: string[] = [];

  for (const file of files) {
    if (file.includes("rls")) {
      const state = await db.get<{ present: boolean }>(
        "select to_regprocedure('auth.uid()') is not null as present",
      );
      if (!state?.present) continue;
    }
    await db.exec(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
    applied.push(file);
  }

  return applied;
}
