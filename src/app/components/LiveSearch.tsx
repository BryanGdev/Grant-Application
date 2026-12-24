"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, Check, ExternalLink, EyeOff, LockKeyhole, Plus, Search, ShieldCheck, Sparkles } from "lucide-react";
import type { OrganizationContext } from "@/lib/ai-assist";
import type { FitResult } from "@/lib/fit";
import type { GrantDetail } from "@/lib/grants-gov";
import type { FunderProspect } from "@/lib/funders";
import type { FunderAnalysis } from "@/lib/funder-intel";
import type { ResearchResult, VerifiedOpportunity } from "@/lib/research";
import type { Check as CriteriaCheck } from "@/lib/criteria";
import type { DraftTransfer } from "@/lib/assistant-draft";
import { SavedSearchSchema, type SavedSearch } from "@/lib/saved-search";
import { formatProposalSections } from "@/lib/proposal-workspace";
import { z } from "zod";

export type LiveResult = { detail: GrantDetail; fit: FitResult };

const ELIGIBILITY_LABEL: Record<FitResult["eligibility"], string> = {
  eligible: "Eligible",
  potentially_eligible: "Potentially eligible",
  needs_verification: "Needs verification",
  ineligible: "Likely ineligible",
};

const KIND_LABEL: Record<FunderProspect["kind"], string> = { community_foundation: "Community foundation", united_way: "United Way", foundation: "Foundation", corporate: "Corporate giving" };
const CHECK_LABEL: Record<CriteriaCheck["kind"], string> = { applicant: "Applicant type", geography: "Location", population: "Population", budget: "Budget", age: "Years in operation", tax: "Tax status" };

function formatTime(iso?: string) {
  return iso ? new Date(iso).toLocaleString() : "";
}

function safeHref(value: string): string | undefined {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? value : undefined;
  } catch {
    return undefined;
  }
}

export function officialListingUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.hostname !== "www.grants.gov" || url.port || url.username || url.password || url.search || url.hash || !/^\/search-results-detail\/[a-zA-Z0-9_-]+\/?$/.test(url.pathname)) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

export async function copyToClipboard(text: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch (error) {
      console.warn("Clipboard API failed; trying browser copy:", error);
    }
  }
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.left = "-9999px";
  document.body.appendChild(field);
  try {
    field.select();
    if (!document.execCommand("copy")) throw new Error("Browser copy was not permitted.");
  } finally {
    field.remove();
  }
}

export function formatMoney(value: number | null) {
  return value === null ? "Not published" : `$${value.toLocaleString("en-US")}`;
}

export function awardRange(detail: GrantDetail) {
  if (detail.awardCeiling === null || detail.awardCeiling === 0) return "Not published";
  return detail.awardFloor ? `${formatMoney(detail.awardFloor)} – ${formatMoney(detail.awardCeiling)}` : `Up to ${formatMoney(detail.awardCeiling)}`;
}

type SourceKey = "grants" | "funders" | "web";
type GrantsPayload = { qualified: LiveResult[]; needsVerification: LiveResult[]; excluded: { count: number; reasons: Record<string, number> }; profileGaps: string[]; searched: number; notice: string | null; provenance: { retrievedAt: string; searchTerms?: string[]; failedSearchTerms?: string[] } };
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

function GrantCard({ item, added, onAdd, onOpenStudio, verify, pipelineBusy }: { item: LiveResult; added: boolean; onAdd: (result: LiveResult) => void; onOpenStudio: (detail: GrantDetail) => void; verify?: boolean; pipelineBusy: boolean }) {
  const { detail, fit } = item;
  const [listingOpen, setListingOpen] = useState(false);
  const listingId = useId();
  const listingUrl = officialListingUrl(detail.sourceUrl);
  return <article className="live-card">
    <div className="live-card-top">
      <div className="live-card-title"><small>{detail.funder}</small><h3>{detail.title}</h3><div className="live-facts"><span>{awardRange(detail)}</span><span>{detail.deadline ? `Due ${detail.deadline} · confirm current deadline` : "No deadline published"}</span><span>{detail.number}</span></div></div>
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
      <button className="secondary-action" disabled={added || pipelineBusy} onClick={() => onAdd(item)}>{added ? <><Check size={14} /> In pipeline</> : <><Plus size={14} /> Add to pipeline</>}</button>
      <button className="secondary-action ai-action" onClick={() => onOpenStudio(detail)}><Sparkles size={14} /> Open in Grant studio</button>
      {listingUrl ? <button className="secondary-action" aria-expanded={listingOpen} aria-controls={listingOpen ? listingId : undefined} onClick={() => setListingOpen((open) => !open)}>{listingOpen ? "Close official listing" : "View official listing"}</button> : <span className="live-hint">Official listing link unavailable.</span>}
    </div>
    {listingOpen && listingUrl && <section id={listingId} className="official-listing" aria-label={`Official listing for ${detail.title}`}>
      <p className="live-hint">The listing is provided by Grants.gov. If it does not display or a feature is unavailable, <a className="live-source" href={listingUrl} target="_blank" rel="noopener noreferrer">open it on Grants.gov <ExternalLink size={13} /></a>.</p>
      <iframe title={`Grants.gov listing: ${detail.title}`} src={listingUrl} sandbox="allow-scripts allow-same-origin allow-forms allow-downloads" referrerPolicy="no-referrer" />
    </section>}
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
    <div className="live-actions"><a className="live-source" href={safeHref(item.url)} target="_blank" rel="noopener noreferrer">Open funder page <ExternalLink size={13} /></a></div>
  </article>;
}

