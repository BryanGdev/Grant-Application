import { connection, NextResponse } from "next/server";
import { GetCallerIdentityCommand, STSClient } from "@aws-sdk/client-sts";
import { ensureSchema } from "@/lib/accounts";
import { dbAuthMode, getPool } from "@/lib/db";

// Open /api/health/db in a browser to see why the database connection fails; no secrets are returned.
export async function GET() {
  await connection();
  const started = Date.now();
  const identity = await new STSClient({ region: process.env.AWS_REGION ?? "us-east-1" }).send(new GetCallerIdentityCommand({}))
    .then((r) => r.Arn).catch((e: Error) => `unavailable: ${e.message}`);
  const info = {
    awsIdentity: identity,
    host: process.env.DB_HOST ?? (process.env.DATABASE_URL ? "(set: DATABASE_URL)" : "(not set)"),
    user: process.env.DB_USER ?? "postgres",
    region: process.env.AWS_REGION ?? "(not set)",
    authMode: dbAuthMode(),
    passwordSet: Boolean(process.env.DB_PASSWORD),
  };
  try {
    await ensureSchema();
    const result = await getPool().query(
      "select current_user as db_user, current_database() as database, (select count(*) from acct_users) as accounts, (select count(*) from acct_users where role = 'superadmin') as superadmins",
    );
    return NextResponse.json({ ok: true, ...info, ...result.rows[0], ms: Date.now() - started });
  } catch (error) {
    const e = error as Error & { code?: string };
    return NextResponse.json({ ok: false, ...info, errorCode: e.code, error: e.message, ms: Date.now() - started }, { status: 500 });
  }
}
