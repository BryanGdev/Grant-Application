"use client";

import { useState } from "react";
import { ArrowUpRight, Check, ExternalLink, EyeOff, LockKeyhole, Plus, Search, ShieldCheck, Sparkles } from "lucide-react";
import type { OrganizationContext } from "@/lib/ai-assist";
import type { FitResult } from "@/lib/fit";
import type { GrantDetail } from "@/lib/grants-gov";
import type { FunderProspect } from "@/lib/funders";
import type { ResearchResult, VerifiedOpportunity } from "@/lib/research";
import type { Check as CriteriaCheck } from "@/lib/criteria";

export type LiveResult = { detail: GrantDetail; fit: FitResult };

const ELIGIBILITY_LABEL: Record<FitResult["eligibility"], string> = {
  eligible: "Eligible",
  potentially_eligible: "Potentially eligible",
  needs_verification: "Needs verification",
  ineligible: "Likely ineligible",
};

const KIND_LABEL: Record<FunderProspect["kind"], string> = { community_foundation: "Community foundation", united_way: "United Way", foundation: "Foundation" };
const CHECK_LABEL: Record<CriteriaCheck["kind"], string> = { applicant: "Applicant type", geography: "Location", population: "Population", budget: "Budget", age: "Years in operation", tax: "Tax status" };

function formatTime(iso?: string) {
  return iso ? new Date(iso).toLocaleString() : "";
}

export function formatMoney(value: number | null) {
  return value === null ? "Not published" : `$${value.toLocaleString("en-US")}`;
}

export function awardRange(detail: GrantDetail) {
  if (detail.awardCeiling === null || detail.awardCeiling === 0) return "Not published";
  return detail.awardFloor ? `${formatMoney(detail.awardFloor)} – ${formatMoney(detail.awardCeiling)}` : `Up to ${formatMoney(detail.awardCeiling)}`;
}

type SourceKey = "grants" | "funders" | "web";
type GrantsPayload = { qualified: LiveResult[]; needsVerification: LiveResult[]; excluded: { count: number; reasons: Record<string, number> }; profileGaps: string[]; searched: number; notice: string | null; provenance: { retrievedAt: string } };
type CommunityPayload = { funders?: { prospects: FunderProspect[]; hidden: number; statesSearched: string[] }; web?: ResearchResult; errors: { funders?: string; web?: string }; retrievedAt: string };

const SOURCES: { key: SourceKey; label: string; note: string }[] = [
  { key: "grants", label: "Grants.gov", note: "Federal open opportunities" },
  { key: "funders", label: "Community funders", note: "Local foundations and United Ways (IRS 990 data)" },
  { key: "web", label: "AI web research", note: "Funder pages, verified against page text" },
];

function ReasonList({ count, reasons }: { count: number; reasons: Record<string, number> }) {
  if (count === 0) return null;
  return <p className="live-hidden"><EyeOff size={13} /> {count} not shown because your profile does not meet them: {Object.entries(reasons).map(([reason, n]) => `${n} ${reason}`).join(", ")}. Titles are hidden on purpose so you only see opportunities you can pursue.</p>;
}

function EvidenceChecks({ checks }: { checks: CriteriaCheck[] }) {
  const shown = checks.filter((check) => check.status !== "unknown" || check.needs === "profile");
  if (!shown.length) return null;
  return <ul className="live-evidence">{shown.map((check, index) => <li key={`${check.kind}-${index}`}><Check size={12} /><span><b>{CHECK_LABEL[check.kind]}: {check.status === "met" ? "meets" : check.status === "unmet" ? "does not meet" : "confirm"}</b> {check.detail}{check.quote && <q> {check.quote.slice(0, 220)}</q>}</span></li>)}</ul>;
}

