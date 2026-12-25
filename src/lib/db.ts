import { Pool, type PoolClient, type PoolConfig } from "pg";
import { Signer } from "@aws-sdk/rds-signer";

type PoolCache = { writer?: Pool; reader?: Pool };
// Shared on globalThis so every route bundle and server reload uses the same small pool.
const cache = ((globalThis as { __konnectgrantDbPools?: PoolCache }).__konnectgrantDbPools ??= {});

const RETRYABLE_CODES = new Set(["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EPIPE", "ENOTFOUND", "EAI_AGAIN", "57P01", "57P02", "57P03", "08000", "08001", "08003", "08006", "53300"]);
const RETRYABLE_MESSAGE = /connection terminated|connection error|not queryable|timeout exceeded|connection timeout|Client has encountered a connection error/i;

// Aurora can close idle connections when it scales or fails over. These errors are safe to retry once.
export function isRetryableDbError(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  if (!e) return false;
  if (e.code && RETRYABLE_CODES.has(e.code)) return true;
  return RETRYABLE_MESSAGE.test(e.message ?? "");
}

function describeError(error: unknown): string {
  const e = error as { code?: string; message?: string } | null;
  return [e?.code, e?.message].filter(Boolean).join(" ") || String(error);
}

function positiveNumber(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function poolSettings(): Pick<PoolConfig, "max" | "connectionTimeoutMillis" | "idleTimeoutMillis" | "keepAlive" | "keepAliveInitialDelayMillis"> {
  return {
    max: positiveNumber(process.env.DB_POOL_MAX, 5),
    connectionTimeoutMillis: positiveNumber(process.env.DB_CONNECT_TIMEOUT_MS, 15000),
    idleTimeoutMillis: 20000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 5000,
  };
}

function sslConfig(): PoolConfig["ssl"] {
  if (process.env.DB_SSL === "false") return undefined;
  return { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED === "true" };
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Adds one retry to query and connect so a dropped idle connection does not fail the request.
function hardenPool(pool: Pool): Pool {
  const originalQuery = pool.query.bind(pool) as (...args: unknown[]) => Promise<unknown>;
  pool.query = (async (...args: unknown[]) => {
    try {
      return await originalQuery(...args);
    } catch (error) {
      if (!isRetryableDbError(error)) throw error;
      console.error("Database query failed, retrying once:", describeError(error));
      await wait(300);
      return originalQuery(...args);
    }
  }) as unknown as Pool["query"];

  const originalConnect = pool.connect.bind(pool) as (...args: unknown[]) => Promise<unknown>;
  pool.connect = (async (...args: unknown[]) => {
    try {
      return await originalConnect(...args);
    } catch (error) {
      if (!isRetryableDbError(error)) throw error;
      console.error("Database connect failed, retrying once:", describeError(error));
      await wait(300);
      return originalConnect(...args);
    }
  }) as unknown as Pool["connect"];

  pool.on("error", (error) => console.error("Idle database client error:", describeError(error)));
  return pool;
}

// IAM auth: a fresh 15-minute token is generated for every new connection.
function createIamPool(hostname: string): Pool {
  const port = positiveNumber(process.env.DB_PORT, 5432);
  const username = process.env.DB_USER ?? "postgres";
  const region = process.env.AWS_REGION ?? "us-east-1";
  const signer = new Signer({ hostname, port, username, region });
  return hardenPool(new Pool({
    host: hostname,
    port,
    user: username,
    database: process.env.DB_NAME ?? "postgres",
    password: () => signer.getAuthToken(),
    ssl: sslConfig(),
    ...poolSettings(),
    // Aurora can need a while to resume after idling, so allow more time on the first connect.
    connectionTimeoutMillis: positiveNumber(process.env.DB_CONNECT_TIMEOUT_MS, 25000),
  }));
}

// Password auth: used when DB_PASSWORD is set for DB_HOST or DB_READER_HOST.
function createPasswordPool(hostname: string, password: string, usernameOverride?: string): Pool {
  return hardenPool(new Pool({
    host: hostname,
    port: positiveNumber(process.env.DB_PORT, 5432),
    user: usernameOverride || process.env.DB_USER || "postgres",
    database: process.env.DB_NAME ?? "postgres",
    password,
    ssl: sslConfig(),
    ...poolSettings(),
  }));
}

function createUrlPool(connectionString: string): Pool {
  return hardenPool(new Pool({ connectionString, ...poolSettings() }));
}

// iam needs no password (DB_HOST only). password uses DB_PASSWORD. connection-string uses DATABASE_URL.
export function dbAuthMode(env: Record<string, string | undefined> = process.env): "iam" | "password" | "connection-string" | "unconfigured" {
  if (env.DB_HOST) return env.DB_PASSWORD ? "password" : "iam";
  if (env.DATABASE_URL) return "connection-string";
  return "unconfigured";
}

export function getPool(): Pool {
  if (cache.writer) return cache.writer;
  const host = process.env.DB_HOST?.trim();
  if (host) {
    cache.writer = process.env.DB_PASSWORD
      ? createPasswordPool(host, process.env.DB_PASSWORD, process.env.DB_USER)
      : createIamPool(host);
    return cache.writer;
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL or DB_HOST is not configured");
  cache.writer = createUrlPool(connectionString);
  return cache.writer;
}

export function getReaderPool(): Pool {
  if (cache.reader) return cache.reader;
  const host = process.env.DB_READER_HOST?.trim();
  if (host) {
    const password = process.env.DB_READER_PASSWORD || process.env.DB_PASSWORD;
    cache.reader = password
      ? createPasswordPool(host, password, process.env.DB_USER)
      : createIamPool(host);
    return cache.reader;
  }
  const connectionString = process.env.DATABASE_READER_URL;
  if (!connectionString) throw new Error("DATABASE_READER_URL or DB_READER_HOST is not configured");
  cache.reader = createUrlPool(connectionString);
  return cache.reader;
}

export async function withTenantContext<T>(userId: string, tenantId: string, run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  let transactionOpen = false;
  try {
    await client.query("begin");
    transactionOpen = true;
    await client.query("select set_config('app.user_id', $1, true), set_config('app.tenant_id', $2, true)", [userId, tenantId]);
    const member = await client.query(
      "select 1 from tenant_memberships where user_id = $1 and tenant_id = $2 and status = 'active' limit 1",
      [userId, tenantId],
    );
    if (!member.rowCount) throw new Error("ACTIVE_MEMBERSHIP_REQUIRED");
    const result = await run(client);
    await client.query("commit");
    transactionOpen = false;
    return result;
  } catch (error) {
    if (transactionOpen) await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
