import { NextResponse } from "next/server";
import { z } from "zod";
import { applySession, dbErrorResponse, logEvent, query, tooManyAttempts, verifyPassword } from "@/lib/accounts";

const Body = z.object({ email: z.string().trim().toLowerCase().email().max(200), password: z.string().min(1).max(200) });

export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter your email and password." }, { status: 400 });
  const { email, password } = parsed.data;
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (tooManyAttempts(`${ip}:${email}`)) return NextResponse.json({ error: "Too many attempts. Try again in a few minutes." }, { status: 429 });

  try {
    const [row] = await query<{ id: string; status: string; role: string; organization_id: string | null; org_status: string | null; password_hash: string }>(
      `select u.id, u.status, u.role, u.organization_id, o.status as org_status, u.password_hash
       from acct_users u left join acct_organizations o on o.id = u.organization_id where lower(u.email) = $1`,
      [email],
    );
    // Same message for unknown email and wrong password.
    if (!row || !verifyPassword(password, row.password_hash)) return NextResponse.json({ error: "Incorrect email or password." }, { status: 401 });
    if (row.status !== "active") return NextResponse.json({ error: "This account has been turned off. Contact your administrator." }, { status: 403 });
    if (row.role !== "superadmin" && row.organization_id && row.org_status !== "active") {
      return NextResponse.json({ error: "Your organization's access has been turned off. Contact support." }, { status: 403 });
    }
    await query("update acct_users set last_login_at = now() where id = $1", [row.id]);
    await logEvent("login", { id: row.id, organizationId: row.organization_id });
    return applySession(NextResponse.json({ ok: true }), request, { uid: row.id });
  } catch (error) {
    return dbErrorResponse(error);
  }
}
