"use client";

import { LockKeyhole, Moon, ShieldCheck, Users } from "lucide-react";
import type { ClientUser } from "@/lib/use-session";
import type { DashboardTheme } from "@/lib/dashboard-theme";

const FEATURES: [string, string][] = [
  ["ai_assistant", "AI assistant"], ["grant_search", "Grant discovery and live search"], ["grant_studio", "Grant studio and proposal workspace"],
  ["pipeline", "Opportunity pipeline"], ["profile_edit", "Edit organization profile"],
];

export default function SettingsView({ account, roleLabel, goTo, onSignOut, theme, onThemeChange, themeError }: { account: ClientUser; roleLabel: string; goTo: (view: string) => void; onSignOut: () => void; theme: DashboardTheme; onThemeChange: (theme: DashboardTheme) => void; themeError: string }) {
  const manager = account.role !== "user";
  return <div className="settings-grid">
    <section className="surface">
      <div className="surface-heading"><div><h3>Appearance</h3><p>Saved on this browser and device</p></div><Moon size={17} /></div>
      <label className="theme-setting">Dashboard theme
        <select value={theme} onChange={(event) => onThemeChange(event.target.value === "dark" ? "dark" : "light")}>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>
      {themeError && <p className="ai-error" role="alert">{themeError}</p>}
    </section>
    <section className="surface">
      <div className="surface-heading"><div><h3>Your account</h3><p>Details for the account you are signed in with</p></div><Users size={17} /></div>
      <dl className="settings-list">
        <div><dt>Name</dt><dd>{account.name}</dd></div>
        <div><dt>Email</dt><dd>{account.email}</dd></div>
        <div><dt>Role</dt><dd>{roleLabel}</dd></div>
        <div><dt>Organization</dt><dd>{account.organizationName ?? "None"}</dd></div>
      </dl>
      <p className="live-hint">To change your name, email, or password, ask an organization administrator.</p>
    </section>
    <section className="surface">
      <div className="surface-heading"><div><h3>Feature access</h3><p>Set by your organization administrator</p></div><ShieldCheck size={17} /></div>
      <ul className="settings-access">
        {FEATURES.map(([id, label]) => {
          const on = account.permissions[id] !== false && Boolean(account.permissions[id]);
          return <li key={id}><span>{label}</span><b className={on ? "on" : "off"}>{on ? "Enabled" : "Off"}</b></li>;
        })}
      </ul>
      {manager && <button className="inline-link" onClick={() => goTo("Team & permissions")}>Manage team access</button>}
    </section>
    <section className="surface">
      <div className="surface-heading"><div><h3>Session</h3><p>Sign out on this device</p></div><LockKeyhole size={17} /></div>
      <button className="action-primary" onClick={onSignOut}>Sign out</button>
    </section>
  </div>;
}
