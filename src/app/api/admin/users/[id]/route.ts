import { NextResponse } from "next/server";
import { z } from "zod";
import { authorize, hashPassword, logEvent, query, validatePassword } from "@/lib/accounts";
import { PermissionsSchema } from "@/lib/admin-helpers";

const Body = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  status: z.enum(["active", "disabled"]).optional(),
  permissions: PermissionsSchema.optional(),
  password: z.string().max(200).optional(),
  role: z.enum(["user", "admin"]).optional(),
  organizationId: z.string().uuid().optional(),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize(request, { roles: ["admin", "superadmin"] });
  if (auth.response) return auth.response;
  const actor = auth.user;
  const { id } = await params;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!z.string().uuid().safeParse(id).success || !parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const body = parsed.data;

  const [target] = await query<{ id: string; role: string; organization_id: string | null }>("select id, role, organization_id from acct_users where id = $1", [id]);
  if (!target || target.role === "superadmin") return NextResponse.json({ error: "User not found." }, { status: 404 });
  if (actor.role === "admin") {
    if (target.organization_id !== actor.organizationId || target.role !== "user") return NextResponse.json({ error: "You can only manage members of your own organization." }, { status: 403 });
    if (body.role || body.organizationId) return NextResponse.json({ error: "Only a platform administrator can change roles or organizations." }, { status: 403 });
  }
  if (target.id === actor.id && (body.status === "disabled" || body.role)) return NextResponse.json({ error: "You cannot turn off or change the role of your own account." }, { status: 400 });

  const sets: string[] = [];
  const values: unknown[] = [];
  const add = (column: string, value: unknown) => { values.push(value); sets.push(`${column} = $${values.length}`); };
  if (body.name) add("name", body.name);
  if (body.status) add("status", body.status);
  if (body.permissions) add("permissions", JSON.stringify(body.permissions));
  if (body.role) add("role", body.role);
  if (body.organizationId) {
    const [org] = await query("select 1 from acct_organizations where id = $1", [body.organizationId]);
    if (!org) return NextResponse.json({ error: "Organization not found." }, { status: 404 });
    add("organization_id", body.organizationId);
  }
  if (body.password) {
    const problem = validatePassword(body.password);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    add("password_hash", hashPassword(body.password));
  }
  if (!sets.length) return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  values.push(id);
  await query(`update acct_users set ${sets.join(", ")} where id = $${values.length}`, values);
  await logEvent("user_updated", { id, organizationId: target.organization_id }, { fields: Object.keys(body).filter((key) => key !== "password"), passwordReset: Boolean(body.password) }, actor.impersonatedBy?.id ?? actor.id);
  return NextResponse.json({ ok: true });
}
