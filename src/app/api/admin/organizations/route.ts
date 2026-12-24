import { NextResponse } from "next/server";
import { z } from "zod";
import { authorize, logEvent, query } from "@/lib/accounts";

export async function GET(request: Request) {
  const auth = await authorize(request, { roles: ["admin", "superadmin"] });
  if (auth.response) return auth.response;
  const user = auth.user;
  const base = `select o.id, o.name, o.status, o.permissions, o.created_at,
    (select count(*)::int from acct_users u where u.organization_id = o.id) as member_count
    from acct_organizations o`;
  const organizations = user.role === "superadmin"
    ? await query(`${base} order by o.name`)
    : await query(`${base} where o.id = $1`, [user.organizationId]);
  return NextResponse.json({ organizations });
}

export async function POST(request: Request) {
  const auth = await authorize(request, { roles: ["superadmin"] });
  if (auth.response) return auth.response;
  const parsed = z.object({ name: z.string().trim().min(2).max(160) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter an organization name." }, { status: 400 });
  const [org] = await query<{ id: string }>("insert into acct_organizations (name) values ($1) returning id", [parsed.data.name]);
  await logEvent("organization_created", { organizationId: org.id }, { name: parsed.data.name }, auth.user.impersonatedBy?.id ?? auth.user.id);
  return NextResponse.json({ ok: true, id: org.id }, { status: 201 });
}
