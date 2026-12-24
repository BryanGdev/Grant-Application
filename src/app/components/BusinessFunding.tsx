"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, Check, ExternalLink, EyeOff, Globe2, LockKeyhole, Plus, Search, ShieldCheck, Sparkles } from "lucide-react";
import type { OrganizationContext } from "@/lib/ai-assist";
import { BUSINESS_SECTIONS, type BusinessFundingResult, type BusinessFundingSection, type VerifiedCompany, type VerifiedGrant, type VerifiedInvestor } from "@/lib/business-funding";
import type { WebsiteAnalysis, WebsiteSuggestions } from "@/lib/business-profile";
import type { Check as CriteriaCheck } from "@/lib/criteria";
import type { PipelineItem } from "@/lib/pipeline";
import type { OrganizationProfileData } from "@/app/components/OrganizationProfile";

const CHECK_LABEL: Record<CriteriaCheck["kind"], string> = { applicant: "Applicant type", geography: "Location", population: "Population", budget: "Budget or revenue", age: "Years in operation", tax: "Tax status" };
const GRANT_TYPE: Record<VerifiedGrant["type"], string> = { grant: "Grant", business_grant: "Business grant", corporate_giving: "Corporate giving", accelerator: "Accelerator", loan: "Loan", competition: "Competition", other: "Funding program" };
const INVESTOR_TYPE: Record<VerifiedInvestor["type"], string> = { angel: "Angel investor", angel_group: "Angel group", venture_capital: "Venture capital", corporate_vc: "Corporate VC", accelerator: "Accelerator", family_office: "Family office", lender: "Lender", grantmaker: "Grantmaker", other: "Investor or funder" };

const SEARCH_TABS: { key: BusinessFundingSection; label: string; note: string }[] = [
  { key: "grants", label: "Grants & programs", note: "Federal, state, local and private funding" },
  { key: "investors", label: "Investors & funders", note: "Angels, VC, accelerators, lenders" },
  { key: "similar", label: "Similar funded companies", note: "Peers that raised funding or grants" },
];

const SUGGESTION_ROWS: { key: "legalName" | "operatingName" | "industry" | "businessStage" | "businessModel" | "mission" | "programs" | "populations" | "geography" | "founded" | "employees" | "annualRevenue"; label: string }[] = [
  { key: "operatingName", label: "Business name" },
  { key: "legalName", label: "Legal name" },
  { key: "industry", label: "Industry" },
  { key: "businessStage", label: "Stage" },
  { key: "businessModel", label: "Business model" },
  { key: "mission", label: "What the business does" },
  { key: "programs", label: "Products and services" },
  { key: "populations", label: "Customers and markets" },
  { key: "geography", label: "Location" },
  { key: "founded", label: "Founded" },
  { key: "employees", label: "Employees" },
  { key: "annualRevenue", label: "Annual revenue" },
];

function trackId(url: string, suffix = "") {
  return `funding:${url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "").toLowerCase()}${suffix}`;
}

function isoDate(value: string | null): string | null {
  return value?.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
}

function formatTime(iso?: string) {
  return iso ? new Date(iso).toLocaleString() : "";
}

function EvidenceChecks({ checks }: { checks: CriteriaCheck[] }) {
  const shown = checks.filter((check) => check.status !== "unknown" || check.needs === "profile");
  if (!shown.length) return null;
  return <ul className="live-evidence">{shown.map((check, index) => <li key={`${check.kind}-${index}`}><Check size={12} /><span><b>{CHECK_LABEL[check.kind]}: {check.status === "met" ? "meets" : check.status === "unmet" ? "does not meet" : "confirm"}</b> {check.detail}{check.quote && <q> {check.quote.slice(0, 220)}</q>}</span></li>)}</ul>;
}