type AnalysisState = { status: "loading" } | { status: "done"; analysis: FunderAnalysis } | { status: "error"; message: string };

const LIKELIHOOD: Record<FunderAnalysis["likelihood"], { label: string; chip: string }> = {
  high: { label: "High likelihood", chip: "eligible" },
  medium: { label: "Moderate likelihood", chip: "potentially_eligible" },
  low: { label: "Low likelihood", chip: "ineligible" },
  unknown: { label: "Needs verification", chip: "needs_verification" },
};
const PROCESS_LABEL: Record<FunderAnalysis["acceptsUnsolicited"], string> = { yes: "Accepts proposals", no: "No unsolicited requests", invite_only: "Invitation only", unknown: "Process not found" };
const DRAFT_KINDS: { kind: "loi" | "intro_email" | "call_script" | "followup"; label: string }[] = [
  { kind: "loi", label: "Letter of inquiry" },
  { kind: "intro_email", label: "Intro email" },
  { kind: "call_script", label: "Call script" },
  { kind: "followup", label: "Follow-up" },
];

function DraftPanel({ prospect, analysis, profile, query, onOpenProposal }: { prospect: FunderProspect; analysis: FunderAnalysis; profile: OrganizationContext; query: string; onOpenProposal: (draft: Omit<DraftTransfer, "userId" | "target">) => string | null }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ kind: string; title: string; text: string; questions: string[] } | null>(null);
  const [error, setError] = useState("");
  const [pkg, setPkg] = useState<{ checklist: { item: string; status: "have" | "need" | "confirm"; note: string }[]; sections: { heading: string; text: string }[]; questions: string[] } | null>(null);
  const [copied, setCopied] = useState<"package" | "draft" | null>(null);
  const [copyFailure, setCopyFailure] = useState<{ target: "package" | "draft"; text: string } | null>(null);
  const [transferError, setTransferError] = useState("");

  async function copy(text: string, target: "package" | "draft") {
    setCopied(null); setCopyFailure(null);
    try {
      await copyToClipboard(text);
      setCopied(target);
    } catch (problem) {
      console.error("Could not copy draft:", problem);
      setCopyFailure({ target, text });
    }
  }

  async function generate(kind: string) {
    setBusy(kind);
    setError("");
    setCopied(null); setCopyFailure(null);
    try {
      const { ein, name, city, state, kind: funderKind, scope, assets, revenue, taxYear } = prospect;
      const response = await fetch("/api/grants/funders/draft", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, profile, query, prospect: { ein, name, city, state, kind: funderKind, scope, assets, revenue, taxYear }, analysis: { reasoning: analysis.reasoning, granteeAlignment: analysis.granteeAlignment, approach: analysis.approach, applicationProcess: analysis.applicationProcess, focusAreas: analysis.focusAreas, typicalGrant: analysis.typicalGrant, nextDeadline: analysis.nextDeadline, contacts: analysis.contacts.map((c) => ({ name: c.name, title: c.title })), grantees: analysis.grantees.map((g) => g.name) } }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Drafting is unavailable.");
      setDraft(payload.draft);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Drafting is unavailable.");
    } finally {
      setBusy(null);
    }
  }

  async function generatePackage() {
    setBusy("package");
    setError("");
    setCopied(null); setCopyFailure(null); setTransferError("");
    try {
      const { ein, name, city, state, kind: funderKind, scope, assets, revenue, taxYear, website, why } = prospect;
      const response = await fetch("/api/grants/funders/package", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ profile, query, prospect: { ein, name, city, state, kind: funderKind, scope, assets, revenue, taxYear, website: website ?? null, why: why ?? "" }, analysis: { reasoning: analysis.reasoning, granteeAlignment: analysis.granteeAlignment, approach: analysis.approach, applicationProcess: analysis.applicationProcess, focusAreas: analysis.focusAreas, typicalGrant: analysis.typicalGrant, nextDeadline: analysis.nextDeadline, grantees: analysis.grantees.map((g) => g.name) } }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Drafting is unavailable.");
      setPkg(payload.package);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Drafting is unavailable.");
    } finally {
      setBusy(null);
    }
  }

  return <details className="live-why"><summary>Draft application materials with AI</summary>
    <p className="live-hint">Drafts use only your saved organization profile and this funder&rsquo;s verified pages. Placeholders like [ADD FIGURE] mark facts you must supply. Review everything before sending.</p>
    <div className="live-actions">{DRAFT_KINDS.map((item) => <button key={item.kind} type="button" className="secondary-action" disabled={busy !== null} onClick={() => generate(item.kind)}>{busy === item.kind ? "Drafting…" : item.label}</button>)}<button type="button" className="action-primary" disabled={busy !== null} onClick={generatePackage}>{busy === "package" ? "Preparing…" : "Full proposal + checklist"}</button></div>
    {error && <p className="ai-error" role="alert">{error}</p>}
    {pkg && <div><b>Application checklist</b>
      <ul className="live-evidence">{pkg.checklist.map((entry) => <li key={entry.item}><Check size={12} /><span><b>{entry.item}: {entry.status === "have" ? "you have this" : entry.status === "confirm" ? "confirm" : "needed"}</b> {entry.note}</span></li>)}</ul>
      {pkg.sections.map((section, index) => <div key={`${section.heading}-${index}`}><b>{section.heading}</b><textarea aria-label={section.heading} rows={7} value={section.text} onChange={(event) => { setCopied(null); setCopyFailure(null); setPkg({ ...pkg, sections: pkg.sections.map((s, i) => (i === index ? { ...s, text: event.target.value } : s)) }); }} style={{ width: "100%", margin: "4px 0 10px" }} /></div>)}
      {pkg.questions.length > 0 && <><small>Information to add before submitting:</small><ul className="live-evidence">{pkg.questions.map((q) => <li key={q}><span>{q}</span></li>)}</ul></>}
      <div className="live-actions"><button type="button" className="secondary-action" onClick={() => void copy(formatProposalSections(pkg.sections), "package")}>{copied === "package" ? "Copied" : "Copy full proposal"}</button>
      <button type="button" className="action-primary" onClick={() => {
        const text = formatProposalSections(pkg.sections);
        if (text.length > 30000) { setTransferError("The proposal exceeds the workspace limit of 30,000 characters. Shorten it before opening."); return; }
        setTransferError(onOpenProposal({ text, section: "Full proposal", funder: prospect.name, opportunity: `${prospect.name} proposal`, package: { checklist: pkg.checklist, questions: pkg.questions, sections: pkg.sections } }) ?? "");
      }}>Open in Proposal workspace</button></div>
      {transferError && <p className="ai-error" role="alert">{transferError}</p>}
      {copyFailure?.target === "package" && <div role="alert"><p>Automatic copy was blocked. Select and copy the full proposal below.</p><textarea aria-label="Full proposal for manual copy" readOnly value={copyFailure.text} onFocus={(event) => event.currentTarget.select()} rows={8} style={{ width: "100%" }} /></div>}</div>}
    {draft && <div><b>{draft.title}</b>
      <textarea aria-label={draft.title} rows={14} value={draft.text} onChange={(event) => { setCopied(null); setCopyFailure(null); setDraft({ ...draft, text: event.target.value }); }} style={{ width: "100%", marginTop: 6 }} />
      {draft.questions.length > 0 && <><small>Information to add before sending:</small><ul className="live-evidence">{draft.questions.map((q) => <li key={q}><span>{q}</span></li>)}</ul></>}
      <button type="button" className="secondary-action" onClick={() => void copy(draft.text, "draft")}>{copied === "draft" ? "Copied" : "Copy text"}</button>
      {copyFailure?.target === "draft" && <div role="alert"><p>Automatic copy was blocked. Select and copy the draft below.</p><textarea aria-label="Draft for manual copy" readOnly value={copyFailure.text} onFocus={(event) => event.currentTarget.select()} rows={8} style={{ width: "100%" }} /></div>}</div>}
  </details>;
}

