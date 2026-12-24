"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useSession } from "@/lib/use-session";

const PERMS = [
  ["ai_assistant", "AI assistant"], ["grant_search", "Grant search"], ["grant_studio", "Grant studio"],
  ["pipeline", "Pipeline"], ["profile_edit", "Edit profile"],
] as const;

type Perms = Record<string, boolean>;
type Member = { id: string; email: string; name: string; role: string; status: string; permissions: Perms; organization_id: string | null; organization_name: string | null; last_login_at: string | null };
type Org = { id: string; name: string; status: string; permissions: Perms; member_count: number };
type Analytics = {
  totals: Record<string, number>; daily: { day: string; logins: number; signups: number; feature_uses: number }[];
  features: { type: string; uses: number }[]; topOrganizations: { name: string; events: number; members: number }[];
  recent: { type: string; created_at: string; user_email: string | null; actor_email: string | null }[];
};

const btn = "rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100";
const field = "rounded-lg border border-slate-300 px-3 py-2 text-sm";

async function api(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Request failed");
  return data;
}

async function loadAdminData(superadmin: boolean) {
  const [users, organizations] = await Promise.all([api("/api/admin/users", "GET"), api("/api/admin/organizations", "GET")]);
  const analytics = superadmin ? await api("/api/admin/analytics", "GET") : null;
  return { users: users.users as Member[], organizations: organizations.organizations as Org[], analytics: analytics as Analytics | null };
}

function PermissionToggles({ value, onChange, disabled }: { value: Perms; onChange: (next: Perms) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1">
      {PERMS.map(([id, label]) => (
        <label key={id} className="flex items-center gap-1 text-xs text-slate-700">
          <input type="checkbox" disabled={disabled} checked={value[id] !== false} onChange={(e) => onChange({ ...value, [id]: e.target.checked })} />
          {label}
        </label>
      ))}
    </div>
  );
}

