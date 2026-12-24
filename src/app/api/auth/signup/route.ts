import { NextResponse } from "next/server";
import { z } from "zod";
import { applySession, dbErrorResponse, hashPassword, logEvent, query, validatePassword } from "@/lib/accounts";

const Body = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().max(200),
  organizationName: z.string().trim().min(2).max(160),
});

export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter your name, a valid email, and your organization name." }, { status: 400 });
  const { name, email, password, organizationName } = parsed.data;
  const passwordProblem = validatePassword(password);
  if (passwordProblem) return NextResponse.json({ error: passwordProblem }, { status: 400 });

  try {
    const [existing] = await query("select 1 from acct_users where lower(email) = $1", [email]);
    if (existing) return NextResponse.json({ error: "An account with this email already exists. Sign in instead." }, { status: 409 });

    // The first account becomes SUPERADMIN unless SUPERADMIN_EMAIL is set, in which case only that email can.
    const [{ count }] = await query<{ count: string }>("select count(*) from acct_users where role = 'superadmin'");
    const configured = process.env.SUPERADMIN_EMAIL?.trim().toLowerCase();
    const superadmin = Number(count) === 0 && (configured ? configured === email : true);

    const [org] = await query<{ id: string }>("insert into acct_organizations (name) values ($1) returning id", [organizationName]);
    const [user] = await query<{ id: string }>(
      "insert into acct_users (email, name, password_hash, role, organization_id, last_login_at) values ($1, $2, $3, $4, $5, now()) returning id",
      [email, name, hashPassword(password), superadmin ? "superadmin" : "admin", org.id],
    );
    await logEvent("signup", { id: user.id, organizationId: org.id }, { role: superadmin ? "superadmin" : "admin" });
    return applySession(NextResponse.json({ ok: true }, { status: 201 }), request, { uid: user.id });
  } catch (error) {
    return dbErrorResponse(error);
  }
}
