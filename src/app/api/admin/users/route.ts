import { NextResponse } from "next/server";
import { z } from "zod";
import { authorize, hashPassword, logEvent, query, validatePassword } from "@/lib/accounts";
import { listUsers } from "@/lib/admin-helpers";

export async function GET(request: Request) {
  const auth = await authorize(request, { roles: ["admin", "superadmin"] });
  if (auth.response) return auth.response;
  return NextResponse.json({ users: await listUsers(auth.user) });
}

const CreateBody = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().max(200),
  role: z.enum(["user", "admin"]).default("user"),
  organizationId: z.string().uuid().optional(),
});

export async function POST(request: Request) {
  const auth = await authorize(request, { roles: ["admin", "superadmin"] });
  if (auth.response) return auth.response;
  const actor = auth.user;
  const parsed = CreateBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a name, a valid email, and a password." }, { status: 400 });
  const body = parsed.data;
  const passwordProblem = validatePassword(body.password);
  if (passwordProblem) return NextResponse.json({ error: passwordProblem }, { status: 400 });

  // ADMINs can only add plain members to their own organization.
  const role = actor.role === "admin" ? "user" : body.role;
  const organizationId = actor.role === "admin" ? actor.organizationId : body.organizationId;
  if (!organizationId) return NextResponse.json({ error: "Choose an organization." }, { status: 400 });
  const [org] = await query("select 1 from acct_organizations where id = $1", [organizationId]);
  if (!org) return NextResponse.json({ error: "Organization not found." }, { status: 404 });
  const [existing] = await query("select 1 from acct_users where lower(email) = $1", [body.email]);
  if (existing) return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });

  const [created] = await query<{ id: string }>(
    "insert into acct_users (email, name, password_hash, role, organization_id) values ($1, $2, $3, $4, $5) returning id",
    [body.email, body.name, hashPassword(body.password), role, organizationId]);
  await logEvent("user_created", { id: created.id, organizationId }, { role }, actor.impersonatedBy?.id ?? actor.id);
  return NextResponse.json({ ok: true, id: created.id }, { status: 201 });
}