export function AdminConsole({ scope, embedded = false }: { scope: "admin" | "superadmin"; embedded?: boolean }) {
  const { user, loading, error: sessionError, refresh: refreshSession } = useSession();
  const superadmin = scope === "superadmin";
  const [tab, setTab] = useState<"members" | "organizations" | "analytics" | "reports">("members");
  const [members, setMembers] = useState<Member[]>([]);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await loadAdminData(superadmin);
      setMembers(data.users);
      setOrgs(data.organizations);
      setAnalytics(data.analytics);
    } catch (e) { setError((e as Error).message); }
  }, [superadmin]);
  useEffect(() => {
    if (!user) return;
    let active = true;
    loadAdminData(superadmin).then((data) => {
      if (!active) return;
      setMembers(data.users);
      setOrgs(data.organizations);
      setAnalytics(data.analytics);
    }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load administration data."); });
    return () => { active = false; };
  }, [user, superadmin]);

  async function run(action: () => Promise<unknown>, success: string) {
    setError(""); setMessage("");
    try { await action(); setMessage(success); await load(); } catch (e) { setError((e as Error).message); }
  }

  async function impersonate(id: string) {
    try { await api("/api/auth/impersonate", "POST", { userId: id }); window.location.assign("/"); } catch (e) { setError((e as Error).message); }
  }

  async function createMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    await run(() => api("/api/admin/users", "POST", { ...data, organizationId: data.organizationId || undefined }), "Account created.");
    form.reset();
  }

  if (loading) return <main className="p-8 text-slate-500">Loading…</main>;
  if (sessionError) return <main className="p-8"><p role="alert">{sessionError}</p><button onClick={() => void refreshSession()}>Retry</button></main>;
  const allowed = user && (superadmin ? user.role === "superadmin" : user.role === "admin" || user.role === "superadmin");
  if (!allowed) return (
    <main className="p-8"><p className="text-slate-700">You do not have access to this page.</p><Link className="text-emerald-700 underline" href="/login">Sign in</Link></main>
  );

  const tabs = superadmin ? (["members", "organizations", "analytics", "reports"] as const) : (["members"] as const);
  return (
    <main className={embedded ? "space-y-6" : "mx-auto max-w-6xl space-y-6 p-6"}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{superadmin ? "Platform administration" : `${user.organizationName ?? "Organization"} — team & permissions`}</h1>
          <p className="text-sm text-slate-500">Signed in as {user.name} ({user.role})</p>
        </div>
        {!embedded && <Link href="/" className={btn}>← Back to dashboard</Link>}
      </header>

      <nav className="flex gap-2 border-b border-slate-200">
        {tabs.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-2 text-sm font-medium capitalize ${tab === t ? "border-b-2 border-emerald-700 text-emerald-800" : "text-slate-500"}`}>{t === "members" && superadmin ? "users" : t}</button>
        ))}
      </nav>

      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {message && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{message}</p>}

      {tab === "members" && (
        <section className="space-y-4">
          <form onSubmit={createMember} className="grid gap-2 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-6">
            <input name="name" placeholder="Full name" required className={field} />
            <input name="email" type="email" placeholder="Email" required className={field} />
            <input name="password" type="text" placeholder="Temporary password" required minLength={10} className={field} />
            {superadmin ? (
              <>
                <select name="organizationId" required className={field}><option value="">Organization…</option>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
                <select name="role" className={field}><option value="user">Member</option><option value="admin">Admin</option></select>
              </>
            ) : <span className="self-center text-xs text-slate-500 md:col-span-2">New accounts join your organization as members.</span>}
            <button className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800">Add account</button>
          </form>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Name</th>{superadmin && <th className="p-3">Organization</th>}<th className="p-3">Role</th><th className="p-3">Permissions</th><th className="p-3">Status</th><th className="p-3">Actions</th></tr></thead>
              <tbody>
                {members.map((m) => {
                  const locked = m.id === user.id || (!superadmin && m.role !== "user") || m.role === "superadmin";
                  return (
                    <tr key={m.id} className="border-t border-slate-100 align-top">
                      <td className="p-3"><div className="font-medium text-slate-900">{m.name}</div><div className="text-xs text-slate-500">{m.email}</div></td>
                      {superadmin && <td className="p-3">{m.organization_name ?? "—"}</td>}
                      <td className="p-3 capitalize">{m.role}</td>
                      <td className="p-3"><PermissionToggles value={m.permissions} disabled={locked || m.role === "superadmin"} onChange={(permissions) => run(() => api(`/api/admin/users/${m.id}`, "PATCH", { permissions }), "Permissions updated.")} /></td>
                      <td className="p-3"><span className={m.status === "active" ? "text-emerald-700" : "text-red-600"}>{m.status}</span></td>
                      <td className="space-x-1 p-3 whitespace-nowrap">
                        {!locked && <button className={btn} onClick={() => run(() => api(`/api/admin/users/${m.id}`, "PATCH", { status: m.status === "active" ? "disabled" : "active" }), "Status updated.")}>{m.status === "active" ? "Disable" : "Enable"}</button>}
                        {!locked && <button className={btn} onClick={() => { const password = window.prompt("New temporary password (10+ characters, letters and numbers):"); if (password) void run(() => api(`/api/admin/users/${m.id}`, "PATCH", { password }), "Password reset."); }}>Reset password</button>}
                        {m.id !== user.id && m.role !== "superadmin" && m.status === "active" && <button className={btn} onClick={() => impersonate(m.id)}>Impersonate</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "organizations" && superadmin && (
        <section className="space-y-4">
          <form onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const name = new FormData(form).get("name"); void run(() => api("/api/admin/organizations", "POST", { name }), "Organization created.").then(() => form.reset()); }} className="flex gap-2 rounded-xl border border-slate-200 bg-white p-4">
            <input name="name" placeholder="New organization name" required className={`${field} flex-1`} />
            <button className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white">Create</button>
          </form>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Organization</th><th className="p-3">Members</th><th className="p-3">Permissions</th><th className="p-3">Status</th><th className="p-3" /></tr></thead>
              <tbody>
                {orgs.map((o) => (
                  <tr key={o.id} className="border-t border-slate-100 align-top">
                    <td className="p-3 font-medium text-slate-900">{o.name}</td>
                    <td className="p-3">{o.member_count}</td>
                    <td className="p-3"><PermissionToggles value={o.permissions} onChange={(permissions) => run(() => api(`/api/admin/organizations/${o.id}`, "PATCH", { permissions }), "Organization permissions updated.")} /></td>
                    <td className="p-3"><span className={o.status === "active" ? "text-emerald-700" : "text-red-600"}>{o.status}</span></td>
                    <td className="p-3"><button className={btn} onClick={() => run(() => api(`/api/admin/organizations/${o.id}`, "PATCH", { status: o.status === "active" ? "disabled" : "active" }), "Organization status updated.")}>{o.status === "active" ? "Disable" : "Enable"}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "analytics" && superadmin && analytics && (
        <section className="space-y-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {Object.entries(analytics.totals).map(([k, v]) => (
              <div key={k} className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-2xl font-bold text-slate-900">{v}</div><div className="text-xs capitalize text-slate-500">{k.replace(/_/g, " ")}</div></div>
            ))}
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="mb-3 text-sm font-semibold text-slate-800">Last 14 days</h2>
            <div className="flex h-32 items-end gap-1">
              {analytics.daily.map((d) => { const max = Math.max(1, ...analytics.daily.map((x) => x.logins + x.feature_uses)); const h = ((d.logins + d.feature_uses) / max) * 100; return <div key={d.day} title={`${d.day}: ${d.logins} logins, ${d.feature_uses} feature uses`} className="flex-1 rounded-t bg-emerald-600" style={{ height: `${Math.max(h, 2)}%` }} />; })}
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="mb-2 text-sm font-semibold">Feature usage (30 days)</h2>{analytics.features.length ? analytics.features.map((f) => <div key={f.type} className="flex justify-between text-sm"><span>{f.type.replace("feature_", "")}</span><b>{f.uses}</b></div>) : <p className="text-sm text-slate-500">No usage yet.</p>}</div>
            <div className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="mb-2 text-sm font-semibold">Most active organizations</h2>{analytics.topOrganizations.map((o) => <div key={o.name} className="flex justify-between text-sm"><span>{o.name} ({o.members})</span><b>{o.events}</b></div>)}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="mb-2 text-sm font-semibold">Recent activity</h2>{analytics.recent.map((r, i) => <div key={i} className="flex justify-between border-t border-slate-100 py-1 text-xs"><span>{r.type}{r.user_email ? ` · ${r.user_email}` : ""}{r.actor_email ? ` (by ${r.actor_email})` : ""}</span><span className="text-slate-500">{new Date(r.created_at).toLocaleString()}</span></div>)}</div>
        </section>
      )}

      {tab === "reports" && superadmin && (
        <section className="grid gap-3 md:grid-cols-3">
          {[["users", "All users"], ["orgs", "Organizations"], ["activity", "Activity log (latest 5,000)"]].map(([type, label]) => (
            <a key={type} href={`/api/admin/report?type=${type}`} className="rounded-xl border border-slate-200 bg-white p-4 text-sm font-medium text-slate-800 hover:bg-slate-50">Download CSV: {label}</a>
          ))}
        </section>
      )}
    </main>
  );
}
