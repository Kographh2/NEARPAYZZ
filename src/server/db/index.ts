import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";
import { config } from "@/server/config";
import { isSupabasePooler, isTlsVerificationError } from "./tls";

export type DbDialect = "postgres";
export type DbParam = string | number | bigint | null | Uint8Array;

export interface Db {
  readonly dialect: DbDialect;
  all<T = Record<string, unknown>>(sql: string, params?: DbParam[]): Promise<T[]>;
  get<T = Record<string, unknown>>(
    sql: string,
    params?: DbParam[],
  ): Promise<T | undefined>;
  run(sql: string, params?: DbParam[]): Promise<number>;
  exec(sql: string): Promise<void>;
}

export interface DbClient extends Db {
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const txStorage = new AsyncLocalStorage<Db>();
let rootPromise: Promise<DbClient> | null = null;

function toPgPlaceholders(sql: string): string {
  let output = "";
  let index = 0;
  let inSingleQuote = false;
  let inDoubleQuote = false;

  for (let i = 0; i < sql.length; i += 1) {
    const char = sql[i];
    if (inSingleQuote) {
      output += char;
      if (char === "'") {
        if (sql[i + 1] === "'") {
          output += sql[i + 1];
          i += 1;
        } else {
          inSingleQuote = false;
        }
      }
      continue;
    }
    if (inDoubleQuote) {
      output += char;
      if (char === '"') {
        if (sql[i + 1] === '"') {
          output += sql[i + 1];
          i += 1;
        } else {
          inDoubleQuote = false;
        }
      }
      continue;
    }
    if (char === "'") {
      inSingleQuote = true;
      output += char;
      continue;
    }
    if (char === '"') {
      inDoubleQuote = true;
      output += char;
      continue;
    }
    if (char === "?") {
      index += 1;
      output += `$${index}`;
      continue;
    }
    output += char;
  }

  return output;
}

class PgTransaction implements DbClient {
  readonly dialect = "postgres" as const;

  constructor(private readonly client: pg.PoolClient) {}

  async all<T>(sql: string, params: DbParam[] = []): Promise<T[]> {
    const result = await this.client.query(toPgPlaceholders(sql), params);
    return result.rows as T[];
  }

  async get<T>(sql: string, params: DbParam[] = []): Promise<T | undefined> {
    const result = await this.client.query(toPgPlaceholders(sql), params);
    return result.rows[0] as T | undefined;
  }

  async run(sql: string, params: DbParam[] = []): Promise<number> {
    const result = await this.client.query(toPgPlaceholders(sql), params);
    return result.rowCount ?? 0;
  }

  async exec(sql: string): Promise<void> {
    await this.client.query(sql);
  }

  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
    return fn(this);
  }

  async close(): Promise<void> {}
}

class PgClient implements DbClient {
  readonly dialect = "postgres" as const;

  constructor(private readonly pool: pg.Pool) {}

  async all<T>(sql: string, params: DbParam[] = []): Promise<T[]> {
    const result = await this.pool.query(toPgPlaceholders(sql), params);
    return result.rows as T[];
  }

  async get<T>(sql: string, params: DbParam[] = []): Promise<T | undefined> {
    const result = await this.pool.query(toPgPlaceholders(sql), params);
    return result.rows[0] as T | undefined;
  }

  async run(sql: string, params: DbParam[] = []): Promise<number> {
    const result = await this.pool.query(toPgPlaceholders(sql), params);
    return result.rowCount ?? 0;
  }

  async exec(sql: string): Promise<void> {
    await this.pool.query(sql);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const tx = new PgTransaction(client);
      const result = await txStorage.run(tx, () => fn(tx));
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // ignore rollback failures
      }
      throw error;
    } finally {
      client.release();
    }
  }
}

function configurePgTypeParsers(): void {
  pg.types.setTypeParser(20, (value) => Number(value));
  pg.types.setTypeParser(114, (value) => String(value));
  pg.types.setTypeParser(3802, (value) => String(value));
  pg.types.setTypeParser(1082, (value) => String(value));
  pg.types.setTypeParser(1184, (value) => new Date(value).toISOString());
}

function pgSslConfig(connectionString: string): pg.PoolConfig["ssl"] {
  const url = new URL(connectionString);
  const host = url.hostname.toLowerCase();
  const sslMode = url.searchParams.get("sslmode");
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
    return undefined;
  }
  if (sslMode === "disable") return undefined;
  if (sslMode === "no-verify" || config.pgSslNoVerify) {
    return { rejectUnauthorized: false };
  }
  return { rejectUnauthorized: true };
}

function createPostgresPool(
  connectionString: string,
  ssl: pg.PoolConfig["ssl"],
): pg.Pool {
  const pool = new pg.Pool({
    connectionString,
    ssl,
    max: config.pgPoolMax,
    application_name: "nearpay",
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 10_000,
  });
  pool.on("error", (error) => {
    console.error(
      "[db] koneksi idle ke Postgres error:",
      error instanceof Error ? error.message : error,
    );
  });
  return pool;
}

async function assertPoolReachable(pool: pg.Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("SELECT 1");
  } finally {
    client.release();
  }
}

async function createRootClient(): Promise<DbClient> {
  if (!config.databaseUrl) {
    throw new Error(
      "DATABASE_URL wajib diisi dengan connection string Supabase Postgres. Aplikasi tidak lagi memakai database lokal.",
    );
  }

  const connectionString = config.databaseUrl;
  configurePgTypeParsers();

  const primaryPool = createPostgresPool(
    connectionString,
    pgSslConfig(connectionString),
  );

  try {
    await assertPoolReachable(primaryPool);
    return new PgClient(primaryPool);
  } catch (error) {
    await primaryPool.end().catch(() => {});

    // Supabase pooler bisa memakai chain sertifikat yang ditolak Node di
    // beberapa runtime. Jangan biarkan satu cert chain rusak menghentikan semua
    // request; fallback hanya untuk host Supabase dan hanya pada error TLS
    // verifikasi, dengan log eksplisit.
    if (isSupabasePooler(config.databaseUrl) && isTlsVerificationError(error)) {
      console.warn(
        "[db] TLS verification failed for Supabase pooler; retrying with rejectUnauthorized=false. Set PGSSL_NO_VERIFY=true to make this explicit.",
      );
      const fallbackPool = createPostgresPool(connectionString, {
        rejectUnauthorized: false,
      });
      try {
        await assertPoolReachable(fallbackPool);
        return new PgClient(fallbackPool);
      } catch (fallbackError) {
        await fallbackPool.end().catch(() => {});
        throw fallbackError instanceof Error
          ? fallbackError
          : new Error(String(fallbackError));
      }
    }

    throw error;
  }
}

export function getDb(): Promise<DbClient> {
  const current = txStorage.getStore();
  if (current) return Promise.resolve(current as DbClient);
  if (!rootPromise) {
    rootPromise = createRootClient().catch((error) => {
      rootPromise = null;
      throw error;
    });
  }
  return rootPromise;
}

export async function transaction<T>(
  fn: (db: Db) => Promise<T>,
): Promise<T> {
  const current = txStorage.getStore();
  if (current) return fn(current);
  const db = await getDb();
  return db.transaction(fn);
}

export async function closeDb(): Promise<void> {
  const pending = rootPromise;
  rootPromise = null;
  if (!pending) return;
  try {
    const client = await pending;
    await client.close();
  } catch {
    // ignore close failures during shutdown
  }
}

export async function rowCount(
  db: Db,
  sql: string,
  ...params: DbParam[]
): Promise<number> {
  const row = await db.get<{ count: number }>(sql, params);
  return Number(row?.count ?? 0);
}
