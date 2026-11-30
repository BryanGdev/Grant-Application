import { Pool, type PoolClient } from "pg";

let pool: Pool | undefined;
let readerPool: Pool | undefined;

function createPool(connectionString: string): Pool {
  return new Pool({
    connectionString,
    max: Number(process.env.DB_POOL_MAX ?? 10),
    connectionTimeoutMillis: 8000,
    idleTimeoutMillis: 30000,
  });
}

export function getPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not configured");
  pool ??= createPool(connectionString);
  return pool;
}

export function getReaderPool(): Pool {
  const connectionString = process.env.DATABASE_READER_URL;
  if (!connectionString) throw new Error("DATABASE_READER_URL is not configured");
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