function GrantCard({ item, added, onTrack }: { item: VerifiedGrant; added: boolean; onTrack: (item: VerifiedGrant) => void }) {
  const verified = item.qualification.status === "qualified" && item.relevance === "strong";
  return <article className="live-card">
    <div className="live-card-top">
      <div className="live-card-title">
        <small>{item.funder} · {GRANT_TYPE[item.type]}</small>
        <h3>{item.name}</h3>
        <div className="live-facts">
          <span>{item.reportedDeadline ? `Reported deadline: ${item.reportedDeadline}` : "No deadline found"}</span>
          {item.reportedAmount && <span>Reported amount: {item.reportedAmount}</span>}
          <span>Page checked {new Date(item.fetchedAt).toLocaleDateString()}</span>
        </div>
      </div>
      <span className={`eligibility-chip ${verified ? "eligible" : "needs_verification"}`}>{verified ? "Meets stated criteria" : "Needs verification"}</span>
    </div>
    <p className="live-summary">{item.aiSummary || item.pageTitle} <small className="ai-label">AI summary, not verified.</small></p>
    <details className="live-why"><summary>Why this is shown</summary>
      <EvidenceChecks checks={item.qualification.checks} />
      {item.matchedTerms.length > 0 && <p className="live-hint">Profile terms found on the page: {item.matchedTerms.slice(0, 8).join(", ")}.</p>}
    </details>
    <div className="live-actions">
      <button className="secondary-action" disabled={added} onClick={() => onTrack(item)}>{added ? <><Check size={14} /> Tracked</> : <><Plus size={14} /> Track in pipeline</>}</button>
      <a className="live-source" href={item.url} target="_blank" rel="noopener noreferrer">Open funder page <ExternalLink size={13} /></a>
    </div>
  </article>;
}

function InvestorCard({ item, added, onTrack }: { item: VerifiedInvestor; added: boolean; onTrack: (item: VerifiedInvestor) => void }) {
  const strong = item.relevance === "strong";
  return <article className="live-card">
    <div className="live-card-top">
      <div className="live-card-title">
        <small>{INVESTOR_TYPE[item.type]}{item.firm && item.firm !== item.name ? ` · ${item.firm}` : ""}</small>
        <h3>{item.name}</h3>
        <div className="live-facts">
          {item.focus && <span>Focus: {item.focus}</span>}
          {item.stage && <span>Stage: {item.stage}</span>}
          {item.checkSize && <span>Check size (reported): {item.checkSize}</span>}
          {item.location && <span>{item.location}</span>}
        </div>
      </div>
      <span className={`eligibility-chip ${strong ? "eligible" : "needs_verification"}`}>{strong ? "Strong profile fit" : "Review fit"}</span>
    </div>
    {(item.aiSummary || item.portfolioFit) && <p className="live-summary">{item.portfolioFit || item.aiSummary} <small className="ai-label">AI summary, not verified.</small></p>}
    {item.matchedTerms.length > 0 && <p className="live-hint">Profile terms found on the page: {item.matchedTerms.slice(0, 8).join(", ")}.</p>}
    {item.pageQuote && <details className="live-why"><summary>Text from the investor page</summary><p className="live-summary">&ldquo;{item.pageQuote}&rdquo;</p></details>}
    <div className="live-actions">
      <button className="secondary-action" disabled={added} onClick={() => onTrack(item)}>{added ? <><Check size={14} /> Tracked</> : <><Plus size={14} /> Track in pipeline</>}</button>
      <a className="live-source" href={item.url} target="_blank" rel="noopener noreferrer">Open investor page <ExternalLink size={13} /></a>
    </div>
  </article>;
}

function CompanyCard({ item }: { item: VerifiedCompany }) {
  return <article className="live-card">
    <div className="live-card-top">
      <div className="live-card-title">
        <small>{[item.industry, item.stage].filter(Boolean).join(" · ") || "Similar company"}</small>
        <h3>{item.name}</h3>
        <div className="live-facts">
          <span>{item.roundType || "Funding"} {item.amountRaised ? `· ${item.amountRaised}` : ""}</span>
          {item.announced && <span>Announced: {item.announced}</span>}
          {item.investors.length > 0 && <span>Investors: {item.investors.slice(0, 5).join(", ")}</span>}
        </div>
      </div>
      <span className={`eligibility-chip ${item.relevance === "strong" ? "eligible" : "needs_verification"}`}>{item.relevance === "strong" ? "Similar profile" : "Review fit"}</span>
    </div>
    {item.aiSummary && <p className="live-summary">{item.aiSummary} <small className="ai-label">AI summary, not verified.</small></p>}
    {item.pageQuote && <details className="live-why"><summary>Text from the company page</summary><p className="live-summary">&ldquo;{item.pageQuote}&rdquo;</p></details>}
    <div className="live-actions"><a className="live-source" href={item.url} target="_blank" rel="noopener noreferrer">Open source page <ExternalLink size={13} /></a></div>
  </article>;
}

function rejectSummary(count: number, reasons: Record<string, number>) {
  if (!count) return null;
  return `${count} item(s) left out: ${Object.entries(reasons).map(([reason, n]) => `${n} ${reason}`).join(", ")}.`;
}

