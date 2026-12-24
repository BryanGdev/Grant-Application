"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ExternalLink, ShieldCheck } from "lucide-react";
import { z } from "zod";

const Status = z.object({ connected: z.boolean() });
const Campaigns = z.object({
  connected: z.literal(true), retrievedAt: z.string(),
  campaigns: z.array(z.object({ uuid: z.string(), name: z.string(), status: z.string().nullable(), mode: z.string().nullable(), url: z.string().nullable() })),
});

export default function RaiselyCampaigns() {
  const [connected, setConnected] = useState<boolean | null>(null);
  const [key, setKey] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [results, setResults] = useState<z.infer<typeof Campaigns> | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    fetch("/api/raisely", { cache: "no-store" }).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not load the connection.");
      return Status.parse(body);
    }).then((body) => { if (active) setConnected(body.connected); })
      .catch((problem) => { if (active) setError(problem instanceof Error ? problem.message : "Could not load the connection."); });
    return () => { active = false; };
  }, [attempt]);

  async function request(method: "PUT" | "GET" | "DELETE", body?: object) {
    const response = await fetch(method === "GET" ? "/api/raisely?campaigns=1" : "/api/raisely", {
      method, cache: "no-store", ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "The Raisely request failed.");
    return data;
  }

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      Status.parse(await request("PUT", { key, authorized }));
      setKey(""); setAuthorized(false); setConnected(true); setResults(null);
      setMessage("Raisely connected. Load campaigns to see current results.");
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Could not connect to Raisely."); }
    finally { setBusy(false); }
  }

  async function load() {
    setBusy(true); setError(""); setMessage(""); setResults(null);
    try { setResults(Campaigns.parse(await request("GET"))); }
    catch (problem) { setError(problem instanceof Error ? problem.message : "Could not load campaigns."); }
    finally { setBusy(false); }
  }

  async function disconnect() {
    if (!window.confirm("Disconnect Raisely and delete the saved key from KonnectGrant? This does not revoke the key in Raisely.")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      Status.parse(await request("DELETE"));
      setConnected(false); setResults(null); setMessage("Disconnected. Revoke the key in Raisely if it should no longer work.");
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Could not disconnect Raisely."); }
    finally { setBusy(false); }
  }

  return <section className="surface">
    <div className="surface-heading"><div><h2>Raisely campaigns</h2><p>Connect your organization to view campaigns without leaving KonnectGrant.</p></div><ShieldCheck size={18} /></div>
    <p>Only organization administrators can manage this connection or view its campaign list. KonnectGrant only reads campaign information; create and manage campaigns in Raisely.</p>
    <p>Load campaigns below to see them in KonnectGrant. Raisely prevents its administrator dashboard from being embedded, so campaign management requires opening Raisely separately.</p>
    <p><a className="live-source" href="https://admin.raisely.com/" target="_blank" rel="noopener noreferrer">Open Raisely dashboard (opens in a new tab) <ExternalLink size={13} /></a> · Raisely sign-in may be required.</p>
    <p className="live-hint">Raisely campaign private keys have administrator access, including write access. KonnectGrant stores the key encrypted and uses it only for read requests. This does not submit grants or process donations.</p>
    {error && <p className="ai-error" role="alert">{error}</p>}
    {connected === null && error && <button className="secondary-action" onClick={() => { setError(""); setAttempt((value) => value + 1); }}>Retry connection status</button>}
    {message && <p role="status">{message}</p>}
    {connected === null && !error && <p role="status">Loading connection…</p>}
    {connected !== null && <fieldset disabled={busy} style={{ border: 0, padding: 0, minWidth: 0 }}>
      <p><b>{connected ? "Connected" : "Not connected"}</b></p>
      {connected && <div className="live-actions"><button className="action-primary" onClick={() => void load()}>Load campaigns</button><button className="secondary-action" onClick={() => void disconnect()}>Disconnect</button></div>}
      <details open={!connected}><summary>{connected ? "Replace Raisely key" : "Connect Raisely"}</summary>
        <form onSubmit={connect} className="live-why">
          <p>In Raisely, open your campaign&apos;s Settings &gt; Developers and copy its private key. Use a key belonging to this organization.</p>
          <label>Campaign private key <input type="password" autoComplete="off" spellCheck={false} required maxLength={512} value={key} onChange={(event) => setKey(event.target.value)} /></label>
          <label><input type="checkbox" checked={authorized} onChange={(event) => setAuthorized(event.target.checked)} /> I am authorized to connect this organization&apos;s Raisely account to KonnectGrant.</label>
          <button className="action-primary" disabled={!authorized || !key.trim()} type="submit">{connected ? "Replace connection" : "Connect"}</button>
        </form>
      </details>
    </fieldset>}
    {results && <div className="live-why"><h3>Campaigns</h3><p>Retrieved {new Date(results.retrievedAt).toLocaleString()}. Showing up to 100 campaigns; refresh to get current information.</p>
      {!results.campaigns.length ? <p>No campaigns were returned for this Raisely organization.</p> : <ul>{results.campaigns.map((campaign) => <li key={campaign.uuid}><b>{campaign.name}</b> · {campaign.status ?? "Status not provided"} · {campaign.mode ?? "Mode not provided"} {campaign.url && <a className="live-source" href={campaign.url} target="_blank" rel="noopener noreferrer">Open campaign <ExternalLink size={13} /></a>}</li>)}</ul>}
      <p>Campaigns and donations are separate from grant submissions and awards.</p>
    </div>}
  </section>;
}