function GrantCard({ item, added, onAdd, onOpenStudio, verify }: { item: LiveResult; added: boolean; onAdd: (result: LiveResult) => void; onOpenStudio: (detail: GrantDetail) => void; verify?: boolean }) {
  const { detail, fit } = item;
  return <article className="live-card">
    <div className="live-card-top">
      <div className="live-card-title"><small>{detail.funder}</small><h3>{detail.title}</h3><div className="live-facts"><span>{awardRange(detail)}</span><span>{detail.deadline ? `Due ${detail.deadline}${fit.daysToDeadline !== null && fit.daysToDeadline >= 0 ? ` · ${fit.daysToDeadline} days` : ""}` : "No deadline published"}</span><span>{detail.number}</span></div></div>
      <div className="live-fit"><div className="score-ring" style={{ "--score": `${fit.score * 3.6}deg` } as React.CSSProperties}><strong>{fit.score}</strong><small>fit</small></div><span className={`eligibility-chip ${verify ? "needs_verification" : fit.eligibility}`}>{verify ? "Needs verification" : ELIGIBILITY_LABEL[fit.eligibility]}</span></div>
    </div>
    <p className="live-summary">{detail.summary.length > 320 ? `${detail.summary.slice(0, 320)}…` : detail.summary || "No synopsis was published."}</p>
    <details className="live-why"><summary>Why this is shown</summary>
      <EvidenceChecks checks={fit.qualification.checks} />
      <div className="live-components">{fit.components.map((component) => <div key={component.key}><span>{component.label}<small>{component.weight}% weight</small></span><i><b style={{ width: `${component.score}%` }} /></i><em>{component.note}</em></div>)}</div>
      {fit.missing.length > 0 && <div className="live-missing"><b>To confirm or complete</b><ul>{fit.missing.map((line) => <li key={line}>{line}</li>)}</ul></div>}
      {detail.eligibilityText && <div className="live-eligibility-text"><b>Funder eligibility text</b><p>{detail.eligibilityText.slice(0, 700)}</p></div>}
    </details>
    <div className="live-actions">
      <button className="secondary-action" disabled={added} onClick={() => onAdd(item)}>{added ? <><Check size={14} /> In pipeline</> : <><Plus size={14} /> Add to pipeline</>}</button>
      <button className="secondary-action ai-action" onClick={() => onOpenStudio(detail)}><Sparkles size={14} /> Open in Grant studio</button>
      <a className="live-source" href={detail.sourceUrl} target="_blank" rel="noopener noreferrer">View official listing <ExternalLink size={13} /></a>
    </div>
  </article>;
}

function WebCard({ item, verify }: { item: VerifiedOpportunity; verify: boolean }) {
  return <article className="live-card">
    <div className="live-card-top">
      <div className="live-card-title"><small>{item.funder} · {item.type}</small><h3>{item.name}</h3><div className="live-facts"><span>{item.reportedDeadline ? `Reported deadline: ${item.reportedDeadline} (confirm on the page)` : "No deadline found"}</span><span>Page checked {new Date(item.fetchedAt).toLocaleDateString()}</span></div></div>
      <span className={`eligibility-chip ${verify ? "needs_verification" : "eligible"}`}>{verify ? "Needs verification" : "Meets stated criteria"}</span>
    </div>
    <p className="live-summary">{item.aiSummary} <small className="ai-label">AI summary, not verified.</small></p>
    <details className="live-why"><summary>Evidence from the funder page</summary><EvidenceChecks checks={item.evidence} /></details>
    <div className="live-actions"><a className="live-source" href={item.url} target="_blank" rel="noopener noreferrer">Open funder page <ExternalLink size={13} /></a></div>
  </article>;
}

function FunderCard({ prospect }: { prospect: FunderProspect }) {
  return <article className="live-card funder-card">
    <div className="live-card-top">
      <div className="live-card-title"><small>{KIND_LABEL[prospect.kind]}</small><h3>{prospect.name}</h3><div className="live-facts"><span>{prospect.city}, {prospect.state}</span><span>{prospect.assets !== null ? `Assets ${formatMoney(prospect.assets)}${prospect.taxYear ? ` (${prospect.taxYear})` : ""}` : "Assets not reported"}</span></div></div>
      <span className={`eligibility-chip ${prospect.scope === "local" ? "eligible" : "needs_verification"}`}>{prospect.scope === "local" ? "Local to you" : "Statewide"}</span>
    </div>
    <div className="live-actions">
      <a className="live-source" href={prospect.sourceUrl} target="_blank" rel="noopener noreferrer">ProPublica profile <ExternalLink size={13} /></a>
      {prospect.filingUrl && <a className="live-source" href={prospect.filingUrl} target="_blank" rel="noopener noreferrer">Form 990 <ExternalLink size={13} /></a>}
    </div>
  </article>;
}