function FunderCard({ prospect, state, onRetry, profile, query, onOpenProposal }: { prospect: FunderProspect; state?: AnalysisState; onRetry: () => void; profile: OrganizationContext; query: string; onOpenProposal: (draft: Omit<DraftTransfer, "userId" | "target">) => string | null }) {
  const analysis = state?.status === "done" ? state.analysis : null;
  const chip = analysis ? LIKELIHOOD[analysis.likelihood] : prospect.scope === "local" ? { label: "Local to you", chip: "eligible" } : { label: prospect.scope === "national" ? "National" : "Statewide", chip: "needs_verification" };
  return <article className="live-card funder-card">
    <div className="live-card-top">
      <div className="live-card-title"><small>{KIND_LABEL[prospect.kind]}</small><h3>{prospect.name}</h3><div className="live-facts"><span>{[prospect.city, prospect.state].filter(Boolean).join(", ") || "Location varies"}</span><span>{prospect.ein.startsWith("web-") ? "Found by AI web research" : prospect.assets !== null ? `Assets ${formatMoney(prospect.assets)}${prospect.taxYear ? ` (${prospect.taxYear})` : ""}` : "Assets not reported"}</span>{analysis && <span>{PROCESS_LABEL[analysis.acceptsUnsolicited]}</span>}</div></div>
      <span className={`eligibility-chip ${chip.chip}`}>{analysis ? `${chip.label} · ${analysis.score}` : chip.label}</span>
    </div>
    {state?.status === "loading" && <p className="live-summary"><Sparkles size={13} /> Researching this funder&rsquo;s guidelines, past grantees and contacts…</p>}
    {state?.status === "error" && <p className="ai-error" role="alert">{state.message} <button type="button" className="secondary-action" onClick={onRetry}>Retry</button></p>}
    {analysis && <>
      <p className="live-summary">{analysis.reasoning} <small className="ai-label">AI assessment based on the funder&rsquo;s pages, not a prediction of award.</small></p>
      <ul className="live-evidence">{analysis.checks.map((check) => <li key={check.label}><Check size={12} /><span><b>{check.label}: {check.status === "met" ? "good sign" : check.status === "unmet" ? "concern" : "confirm"}</b> {check.note}</span></li>)}</ul>
      {analysis.granteeAlignment && <details className="live-why" open><summary>Have they funded organizations like yours?</summary><p>{analysis.granteeAlignment}</p>
        {analysis.grantees.length > 0 && <ul className="live-evidence">{analysis.grantees.map((grantee) => <li key={grantee.name}><Check size={12} /><span><b>{grantee.name}</b> {grantee.purpose}{grantee.sourceUrl && safeHref(grantee.sourceUrl) && <> <a className="live-source" href={safeHref(grantee.sourceUrl)} target="_blank" rel="noopener noreferrer">source <ExternalLink size={11} /></a></>}</span></li>)}</ul>}</details>}
      {analysis.approach && <details className="live-why" open><summary>How to reach out</summary><p>{analysis.approach}</p>{analysis.applicationProcess && <p><b>Their process:</b> {analysis.applicationProcess}</p>}{analysis.nextDeadline && <p><b>Next deadline:</b> {analysis.nextDeadline} (confirm on their site)</p>}</details>}
      <details className="live-why" open><summary>Contacts found on the funder&rsquo;s pages <span>{analysis.contacts.length}</span></summary>
        {analysis.contacts.length === 0 ? <p>No contact person could be verified. {analysis.contactUrl ? "Use the contact page below." : "Check the funder's website."}</p> : <ul className="live-evidence">{analysis.contacts.map((contact) => <li key={`${contact.name}-${contact.email ?? ""}`}><Check size={12} /><span><b>{contact.name}</b>{contact.title ? `, ${contact.title}` : ""}{contact.email && <> · <a className="live-source" href={`mailto:${contact.email}`}>{contact.email}</a></>}{contact.phone && <> · {contact.phone}</>}{contact.sourceUrl && safeHref(contact.sourceUrl) && <> · <a className="live-source" href={safeHref(contact.sourceUrl)} target="_blank" rel="noopener noreferrer">source <ExternalLink size={11} /></a></>}</span></li>)}</ul>}
      </details>
      {analysis.concerns.length > 0 && <details className="live-why"><summary>Things to confirm</summary><ul className="live-evidence">{analysis.concerns.map((concern) => <li key={concern}><span>{concern}</span></li>)}</ul></details>}
      <DraftPanel prospect={prospect} analysis={analysis} profile={profile} query={query} onOpenProposal={onOpenProposal} />
    </>}
    <div className="live-actions">
      {analysis?.website && safeHref(analysis.website) && <a className="live-source" href={safeHref(analysis.website)} target="_blank" rel="noopener noreferrer">Funder website <ExternalLink size={13} /></a>}
      {analysis?.guidelinesUrl && safeHref(analysis.guidelinesUrl) && <a className="live-source" href={safeHref(analysis.guidelinesUrl)} target="_blank" rel="noopener noreferrer">Giving guidelines <ExternalLink size={13} /></a>}
      {analysis?.contactUrl && safeHref(analysis.contactUrl) && <a className="live-source" href={safeHref(analysis.contactUrl)} target="_blank" rel="noopener noreferrer">Contact page <ExternalLink size={13} /></a>}
      {safeHref(prospect.sourceUrl) && <a className="live-source" href={safeHref(prospect.sourceUrl)} target="_blank" rel="noopener noreferrer">{prospect.ein.startsWith("web-") ? "Funder website" : "ProPublica profile"} <ExternalLink size={13} /></a>}
      {prospect.filingUrl && safeHref(prospect.filingUrl) && <a className="live-source" href={safeHref(prospect.filingUrl)} target="_blank" rel="noopener noreferrer">Form 990 <ExternalLink size={13} /></a>}
    </div>
  </article>;
}

