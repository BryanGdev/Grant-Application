import { NextResponse } from "next/server";
import { GetCallerIdentityCommand, STSClient } from "@aws-sdk/client-sts";
import { getPool } from "@/lib/db";

// Open /api/health/db in a browser to see why the database connection fails; no secrets are returned.
export async function GET() {
  const started = Date.now();
  const identity = await new STSClient({ region: process.env.AWS_REGION ?? "us-east-1" }).send(new GetCallerIdentityCommand({}))
    .then((r) => r.Arn).catch((e: Error) => `unavailable: ${e.message}`);
  const info = {
    awsIdentity: identity,
    host: process.env.DB_HOST ?? "(not set; using DATABASE_URL)",
    user: process.env.DB_USER ?? "postgres",
    region: process.env.AWS_REGION ?? "(not set)",
  };
  try {
    const result = await getPool().query("select current_user as db_user, (select count(*) from conversations) as conversations");
    return NextResponse.json({ ok: true, ...info, ...result.rows[0], ms: Date.now() - started });
  } catch (error) {
    const e = error as Error & { code?: string };
    return NextResponse.json({ ok: false, ...info, errorCode: e.code, error: e.message, ms: Date.now() - started }, { status: 500 });
  }
}
