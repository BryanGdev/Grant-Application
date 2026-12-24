import { NextResponse } from "next/server";
import { z } from "zod";
import { authorize, query } from "@/lib/accounts";

const MAX_BYTES = 200_000;

export async function GET(request: Request) {
  const auth = await authorize(request);
  if (auth.response) return auth.response;
  if (!auth.user.organizationId) return NextResponse.json({ profile: null });
  const [row] = await query<{ profile: Record<string, unknown> }>("select profile from acct_organizations where id = $1", [auth.user.organizationId]);
  return NextResponse.json({ profile: row?.profile ?? {} });
}

export async function PUT(request: Request) {
  const auth = await authorize(request, { permission: "profile_edit" });
  if (auth.response) return auth.response;
  if (!auth.user.organizationId) return NextResponse.json({ error: "This account has no organization." }, { status: 400 });
  const parsed = z.object({ profile: z.record(z.string(), z.unknown()) }).safeParse(await request.json().catch(() => null));
  const json = parsed.success ? JSON.stringify(parsed.data.profile) : "";
  if (!parsed.success || json.length > MAX_BYTES) return NextResponse.json({ error: "Invalid profile." }, { status: 400 });
  await query("update acct_organizations set profile = $1 where id = $2", [json, auth.user.organizationId]);
  return NextResponse.json({ ok: true });
}