export type PlanCriteria = { categories: string[]; geography: string | null; fundingMin: number | null; fundingMax: number | null; deadlineDays: number | null };

export function SearchTermsSummary({ phrase, criteria, sources, searchTerms, failedSearchTerms, communityQuery, loading }: {
  phrase: string; criteria: PlanCriteria | null; sources: Record<SourceKey, boolean>;
  searchTerms: string[] | undefined; failedSearchTerms: string[]; communityQuery: string; loading: boolean;
}) {
  return <section className="live-keywords" aria-labelledby="live-keywords-heading">
    <h3 id="live-keywords-heading">Search keywords and queries</h3>
    <div><b>Search phrase</b><p>{phrase}</p></div>
    {criteria && criteria.categories.length > 0 && <div><b>Planner focus suggestions</b><p>{criteria.categories.join(" · ")}</p><small>Source requests may use only some of these suggestions.</small></div>}
    {sources.grants && <div><b>Grants.gov queries requested</b>{searchTerms ? <ul>{searchTerms.map((term) => <li key={term}>{term}{failedSearchTerms.includes(term) && <strong> — request failed</strong>}</li>)}</ul> : <p>{loading ? "Waiting for Grants.gov search details…" : "Search details were unavailable or were not recorded in this saved snapshot."}</p>}</div>}
    {(sources.funders || sources.web) && <div><b>{sources.funders && sources.web ? "Community discovery and AI web research query" : sources.funders ? "Community discovery query" : "AI web research query"}</b><p>{communityQuery}</p>{sources.funders && <small>Some community funder results use your organization profile and location rather than this query.</small>}</div>}
  </section>;
}