export default function LiveSearch({
  profile,
  pipelineIds,
  onAdd,
  onOpenStudio,
}: {
  profile: OrganizationContext;
  pipelineIds: string[];
  onAdd: (result: LiveResult) => void;
  onOpenStudio: (detail: GrantDetail) => void;
}) {
  const [keyword, setKeyword] = useState("");
  const [sources, setSources] = useState<Record<SourceKey, boolean>>({ grants: true, funders: true, web: false });
  const [grants, setGrants] = useState<GrantsPayload | null>(null);
  const [community, setCommunity] = useState<CommunityPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [ranFor, setRanFor] = useState("");

  const anySource = sources.grants || sources.funders || sources.web;

  async function post(url: string, body: unknown) {
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "Search is unavailable.");
    return payload;
  }

  async function search() {
    setLoading(true);
    setErrors([]);
    setGrants(null);
    setCommunity(null);
    const communitySources = (["funders", "web"] as const).filter((key) => sources[key]);
    const [grantsOutcome, communityOutcome] = await Promise.allSettled([
      sources.grants ? post("/api/grants/live", { keyword, profile }) : Promise.resolve(null),
      communitySources.length ? post("/api/grants/community", { query: keyword, profile, sources: communitySources }) : Promise.resolve(null),
    ]);
    const problems: string[] = [];
    if (grantsOutcome.status === "fulfilled") setGrants(grantsOutcome.value); else problems.push(`Grants.gov: ${grantsOutcome.reason instanceof Error ? grantsOutcome.reason.message : "unavailable."}`);
    if (communityOutcome.status === "fulfilled") {
      const payload = communityOutcome.value as CommunityPayload | null;
      setCommunity(payload);
      if (payload?.errors.funders) problems.push(`Community funders: ${payload.errors.funders}`);
      if (payload?.errors.web) problems.push(`AI web research: ${payload.errors.web}`);
    } else problems.push(`Community search: ${communityOutcome.reason instanceof Error ? communityOutcome.reason.message : "unavailable."}`);
    setErrors(problems);
    setRanFor(keyword);
    setLoading(false);
  }

  const ran = grants !== null || community !== null;
  const gaps = [...new Set([...(grants?.profileGaps ?? [])])];
  const web = community?.web;
  const prospects = community?.funders?.prospects ?? [];
  const qualifiedCount = (grants?.qualified.length ?? 0) + (web?.qualified.length ?? 0);
  const verifyCount = (grants?.needsVerification.length ?? 0) + (web?.needsVerification.length ?? 0);

  return <div className="live-search">
    <div className="view-summary"><div><label className="eyebrow-label">FUNDING DISCOVERY</label><h2>Find funding you qualify for</h2><p>Federal grants, local foundations and community funders, checked against your location, population served and organization profile.</p></div><span className="live-badge"><i /> LIVE DATA</span></div>
    <form className="live-search-bar" onSubmit={(event) => { event.preventDefault(); if (keyword.trim().length >= 3 && anySource) search(); }}>
      <label className="search"><Search size={17} /><input aria-label="Search funding" value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="Try: youth mentoring, food security, workforce training" maxLength={200} /></label>
      <button className="action-primary" type="submit" disabled={loading || keyword.trim().length < 3 || !anySource}><Search size={15} />{loading ? "Searching…" : "Search"}</button>
    </form>
    <fieldset className="source-picker"><legend>Where to look</legend>{SOURCES.map((source) => <label key={source.key} className={sources[source.key] ? "on" : ""}><input type="checkbox" checked={sources[source.key]} onChange={(event) => setSources({ ...sources, [source.key]: event.target.checked })} /><span><b>{source.label}</b><small>{source.note}</small></span></label>)}</fieldset>
    {!profile.states?.length && !profile.geography && <p className="live-hint"><Sparkles size={13} /> Add the states and areas you serve on the Organization profile page. Location and population are how opportunities you do not qualify for are filtered out.</p>}
    {errors.map((message) => <p className="ai-error" role="alert" key={message}>{message}</p>)}
    {grants?.notice && <p className="live-notice">{grants.notice}</p>}

    {ran && <p className="live-meta">Results for &ldquo;{ranFor}&rdquo; · {qualifiedCount} meet the stated criteria · {verifyCount} need a check · retrieved {formatTime(grants?.provenance.retrievedAt ?? community?.retrievedAt)}. Fit scores are not predictions of award.</p>}
    {gaps.length > 0 && <p className="live-hint"><Sparkles size={13} /> To confirm more opportunities, add to your profile: {gaps.join(", ")}.</p>}

    {grants && <>
      <h3 className="live-section">Federal opportunities you meet the criteria for <span>{grants.qualified.length}</span></h3>
      {grants.qualified.length === 0 && <div className="empty"><Search size={22} /><b>No federal listings clearly match</b><span>{grants.searched} listings were checked. This does not prove that none exist; try other keywords.</span></div>}
      <div className="live-results">{grants.qualified.map((item) => <GrantCard key={item.detail.id} item={item} added={pipelineIds.includes(item.detail.id)} onAdd={onAdd} onOpenStudio={onOpenStudio} />)}</div>
      {grants.needsVerification.length > 0 && <details className="live-collapsible"><summary>Federal opportunities to verify <span>{grants.needsVerification.length}</span></summary>
        <p className="live-hint">Nothing disqualifies you, but the listing is unclear or your profile is missing details. Confirm with the funder before applying.</p>
        <div className="live-results">{grants.needsVerification.map((item) => <GrantCard key={item.detail.id} item={item} verify added={pipelineIds.includes(item.detail.id)} onAdd={onAdd} onOpenStudio={onOpenStudio} />)}</div></details>}
      <ReasonList {...grants.excluded} />
    </>}

    {web && <>
      <h3 className="live-section">Funder opportunities found by AI research <span>{web.qualified.length}</span></h3>
      <p className="live-hint">Each result was checked against the text of the funder&rsquo;s own page. The AI only finds candidates; eligibility is decided from that page text.</p>
      {web.qualified.length === 0 && <div className="empty"><Search size={22} /><b>No verified community opportunities</b><span>{web.candidatesFound} candidates were examined. None could be confirmed from their pages.</span></div>}
      <div className="live-results">{web.qualified.map((item) => <WebCard key={item.url} item={item} verify={false} />)}</div>
      {web.needsVerification.length > 0 && <details className="live-collapsible"><summary>Community opportunities to verify <span>{web.needsVerification.length}</span></summary><div className="live-results">{web.needsVerification.map((item) => <WebCard key={item.url} item={item} verify />)}</div></details>}
      <ReasonList {...web.excluded} />
    </>}

    {community?.funders && <>
      <h3 className="live-section">Funder prospects near you <span>{prospects.length}</span></h3>
      <p className="live-hint">These are grantmakers from IRS 990 data, not open opportunities. They may not accept unsolicited requests or fund your focus. Review their guidelines and contact them before applying.{community.funders.statesSearched.length > 0 && ` Searched: ${community.funders.statesSearched.join(", ")}.`}</p>
      {prospects.length === 0 && <div className="empty"><Search size={22} /><b>No funder prospects found</b><span>Add the states you serve to your profile.</span></div>}
      <div className="live-results">{prospects.map((prospect) => <FunderCard key={prospect.ein} prospect={prospect} />)}</div>
      {community.funders.hidden > 0 && <p className="live-hidden"><EyeOff size={13} /> {community.funders.hidden} funders hidden because their names show a population focus you do not serve.</p>}
    </>}

    <p className="demo-footnote"><LockKeyhole size={13} /> <ShieldCheck size={14} /> Sources: Grants.gov, IRS Form 990 data via ProPublica, and funder pages. Opportunities you do not qualify for are hidden. Always confirm on the official source before applying. <ArrowUpRight size={12} /></p>
  </div>;
}
