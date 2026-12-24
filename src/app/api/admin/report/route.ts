import { authorize, query } from "@/lib/accounts";

const csvCell = (value: unknown) => {
  const text = value instanceof Date ? value.toISOString() : value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

const REPORTS: Record<string, string> = {
  users: `select u.name, u.email, u.role, u.status, o.name as organization, u.created_at, u.last_login_at
    from acct_users u left join acct_organizations o on o.id = u.organization_id order by o.name, u.name`,
  orgs: `select o.name, o.status, o.created_at, (select count(*) from acct_users u where u.organization_id = o.id) as members
    from acct_organizations o order by o.name`,
  activity: `select e.created_at, e.type, u.email as user_email, a.email as actor_email, e.detail
    from acct_events e left join acct_users u on u.id = e.user_id left join acct_users a on a.id = e.actor_id
    order by e.created_at desc limit 5000`,
};

export async function GET(request: Request) {
  const auth = await authorize(request, { roles: ["superadmin"] });
  if (auth.response) return auth.response;
  const type = new URL(request.url).searchParams.get("type") ?? "";
  const sql = REPORTS[type];
  if (!sql) return Response.json({ error: "Unknown report type." }, { status: 400 });
  const rows = await query<Record<string, unknown>>(sql);
  const columns = rows.length ? Object.keys(rows[0]) : [];
  const csv = [columns.map(csvCell).join(","), ...rows.map((row) => columns.map((c) => csvCell(row[c])).join(","))].join("\r\n");
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="konnectgrant-${type}.csv"` } });
}