export default function LiveSearch({
  profile,
  pipelineIds,
  onAdd,
  onOpenStudio,
  onOpenProposal,
  initialKeyword,
  initialCriteria,
  restoredSearch,
  onSnapshot,
  pipelineBusy,
}: {
  profile: OrganizationContext;
  pipelineIds: string[];
  onAdd: (result: LiveResult) => void;
  onOpenStudio: (detail: GrantDetail) => void;
  onOpenProposal: (draft: Omit<DraftTransfer, "userId" | "target">) => string | null;
  initialKeyword?: string;
  initialCriteria?: PlanCriteria | null;
  restoredSearch: SavedSearch | null;
  onSnapshot: (snapshot: SavedSearch | null) => void;
  pipelineBusy: boolean;
}) {
  const restored = initialKeyword ? null : restoredSearch;
  const [keyword, setKeyword] = useState(initialKeyword ?? restored?.keyword ?? "");
  const [criteria, setCriteria] = useState<PlanCriteria | null>(initialCriteria ?? restored?.criteria ?? null);
  const [sources, setSources] = useState<Record<SourceKey, boolean>>(restored?.sources ?? { grants: true, funders: true, web: true });
  const [grants, setGrants] = useState<GrantsPayload | null>(restored?.grants ?? null);
  const [community, setCommunity] = useState<CommunityPayload | null>(restored?.community ?? null);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<string[]>(restored?.errors ?? []);
  const [ranFor, setRanFor] = useState(restored?.keyword ?? "");
  const [analyses, setAnalyses] = useState<Record<string, AnalysisState>>(restored?.analyses ?? {});
  const [communityQuery, setCommunityQuery] = useState(restored?.communityQuery ?? "");
  const [executed, setExecuted] = useState<{ sources: Record<SourceKey, boolean>; criteria: PlanCriteria | null } | null>(restored ? { sources: restored.sources, criteria: restored.criteria } : null);
  const [savedSearches, setSavedSearches] = useState<{ id: string; keyword: string; created_at: string }[]>([]);
  const [savedError, setSavedError] = useState("");
  const [savedMessage, setSavedMessage] = useState(restored ? "Showing a saved snapshot, not refreshed results. Check current deadlines and eligibility." : "");
  const [savedBusy, setSavedBusy] = useState(false);
  const runId = useRef(0);

  const anySource = sources.grants || sources.funders || sources.web;

  useEffect(() => () => { ++runId.current; }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/saved-searches", { cache: "no-store" }).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not load saved searches.");
      return z.object({ searches: z.array(z.object({ id: z.string().uuid(), keyword: z.string(), created_at: z.string() })) }).parse(body);
    }).then((body) => { if (active) setSavedSearches(body.searches); })
      .catch((error) => { if (active) setSavedError(error instanceof Error ? error.message : "Could not load saved searches."); });
    return () => { active = false; };
  }, []);

  async function analyzeOne(prospect: FunderProspect, term: string, token: number) {
    setAnalyses((current) => ({ ...current, [prospect.ein]: { status: "loading" } }));
    let next: AnalysisState;
    try {
      const { ein, name, city, state, kind, scope, assets, revenue, taxYear, website, why } = prospect;
      const payload = await post("/api/grants/funders/analyze", { profile, query: term, prospect: { ein, name, city, state, kind, scope, assets, revenue, taxYear, website: website ?? null, why: why ?? "" } });
      next = { status: "done", analysis: payload.analysis };
    } catch (error) {
      next = { status: "error", message: error instanceof Error ? error.message : "This funder could not be analyzed." };
    }
    if (runId.current === token) setAnalyses((current) => ({ ...current, [prospect.ein]: next }));
  }

  async function analyzeFunders(list: FunderProspect[], term: string, token: number) {
    const queue = [...list];
    await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => {
      while (queue.length && runId.current === token) await analyzeOne(queue.shift()!, term, token);
    }));
  }

  async function post(url: string, body: unknown) {
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "Search is unavailable.");
    return payload;
  }

  async function search(term: string = keyword) {
    const query = term.trim();
    onSnapshot(null);
    setLoading(true);
    setErrors([]);
    setGrants(null);
    setCommunity(null);
    setAnalyses({});
    const token = ++runId.current;
    setExecuted({ sources: { ...sources }, criteria });
    setSavedMessage("");
    const communitySources = (["funders", "web"] as const).filter((key) => sources[key]);
    const extras = criteria ? [
      criteria.categories.length ? `focus: ${criteria.categories.slice(0, 6).join(", ")}` : "",
      criteria.geography ? `location: ${criteria.geography}` : "",
      criteria.fundingMin != null || criteria.fundingMax != null ? `award $${criteria.fundingMin ?? 0}-${criteria.fundingMax ?? "any"}` : "",
      criteria.deadlineDays ? `due within ${criteria.deadlineDays} days` : "",
    ].filter(Boolean).join("; ") : "";
    const communityQuery = (extras ? `${query} (${extras})` : query).slice(0, 300).trim();
    setRanFor(query);
    setCommunityQuery(communityQuery);
    const [grantsOutcome, communityOutcome] = await Promise.allSettled([
      sources.grants ? post("/api/grants/live", { keyword: query, profile, ...(criteria ? { criteria: { categories: criteria.categories, fundingMin: criteria.fundingMin, fundingMax: criteria.fundingMax, deadlineDays: criteria.deadlineDays } } : {}) }) : Promise.resolve(null),
      communitySources.length ? post("/api/grants/community", { query: communityQuery, profile, sources: communitySources }) : Promise.resolve(null),
    ]);
    if (runId.current !== token) return;
    const problems: string[] = [];
    const grantResults: GrantsPayload | null = grantsOutcome.status === "fulfilled" ? grantsOutcome.value : null;
    if (grantsOutcome.status === "fulfilled") setGrants(grantResults); else problems.push(`Grants.gov: ${grantsOutcome.reason instanceof Error ? grantsOutcome.reason.message : "unavailable."}`);
    let communityResults: CommunityPayload | null = null;
    if (communityOutcome.status === "fulfilled") {
      const payload = communityOutcome.value as CommunityPayload | null;
      communityResults = payload;
      setCommunity(payload);
      if (payload?.errors.funders) problems.push(`Community funders: ${payload.errors.funders}`);
      if (payload?.errors.web) problems.push(`AI web research: ${payload.errors.web}`);
    } else problems.push(`Community search: ${communityOutcome.reason instanceof Error ? communityOutcome.reason.message : "unavailable."}`);
    setErrors(problems);
    setLoading(false);
    const snapshot = SavedSearchSchema.safeParse({ keyword: query, communityQuery, criteria, sources, grants: grantResults, community: communityResults, errors: problems, analyses: {} });
    if (snapshot.success) onSnapshot(snapshot.data);
    else setErrors((current) => [...current, "The search results could not be displayed in Grant discovery because their format was invalid."]);
    if (communityOutcome.status === "fulfilled") {
      const list = (communityOutcome.value as CommunityPayload | null)?.funders?.prospects ?? [];
      if (list.length) void analyzeFunders(list, communityQuery, token);
    }
  }

  async function saveSearch() {
      if (!executed || !ranFor || (!grants && !community)) return;
      setSavedBusy(true); setSavedError(""); setSavedMessage("");
      try {
        const savedAnalyses = Object.fromEntries(Object.entries(analyses).map(([id, value]) => [
          id, value.status === "loading" ? { status: "error", message: "Research was still running when this search was saved. Retry to research this funder." } : value,
        ]));
        const snapshot = SavedSearchSchema.parse({ keyword: ranFor, communityQuery, criteria: executed.criteria, sources: executed.sources, grants, community, errors, analyses: savedAnalyses });
        const response = await fetch("/api/saved-searches", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(snapshot) });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Could not save this search.");
        const record = z.object({ id: z.string().uuid(), keyword: z.string(), created_at: z.string() }).parse(body.saved);
        setSavedSearches((current) => [record, ...current]);
        onSnapshot(snapshot);
        setSavedMessage("Search snapshot saved for your organization.");
      } catch (error) {
        console.error("Save search failed:", error);
        setSavedError(error instanceof z.ZodError ? "The current results could not be validated for saving." : error instanceof Error ? error.message : "Could not save this search.");
      } finally { setSavedBusy(false); }
  }

  async function openSavedSearch(id: string) {
      onSnapshot(null);
      ++runId.current;
      setLoading(false); setSavedBusy(true); setSavedError(""); setSavedMessage("");
      try {
        const response = await fetch(`/api/saved-searches?id=${encodeURIComponent(id)}`, { cache: "no-store" });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Could not open this search.");
        const saved: SavedSearch = SavedSearchSchema.parse(body.search);
        ++runId.current;
        setKeyword(saved.keyword); setCriteria(saved.criteria); setSources(saved.sources);
        setGrants(saved.grants); setCommunity(saved.community); setAnalyses(saved.analyses);
        setErrors(saved.errors); setRanFor(saved.keyword); setCommunityQuery(saved.communityQuery);
        setExecuted({ sources: saved.sources, criteria: saved.criteria });
        onSnapshot(saved);
        setLoading(false);
        setSavedMessage("Showing a saved snapshot, not refreshed results. Check current deadlines and eligibility.");
      } catch (error) {
        console.error("Open saved search failed:", error);
        setSavedError(error instanceof Error ? error.message : "Could not open this search.");
      } finally { setSavedBusy(false); }
  }

  // Run immediately when opened from the AI search planner with its suggested keywords.
  useEffect(() => {
    if (!initialKeyword || initialKeyword.trim().length < 3) return;
    const timer = window.setTimeout(() => { void search(initialKeyword); }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ran = grants !== null || community !== null;
  const gaps = [...new Set([...(grants?.profileGaps ?? [])])];
  const web = community?.web;
  const prospects = community?.funders?.prospects ?? [];
  const qualifiedCount = (grants?.qualified.length ?? 0) + (web?.qualified.length ?? 0);
  const verifyCount = (grants?.needsVerification.length ?? 0) + (web?.needsVerification.length ?? 0);

  return <div className="live-search">
    <div className="view-summary"><div><label className="eyebrow-label">FUNDING DISCOVERY</label><h2>Find funding you qualify for</h2><p>Federal grants, local foundations and community funders, checked against your location, population served and organization profile.</p></div><span className="live-badge"><i /> LIVE DATA</span></div>
    <form className="live-search-bar" onSubmit={(event) => { event.preventDefault(); if (keyword.trim().length >= 3 && anySource) search(keyword); }}>
      <label className="search"><Search size={17} /><input aria-label="Search funding" value={keyword} onChange={(event) => { onSnapshot(null); setKeyword(event.target.value); setCriteria(null); }} placeholder="Try: youth mentoring, food security, workforce training" maxLength={200} /></label>
      <button className="action-primary" type="submit" disabled={loading || savedBusy || keyword.trim().length < 3 || !anySource}><Search size={15} />{loading ? "Searching…" : "Search"}</button>
    </form>
    <fieldset className="source-picker"><legend>Where to look</legend>{SOURCES.map((source) => <label key={source.key} className={sources[source.key] ? "on" : ""}><input type="checkbox" checked={sources[source.key]} onChange={(event) => { onSnapshot(null); setSources({ ...sources, [source.key]: event.target.checked }); }} /><span><b>{source.label}</b><small>{source.note}</small></span></label>)}</fieldset>
    {executed && ranFor && <SearchTermsSummary phrase={ranFor} criteria={executed.criteria} sources={executed.sources} searchTerms={grants?.provenance.searchTerms} failedSearchTerms={grants?.provenance.failedSearchTerms ?? []} communityQuery={communityQuery} loading={loading} />}
    <div className="live-actions"><button type="button" className="secondary-action" disabled={!ranFor || loading || savedBusy || (!grants && !community)} onClick={saveSearch}>Save search results</button>
      <button type="button" className="secondary-action" disabled={savedBusy} onClick={() => { onSnapshot(null); ++runId.current; setKeyword(""); setCriteria(null); setGrants(null); setCommunity(null); setAnalyses({}); setErrors([]); setRanFor(""); setExecuted(null); setLoading(false); setSavedMessage(""); }}>New search</button></div>
    <details className="live-why"><summary>Saved searches ({savedSearches.length})</summary><p>Shared with authorized organization members. The 100 most recent searches are shown; results are snapshots and are not automatically refreshed.</p>{savedSearches.length === 0 ? <p>No saved searches yet.</p> : <ul>{savedSearches.map((item) => <li key={item.id}>{item.keyword} · {new Date(item.created_at).toLocaleString()} <button type="button" className="secondary-action" disabled={savedBusy} onClick={() => void openSavedSearch(item.id)}>Open saved results</button></li>)}</ul>}</details>
    {savedMessage && <p role="status">{savedMessage}</p>}{savedError && <p className="ai-error" role="alert">{savedError}</p>}
    {!profile.states?.length && !profile.geography && <p className="live-hint"><Sparkles size={13} /> Add the states and areas you serve on the Organization profile page. Location and population are how opportunities you do not qualify for are filtered out.</p>}
    {errors.map((message) => <p className="ai-error" role="alert" key={message}>{message}</p>)}
    {grants?.notice && <p className="live-notice">{grants.notice}</p>}

    {ran && <p className="live-meta">Results for &ldquo;{ranFor}&rdquo; · {qualifiedCount} meet the stated criteria · {verifyCount} need a check · retrieved {formatTime(grants?.provenance.retrievedAt ?? community?.retrievedAt)}. Fit scores are not predictions of award.</p>}
    {gaps.length > 0 && <p className="live-hint"><Sparkles size={13} /> To confirm more opportunities, add to your profile: {gaps.join(", ")}.</p>}

    {grants && <>
      <h3 className="live-section">Federal opportunities you meet the criteria for <span>{grants.qualified.length}</span></h3>
      {grants.qualified.length === 0 && <div className="empty"><Search size={22} /><b>No federal listings clearly match</b><span>{grants.searched} listings were checked. This does not prove that none exist; try other keywords.</span></div>}
      <div className="live-results">{grants.qualified.map((item) => <GrantCard key={item.detail.id} item={item} added={pipelineIds.includes(item.detail.id)} onAdd={onAdd} onOpenStudio={onOpenStudio} pipelineBusy={pipelineBusy} />)}</div>
      {grants.needsVerification.length > 0 && <details className="live-collapsible"><summary>Federal opportunities to verify <span>{grants.needsVerification.length}</span></summary>
        <p className="live-hint">Nothing disqualifies you, but the listing is unclear or your profile is missing details. Confirm with the funder before applying.</p>
        <div className="live-results">{grants.needsVerification.map((item) => <GrantCard key={item.detail.id} item={item} verify added={pipelineIds.includes(item.detail.id)} onAdd={onAdd} onOpenStudio={onOpenStudio} pipelineBusy={pipelineBusy} />)}</div></details>}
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
      <h3 className="live-section">Funders that give grants near you <span>{prospects.length}</span></h3>
      <p className="live-hint">These foundations and United Ways give money to nonprofits (IRS 990 data). Most are not open applications, so each one is researched for its guidelines, past grantees and contacts, then rated on how likely it is to fund you and why. Ratings appear as the research finishes.{community.funders.statesSearched.length > 0 && ` Searched: ${community.funders.statesSearched.join(", ")}.`}</p>
      {prospects.length === 0 && <div className="empty"><Search size={22} /><b>No funder prospects found</b><span>Add the states you serve to your profile.</span></div>}
      <div className="live-results">{[...prospects].sort((a, b) => {
        const score = (p: FunderProspect) => { const s = analyses[p.ein]; return s?.status === "done" ? s.analysis.score : -1; };
        return score(b) - score(a);
      }).map((prospect) => <FunderCard key={prospect.ein} prospect={prospect} state={analyses[prospect.ein]} profile={profile} query={communityQuery} onOpenProposal={onOpenProposal} onRetry={() => void analyzeOne(prospect, communityQuery, runId.current)} />)}</div>
      {community.funders.hidden > 0 && <p className="live-hidden"><EyeOff size={13} /> {community.funders.hidden} funders hidden because their names show a population focus you do not serve.</p>}
    </>}

    <p className="demo-footnote"><LockKeyhole size={13} /> <ShieldCheck size={14} /> Sources: Grants.gov, IRS Form 990 data via ProPublica, and funder pages. Opportunities you do not qualify for are hidden. Always confirm on the official source before applying. <ArrowUpRight size={12} /></p>
  </div>;
}