export default function BusinessFunding({
  profile,
  aiProfile,
  canEditProfile,
  pipelineIds,
  onApplySuggestions,
  onTrack,
}: {
  profile: OrganizationProfileData;
  aiProfile: OrganizationContext;
  canEditProfile: boolean;
  pipelineIds: string[];
  onApplySuggestions: (patch: Partial<OrganizationProfileData>) => void;
  onTrack: (item: PipelineItem) => void;
}) {
  const [website, setWebsite] = useState(profile.website);
  const [kind, setKind] = useState<"business" | "nonprofit">(profile.entityKind || "business");
  const [query, setQuery] = useState("");
  const [sections, setSections] = useState<Record<BusinessFundingSection, boolean>>({ grants: true, investors: true, similar: true });
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState("");
  const [websiteResult, setWebsiteResult] = useState<WebsiteAnalysis | null>(null);
  const [applied, setApplied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<BusinessFundingResult | null>(null);

  const activeSections = BUSINESS_SECTIONS.filter((key) => sections[key]);

  // For the search only, fill empty profile fields from the website suggestions. Nothing on the profile changes until the user applies it.
  const effectiveProfile = useMemo<OrganizationContext>(() => {
    const suggestion = websiteResult?.suggestions;
    const merged: OrganizationContext = {
      ...aiProfile,
      entityKind: aiProfile.entityKind || kind,
      website: website.trim() || aiProfile.website,
    };
    if (!suggestion) return merged;
    const fill = (current: string, next: string) => current.trim() || next;
    return {
      ...merged,
      legalName: fill(merged.legalName, suggestion.legalName),
      operatingName: fill(merged.operatingName, suggestion.operatingName),
      industry: fill(merged.industry, suggestion.industry),
      businessStage: fill(merged.businessStage, suggestion.businessStage),
      businessModel: fill(merged.businessModel, suggestion.businessModel),
      mission: fill(merged.mission, suggestion.mission),
      programs: fill(merged.programs, suggestion.programs),
      populations: fill(merged.populations, suggestion.populations),
      geography: fill(merged.geography, suggestion.geography),
      founded: fill(merged.founded, suggestion.founded),
      employees: fill(merged.employees, suggestion.employees),
      annualRevenue: fill(merged.annualRevenue, suggestion.annualRevenue),
    };
  }, [aiProfile, websiteResult, website, kind]);

  async function analyzeWebsite() {
    setAnalyzing(true);
    setAnalyzeError("");
    setWebsiteResult(null);
    setApplied(false);
    try {
      const response = await fetch("/api/business/website", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: website.trim() }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "The website could not be analyzed.");
      setWebsiteResult(payload);
    } catch (caught) {
      setAnalyzeError(caught instanceof Error ? caught.message : "The website could not be analyzed.");
    } finally {
      setAnalyzing(false);
    }
  }

  function applySuggestions() {
    if (!websiteResult || !canEditProfile) return;
    const suggestion: WebsiteSuggestions = websiteResult.suggestions;
    const patch: Partial<OrganizationProfileData> = {};
    if (!profile.entityKind) patch.entityKind = kind;
    if (!profile.website.trim()) patch.website = website.trim();
    for (const row of SUGGESTION_ROWS) {
      const value = suggestion[row.key];
      if (value && !String(profile[row.key] ?? "").trim()) patch[row.key] = value;
    }
    onApplySuggestions(patch);
    setApplied(true);
  }

  async function runSearch() {
    if (!activeSections.length) return;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch("/api/business/funding", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profile: effectiveProfile, query, sections: activeSections }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Funding research is unavailable.");
      setResult(payload);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Funding research is unavailable.");
    } finally {
      setLoading(false);
    }
  }

  function trackGrant(item: VerifiedGrant) {
    onTrack({
      id: trackId(item.url), title: item.name, funder: item.funder, source: "AI grant research", sourceUrl: item.url,
      deadline: isoDate(item.reportedDeadline), stage: "prospect", requestedAmount: null, awardedAmount: null,
      evidence: "", fitScore: null, addedAt: new Date().toISOString().slice(0, 10),
    });
  }

  function trackInvestor(item: VerifiedInvestor) {
    onTrack({
      id: trackId(item.url, `:${item.name}`), title: `Investor: ${item.name}`,
      funder: `${INVESTOR_TYPE[item.type]}${item.firm && item.firm !== item.name ? ` · ${item.firm}` : ""}`,
      source: "AI investor research", sourceUrl: item.url, deadline: null, stage: "prospect",
      requestedAmount: null, awardedAmount: null, evidence: "", fitScore: null, addedAt: new Date().toISOString().slice(0, 10),
    });
  }

  const suggestions = websiteResult?.suggestions;
  const suggestionRows = suggestions ? SUGGESTION_ROWS.filter((row) => suggestions[row.key]) : [];
  const grants = result?.grants;
  const investors = result?.investors;
  const similar = result?.similarCompanies;

  return <div className="live-search">
    <div className="view-summary">
      <div>
        <label className="eyebrow-label">FUNDING SEARCH</label>
        <h2>Find funding from your website</h2>
        <p>Paste your website. AI agents search grants, investors and similar funded companies, then check each result against your profile.</p>
      </div>
      <span className="live-badge"><i /> LIVE RESEARCH</span>
    </div>

    <section className="ai-search-panel">
      <div className="ai-search-heading"><span><Globe2 size={16} /><b>Step 1 · Your website</b></span><small>Public page text is read once · AI provider required</small></div>
      <form className="live-search-bar" onSubmit={(event) => { event.preventDefault(); if (website.trim().length >= 8 && !analyzing) analyzeWebsite(); }}>
        <label className="search"><Search size={17} /><input aria-label="Business website URL" type="url" value={website} onChange={(event) => { setWebsite(event.target.value); setApplied(false); }} placeholder="https://yourbusiness.com" maxLength={600} /></label>
        <label className="filter"><select aria-label="This website belongs to" value={kind} onChange={(event) => setKind(event.target.value as "business" | "nonprofit")}><option value="business">A business</option><option value="nonprofit">A nonprofit</option></select></label>
        <button className="action-primary" type="submit" disabled={analyzing || website.trim().length < 8}><Sparkles size={15} />{analyzing ? "Reading website…" : "Analyze website"}</button>
      </form>
      {analyzeError && <p className="ai-error" role="alert">{analyzeError}</p>}
      {websiteResult && suggestions && <div className="search-plan">
        <div className="search-plan-top">
          <div><b>Suggested profile from {websiteResult.pageTitle || websiteResult.sourceUrl}</b><small>Extracted by AI from the page text. Confirm every detail before using it.</small></div>
          <div className="live-actions">
            <button className="secondary-action" disabled={applied || !canEditProfile} title={canEditProfile ? undefined : "Your administrator has turned off profile editing."} onClick={applySuggestions}>{applied ? <><Check size={14} /> Applied to empty fields</> : <>Apply to profile</>}</button>
            <a className="live-source" href={websiteResult.sourceUrl} target="_blank" rel="noopener noreferrer">Open page <ExternalLink size={13} /></a>
          </div>
        </div>
        {suggestionRows.length > 0 && <div className="search-criteria">{suggestionRows.map((row) => <span key={row.key}><b>{row.label}</b>{suggestions[row.key]}</span>)}</div>}
        {suggestions.summary && <p>{suggestions.summary}</p>}
        {suggestions.uncertainties.length > 0 && <small className="search-uncertainty">Confirm: {suggestions.uncertainties.join(" · ")}</small>}
        <div className="demo-only-note">Suggestions fill empty profile fields only. Edit them on the Organization profile page. The search below uses them for this request even before you apply them.</div>
      </div>}
      {!websiteResult && <p className="live-hint"><Sparkles size={13} /> You can also search without a website. Results are better when your profile has your industry, location, stage and funding needs.</p>}
    </section>

    <section className="ai-search-panel">
      <div className="ai-search-heading"><span><Sparkles size={16} /><b>Step 2 · Funding agents</b></span><small>Every result must come from a cited page that was opened and checked</small></div>
      <div className="ai-search-controls">
        <textarea aria-label="Describe what you are raising for" rows={2} maxLength={1000} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="What are you raising for? For example: seed round for a fintech app in Kentucky, or equipment for a second location." />
        <button className="action-primary" onClick={runSearch} disabled={loading || !activeSections.length}><Search size={15} />{loading ? "Researching…" : "Find funding"}</button>
      </div>
      <fieldset className="source-picker"><legend>What to search for</legend>{SEARCH_TABS.map((tab) => <label key={tab.key} className={sections[tab.key] ? "on" : ""}><input type="checkbox" checked={sections[tab.key]} onChange={(event) => setSections({ ...sections, [tab.key]: event.target.checked })} /><span><b>{tab.label}</b><small>{tab.note}</small></span></label>)}</fieldset>
      {error && <p className="ai-error" role="alert">{error}</p>}
    </section>

    {result && <p className="live-meta">Research finished {formatTime(result.retrievedAt)} · {grants?.qualified.length ?? 0} grants meet stated criteria · {investors?.matched.length ?? 0} investors with strong profile fit · {similar?.matched.length ?? 0} similar funded companies. AI-found leads are not verified facts.</p>}

    {result && grants && result.sections.includes("grants") && <>
      <h3 className="live-section">Grants you appear to qualify for <span>{grants.qualified.length}</span></h3>
      <p className="live-hint">Eligibility is decided by code from the text on the funder page, not by the AI. The AI only finds candidate pages.</p>
      {grants.qualified.length === 0 && <div className="empty"><Search size={22} /><b>No grants clearly match</b><span>{grants.candidatesFound} candidates were examined. This does not prove that none exist; add profile details or try another focus.</span></div>}
      <div className="live-results">{grants.qualified.map((item) => <GrantCard key={item.url} item={item} added={pipelineIds.includes(trackId(item.url))} onTrack={trackGrant} />)}</div>
      {grants.needsVerification.length > 0 && <details className="live-collapsible"><summary>Grants to verify <span>{grants.needsVerification.length}</span></summary>
        <p className="live-hint">Nothing disqualifies you, but the page is unclear or your profile is missing details. Confirm with the funder before applying.</p>
        <div className="live-results">{grants.needsVerification.map((item) => <GrantCard key={item.url} item={item} added={pipelineIds.includes(trackId(item.url))} onTrack={trackGrant} />)}</div>
      </details>}
      {grants.excluded.count > 0 && <p className="live-hidden"><EyeOff size={13} /> {grants.excluded.count} grant(s) not shown because your profile does not meet their stated rules: {Object.entries(grants.excluded.reasons).map(([reason, n]) => `${n} ${reason}`).join(", ")}. Titles are hidden on purpose.</p>}
      {rejectSummary(grants.rejected.count, grants.rejected.reasons) && <p className="live-hidden"><EyeOff size={13} /> {rejectSummary(grants.rejected.count, grants.rejected.reasons)}</p>}
    </>}

    {result && investors && result.sections.includes("investors") && <>
      <h3 className="live-section">Investors and funders to approach <span>{investors.matched.length}</span></h3>
      <p className="live-hint">Ranked by fit with your industry, stage and profile. Check size and focus are reported by AI from public pages; confirm them before outreach.</p>
      {investors.matched.length === 0 && <div className="empty"><Search size={22} /><b>No investors with a strong profile fit yet</b><span>{investors.candidatesFound} candidates were examined. Add industry and stage to your profile, or review the leads below.</span></div>}
      <div className="live-results">{investors.matched.map((item) => <InvestorCard key={`${item.url}-${item.name}`} item={item} added={pipelineIds.includes(trackId(item.url, `:${item.name}`))} onTrack={trackInvestor} />)}</div>
      {investors.needsVerification.length > 0 && <details className="live-collapsible"><summary>Investor leads to review <span>{investors.needsVerification.length}</span></summary>
        <p className="live-hint">The page was found and checked, but it has little overlap with your profile yet. Read their focus before contacting them.</p>
        <div className="live-results">{investors.needsVerification.map((item) => <InvestorCard key={`${item.url}-${item.name}`} item={item} added={pipelineIds.includes(trackId(item.url, `:${item.name}`))} onTrack={trackInvestor} />)}</div>
      </details>}
      {rejectSummary(investors.rejected.count, investors.rejected.reasons) && <p className="live-hidden"><EyeOff size={13} /> {rejectSummary(investors.rejected.count, investors.rejected.reasons)}</p>}
    </>}

    {result && similar && result.sections.includes("similar") && <>
      <h3 className="live-section">Similar companies that were funded <span>{similar.matched.length}</span></h3>
      <p className="live-hint">Use these peers to learn which funders back businesses like yours. Amounts, rounds and investors are AI-reported; confirm them on the source page.</p>
      {similar.matched.length === 0 && <div className="empty"><Search size={22} /><b>No similar funded companies found yet</b><span>{similar.candidatesFound} candidates were examined. Add industry and stage to your profile, or review the leads below.</span></div>}
      <div className="live-results">{similar.matched.map((item) => <CompanyCard key={item.url} item={item} />)}</div>
      {similar.needsVerification.length > 0 && <details className="live-collapsible"><summary>Similar company leads to review <span>{similar.needsVerification.length}</span></summary>
        <div className="live-results">{similar.needsVerification.map((item) => <CompanyCard key={item.url} item={item} />)}</div>
      </details>}
      {rejectSummary(similar.rejected.count, similar.rejected.reasons) && <p className="live-hidden"><EyeOff size={13} /> {rejectSummary(similar.rejected.count, similar.rejected.reasons)}</p>}
    </>}

    <p className="demo-footnote"><LockKeyhole size={13} /> <ShieldCheck size={14} /> AI agents find candidate pages from live web search. Each page is opened and checked for the name and profile fit. Eligibility for grants is decided from page text by code. Always confirm deadlines, amounts and terms on the official source. <ArrowUpRight size={12} /></p>
  </div>;
}
