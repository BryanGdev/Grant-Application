import { NextResponse } from "next/server";
import { z } from "zod";
import { authorize, logEvent, query } from "@/lib/accounts";
import { PermissionsSchema } from "@/lib/admin-helpers";

const Body = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  status: z.enum(["active", "disabled"]).optional(),
  permissions: PermissionsSchema.optional(),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize(request, { roles: ["superadmin"] });
  if (auth.response) return auth.response;
  const { id } = await params;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!z.string().uuid().safeParse(id).success || !parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const sets: string[] = [];
  const values: unknown[] = [];
  const add = (column: string, value: unknown) => { values.push(value); sets.push(`${column} = $${values.length}`); };
  if (parsed.data.name) add("name", parsed.data.name);
  if (parsed.data.status) add("status", parsed.data.status);
  if (parsed.data.permissions) add("permissions", JSON.stringify(parsed.data.permissions));
  if (!sets.length) return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  values.push(id);
  const rows = await query(`update acct_organizations set ${sets.join(", ")} where id = $${values.length} returning id`, values);
  if (!rows.length) return NextResponse.json({ error: "Organization not found." }, { status: 404 });
  await logEvent("organization_updated", { organizationId: id }, { fields: Object.keys(parsed.data) }, auth.user.impersonatedBy?.id ?? auth.user.id);
  return NextResponse.json({ ok: true });
}
