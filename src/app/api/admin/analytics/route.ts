import { NextResponse } from "next/server";
import { authorize, query } from "@/lib/accounts";

export async function GET(request: Request) {
  const auth = await authorize(request, { roles: ["superadmin"] });
  if (auth.response) return auth.response;

  const [totals] = await query(`select
    (select count(*)::int from acct_organizations) as organizations,
    (select count(*)::int from acct_organizations where status = 'active') as active_organizations,
    (select count(*)::int from acct_users) as users,
    (select count(*)::int from acct_users where status = 'active') as active_users,
    (select count(*)::int from acct_users where role = 'admin') as admins,
    (select count(distinct user_id)::int from acct_events where type = 'login' and created_at > now() - interval '7 days') as weekly_active_users,
    (select count(*)::int from acct_events where type = 'login' and created_at > now() - interval '24 hours') as logins_24h,
    (select count(*)::int from conversation_messages where role = 'user') as ai_questions`).catch(async () => [await query(`select
    (select count(*)::int from acct_organizations) as organizations,
    (select count(*)::int from acct_organizations where status = 'active') as active_organizations,
    (select count(*)::int from acct_users) as users,
    (select count(*)::int from acct_users where status = 'active') as active_users,
    (select count(*)::int from acct_users where role = 'admin') as admins,
    (select count(distinct user_id)::int from acct_events where type = 'login' and created_at > now() - interval '7 days') as weekly_active_users,
    (select count(*)::int from acct_events where type = 'login' and created_at > now() - interval '24 hours') as logins_24h,
    0 as ai_questions`).then((rows) => rows[0])]);

  const daily = await query(`select to_char(d::date, 'YYYY-MM-DD') as day,
      count(*) filter (where e.type = 'login')::int as logins,
      count(*) filter (where e.type = 'signup')::int as signups,
      count(*) filter (where e.type like 'feature_%')::int as feature_uses
    from generate_series(now() - interval '13 days', now(), interval '1 day') d
    left join acct_events e on e.created_at::date = d::date
    group by d::date order by d::date`);
  const features = await query(`select type, count(*)::int as uses from acct_events where type like 'feature_%' and created_at > now() - interval '30 days' group by type order by uses desc`);
  const topOrganizations = await query(`select o.name, count(e.id)::int as events, (select count(*)::int from acct_users u where u.organization_id = o.id) as members
    from acct_organizations o left join acct_events e on e.organization_id = o.id and e.created_at > now() - interval '30 days'
    group by o.id, o.name order by events desc limit 10`);
  const recent = await query(`select e.type, e.created_at, u.email as user_email, a.email as actor_email, e.detail
    from acct_events e left join acct_users u on u.id = e.user_id left join acct_users a on a.id = e.actor_id
    order by e.created_at desc limit 25`);
  return NextResponse.json({ totals, daily, features, topOrganizations, recent });
}
