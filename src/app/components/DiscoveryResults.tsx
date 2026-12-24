"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, Check, FileText, Search, ShieldCheck } from "lucide-react";
import type { SavedSearch } from "@/lib/saved-search";
import type { LiveResult } from "./LiveSearch";
import type { PipelineItem } from "@/lib/pipeline";

type Federal = { kind: "federal"; id: string; item: LiveResult; verify: boolean };
type Web = { kind: "web"; id: string; item: NonNullable<NonNullable<SavedSearch["community"]>["web"]>["qualified"][number]; verify: boolean };
type Result = Federal | Web;

function safeLink(value: string) {
  try { const url = new URL(value); return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined; } catch { return undefined; }
}

function label(result: Result) {
  if (result.kind === "web") return result.verify ? "Needs verification" : "Meets checked criteria";
  return result.verify ? "Needs verification" : ({ eligible: "Meets checked criteria", potentially_eligible: "Potentially eligible", needs_verification: "Needs verification", ineligible: "Likely ineligible" })[result.item.fit.eligibility];
}

export default function DiscoveryResults({ snapshot, loading, error, pipeline, pipelineBusy, canPipeline, onAddFederal, onAddWeb, onSearch }: {
  snapshot: SavedSearch | null; loading: boolean; error: string; pipeline: PipelineItem[]; pipelineBusy: boolean; canPipeline: boolean;
  onAddFederal: (item: LiveResult) => void; onAddWeb: (item: Web["item"]) => void; onSearch: () => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [selectedId, setSelectedId] = useState("");
  const results = useMemo<Result[]>(() => {
    if (!snapshot) return [];
    const federal: Result[] = [
      ...(snapshot.grants?.qualified ?? []).map((item) => ({ kind: "federal" as const, id: item.detail.id, item, verify: false })),
      ...(snapshot.grants?.needsVerification ?? []).map((item) => ({ kind: "federal" as const, id: item.detail.id, item, verify: true })),
    ];
    const web: Result[] = [
      ...(snapshot.community?.web?.qualified ?? []).map((item) => ({ kind: "web" as const, id: `web:${item.url}`, item, verify: false })),
      ...(snapshot.community?.web?.needsVerification ?? []).map((item) => ({ kind: "web" as const, id: `web:${item.url}`, item, verify: true })),
    ];
    return [...federal.sort((a, b) => a.kind === "federal" && b.kind === "federal" ? b.item.fit.score - a.item.fit.score : 0), ...web];
  }, [snapshot]);
  const visible = results.filter((result) => {
    const title = result.kind === "federal" ? `${result.item.detail.title} ${result.item.detail.funder}` : `${result.item.name} ${result.item.funder}`;
    return title.toLowerCase().includes(query.trim().toLowerCase()) && (filter === "all" || (filter === "verify" ? label(result) === "Needs verification" : label(result) !== "Needs verification"));
  });
  const selected = visible.find((item) => item.id === selectedId) ?? visible[0];
  const prospects = snapshot?.community?.funders?.prospects ?? [];
  const dates = results.flatMap((result) => {
    const value = result.kind === "federal" ? result.item.detail.deadline : result.item.reportedDeadline;
    return value && /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= new Date().toISOString().slice(0, 10) ? [value] : [];
  }).sort();
  const asOf = snapshot?.grants?.provenance.retrievedAt ?? snapshot?.community?.retrievedAt;
  const added = selected && pipeline.some((item) => item.id === selected.id);
  const title = selected && (selected.kind === "federal" ? selected.item.detail.title : selected.item.name);
  const funder = selected && (selected.kind === "federal" ? selected.item.detail.funder : selected.item.funder);
  const source = selected && safeLink(selected.kind === "federal" ? selected.item.detail.sourceUrl : selected.item.url);

  return <>
    {loading && <p role="status">Loading the most recent saved search…</p>}
    {error && <p className="ai-error" role="alert">{error}</p>}
    {snapshot && <p className="live-hint">Results for &ldquo;{snapshot.keyword}&rdquo;{asOf ? ` · retrieved ${new Date(asOf).toLocaleString()}` : ""}. Results are a snapshot, not automatically refreshed; confirm current requirements and deadlines. Save the search in Live search to retrieve it later.</p>}
    {snapshot?.errors.map((message) => <p className="ai-error" role="alert" key={message}>{message}</p>)}
    <div className="metrics"><article><label>Opportunities</label><strong>{results.length}</strong><small>In this search</small></article><article><label>Needs verification</label><strong>{results.filter((result) => label(result) === "Needs verification").length}</strong><small>Confirm eligibility with funder</small></article><article><label>Funder prospects</label><strong>{prospects.length}</strong><small>Not confirmed open opportunities</small></article><article><label>Next reported deadline</label><strong>{dates[0] ?? "—"}</strong><small>Confirm on the source</small></article></div>
    <div className="workspace"><section className="results">
      <div className="section-title"><div><h2>Search opportunities</h2><p>Fit scores do not establish eligibility or predict awards.</p></div><button onClick={onSearch}>Search or open saved results <ArrowUpRight size={15} /></button></div>
      <div className="toolbar"><label className="search"><Search size={17} /><input aria-label="Filter current results" placeholder="Filter by grant or funder" value={query} onChange={(event) => setQuery(event.target.value)} /></label><label className="filter"><select aria-label="Filter eligibility" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All eligibility</option><option value="checked">Checked criteria / potential</option><option value="verify">Needs verification</option></select></label></div>
      <div className="grant-list">{visible.map((result) => {
        const name = result.kind === "federal" ? result.item.detail.title : result.item.name;
        const organization = result.kind === "federal" ? result.item.detail.funder : result.item.funder;
        return <button key={result.id} className={`grant ${selected?.id === result.id ? "chosen" : ""}`} onClick={() => setSelectedId(result.id)}><i className="funder green">{result.kind === "federal" ? "US" : "WEB"}</i><span className="grant-copy"><small>{organization}</small><b>{name}</b><small className="eligibility">{label(result)}</small></span><span className="grant-aside">{result.kind === "federal" && <span><b>{result.item.fit.score}/100</b><small>fit, not eligibility</small></span>}</span></button>;
      })}</div>
      {!visible.length && <div className="empty"><Search size={22} /><b>{snapshot ? "No opportunities match" : "No search results yet"}</b><span>{snapshot ? "Adjust your filters or start another search." : "Run a search or open saved results. No search runs automatically."}</span><button className="secondary-action" onClick={onSearch}>Open Live search</button></div>}
      {prospects.length > 0 && <div className="live-why"><b>Funder prospects ({prospects.length})</b><p>Prospects are not confirmed open opportunities. Open Live search to review their research and guidelines.</p><ul>{prospects.slice(0, 5).map((prospect) => <li key={prospect.ein}>{prospect.name} · {prospect.city}, {prospect.state}</li>)}</ul><button className="secondary-action" onClick={onSearch}>Review funder prospects</button></div>}
      <div className="list-footer">Showing {visible.length} of {results.length} opportunities</div>
    </section><aside className="review">{selected ? <>
      <div className="review-top"><label>OPPORTUNITY REVIEW</label></div>
      <small className="funder-name">{funder}</small><h2>{title}</h2><p className="description">{selected.kind === "federal" ? selected.item.detail.summary || "No synopsis was published." : selected.item.aiSummary}</p>
      {selected.kind === "web" && <p className="live-hint">AI summary; verify against the source.</p>}
      <div className="details"><span>Eligibility<b>{label(selected)}</b></span><span>Deadline<b>{selected.kind === "federal" ? selected.item.detail.deadline || "Not published" : selected.item.reportedDeadline || "Not found"}</b></span>{selected.kind === "federal" && <><span>Funding range<b>{selected.item.detail.awardCeiling ? `Up to $${selected.item.detail.awardCeiling.toLocaleString("en-US")}` : "Not published"}</b></span><span>Fit score<b>{selected.item.fit.score}/100</b></span></>}</div>
      <div className="verify"><b><ShieldCheck size={15} /> Review requirements with the funder</b><p>{selected.kind === "federal" ? selected.item.fit.missing.join(" ") || selected.item.fit.eligibilityReasons.join(" ") || "Check the official listing before applying." : "Check the funder page for current eligibility and deadlines."}</p></div>
      {selected.kind === "federal" && selected.item.fit.components.length > 0 && <div className="match"><b>Fit details</b>{selected.item.fit.components.map((component) => <p key={component.key}>{component.label}: {component.note}</p>)}</div>}
      {selected.kind === "web" && selected.item.evidence.length > 0 && <div className="match"><b>Evidence from source</b>{selected.item.evidence.map((entry, index) => <p key={`${entry.kind}-${index}`}>{entry.requirement}: {entry.detail}</p>)}</div>}
      <div className="review-actions"><button disabled={Boolean(added) || pipelineBusy || !canPipeline} onClick={() => selected.kind === "federal" ? onAddFederal(selected.item) : onAddWeb(selected.item)}>{added ? <><Check size={16} /> In pipeline</> : "Add to pipeline"}</button></div>
      {!canPipeline && <p className="live-hint">Pipeline access is required to add an opportunity.</p>}
      {source && <a className="source-link" href={source} target="_blank" rel="noopener noreferrer">View source <ArrowUpRight size={14} /></a>}
      <p className="approval-note"><ShieldCheck size={13} /> Adding a prospect does not approve, submit, or award an application.</p>
    </> : <div className="empty-review"><FileText size={22} /><b>Select an opportunity</b><span>Review fit and requirements here.</span></div>}</aside></div>
  </>;
}
