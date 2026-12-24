import { Pool, type PoolClient } from "pg";
import { Signer } from "@aws-sdk/rds-signer";

let pool: Pool | undefined;
let readerPool: Pool | undefined;

const poolSettings = () => ({
  max: Number(process.env.DB_POOL_MAX ?? 10),
  connectionTimeoutMillis: 8000,
  idleTimeoutMillis: 30000,
});

// IAM auth: a fresh 15-minute token is generated for every new connection.
function createIamPool(hostname: string): Pool {
  const port = Number(process.env.DB_PORT ?? 5432);
  const username = process.env.DB_USER ?? "postgres";
  const region = process.env.AWS_REGION ?? "us-east-1";
  const signer = new Signer({ hostname, port, username, region });
  const pool = new Pool({
    host: hostname,
    port,
    user: username,
    database: process.env.DB_NAME ?? "postgres",
    password: () => signer.getAuthToken(),
    ssl: { rejectUnauthorized: false },
    ...poolSettings(),
    connectionTimeoutMillis: 25000,
  });
  pool.on("error", (error) => console.error("Idle database client error:", error.message));
  // Aurora can need a while to resume after idling, so the first attempt may time out; retry once.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const connect = pool.connect.bind(pool) as any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (pool as any).connect = async (...args: unknown[]) => {
    try {
      return await connect(...args);
    } catch (error) {
      console.error("Database connect failed, retrying once:", (error as Error).message);
      return connect(...args);
    }
  };
  return pool;
}

function createPool(connectionString: string): Pool {
  return new Pool({ connectionString, ...poolSettings() });
}

export function getPool(): Pool {
  if (process.env.DB_HOST) {
    pool ??= createIamPool(process.env.DB_HOST);
    return pool;
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL or DB_HOST is not configured");
  pool ??= createPool(connectionString);
  return pool;
}

export function getReaderPool(): Pool {
  if (process.env.DB_READER_HOST) {
    readerPool ??= createIamPool(process.env.DB_READER_HOST);
    return readerPool;
  }
  const connectionString = process.env.DATABASE_READER_URL;
  if (!connectionString) throw new Error("DATABASE_READER_URL or DB_READER_HOST is not configured");
  readerPool ??= createPool(connectionString);
  return readerPool;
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