import { NextResponse } from "next/server";
import { z } from "zod";
import { applySession, authorize, logEvent, query } from "@/lib/accounts";

const Body = z.object({ userId: z.string().uuid() });

// SUPERADMIN may impersonate any ADMIN or USER; an ADMIN only the members of their own organization.
export async function POST(request: Request) {
  const auth = await authorize(request, { roles: ["admin", "superadmin"] });
  if (auth.response) return auth.response;
  const actor = auth.user.impersonatedBy ? null : auth.user;
  if (!actor) return NextResponse.json({ error: "Exit the current impersonation first." }, { status: 400 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose a user." }, { status: 400 });

  const [target] = await query<{ id: string; role: string; status: string; organization_id: string | null }>(
    "select id, role, status, organization_id from acct_users where id = $1", [parsed.data.userId]);
  if (!target || target.id === actor.id || target.role === "superadmin") return NextResponse.json({ error: "That account cannot be impersonated." }, { status: 403 });
  if (actor.role === "admin" && (target.role !== "user" || target.organization_id !== actor.organizationId)) {
    return NextResponse.json({ error: "You can only impersonate members of your own organization." }, { status: 403 });
  }
  if (target.status !== "active") return NextResponse.json({ error: "That account is turned off." }, { status: 400 });

  await logEvent("impersonation_start", { id: target.id, organizationId: target.organization_id }, {}, actor.id);
  return applySession(NextResponse.json({ ok: true }), request, { uid: target.id, imp: actor.id });
}

export async function DELETE(request: Request) {
  const auth = await authorize(request);
  if (auth.response) return auth.response;
  const actor = auth.user.impersonatedBy;
  if (!actor) return NextResponse.json({ ok: true });
  await logEvent("impersonation_end", auth.user, {}, actor.id);
  return applySession(NextResponse.json({ ok: true }), request, { uid: actor.id });
}
