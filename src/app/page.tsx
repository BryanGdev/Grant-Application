"use client";

import { useMemo, useRef, useState } from "react";
import { Activity, ArrowUpRight, Bell, Building2, CalendarDays, Check, ChevronDown, Clock3, Download, FileCheck2, FileText, Filter, Gauge, Globe2, LayoutDashboard, LockKeyhole, Menu, Plus, Search, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, Users, X } from "lucide-react";
import OrganizationProfile, { emptyOrganizationProfile, type OrganizationProfileData } from "@/app/components/OrganizationProfile";
import LiveSearch, { type LiveResult } from "@/app/components/LiveSearch";
import GrantStudio, { emptyStudioSession, sessionFromGrant, type StudioSession } from "@/app/components/GrantStudio";
import PipelineBoard from "@/app/components/PipelineBoard";
import type { GrantDetail } from "@/lib/grants-gov";
import type { PipelineItem } from "@/lib/pipeline";

const grants = [
  { id: "HHS-2026-YOUTH", funder: "U.S. Department of Health & Human Services", title: "Youth Mentoring and Community Resilience", category: "Youth development", amount: "$75k – $250k", deadline: "Nov 18, 2026", days: 22, score: 94, eligibility: "Needs verification", description: "Supports community-based mentoring programs that strengthen social and emotional wellbeing for underserved youth.", location: "National · US territories", evidence: ["Youth programming aligns", "Service population aligns", "Requested range fits"], missing: "Confirm federal applicant registration and current SAM.gov status.", initials: "HHS", tone: "coral" },
  { id: "KFF-2026-COMMUNITY", funder: "Kentucky Foundation for Women", title: "Community Leadership & Organizing Fund", category: "Community services", amount: "$10k – $50k", deadline: "Dec 02, 2026", days: 36, score: 87, eligibility: "Potentially eligible", description: "Project grants for grassroots organizations advancing community-led change across Kentucky.", location: "Kentucky", evidence: ["Kentucky service area", "Community-led approach", "Program expansion fit"], missing: "Confirm the funder's current nonprofit eligibility requirements.", initials: "KFW", tone: "green" },
  { id: "WTG-2026-FAMILIES", funder: "William T. Grant Foundation", title: "Research-Practice Partnerships", category: "Research & evaluation", amount: "$25k – $100k", deadline: "Jan 14, 2027", days: 79, score: 72, eligibility: "Needs verification", description: "Supports partnerships between researchers and practitioners to improve outcomes for young people.", location: "United States", evidence: ["Youth outcomes focus", "Evaluation capacity identified"], missing: "A qualified research partner is required but not yet listed in the profile.", initials: "WTG", tone: "blue" },
];
const nav = [{ name: "Overview", icon: LayoutDashboard }, { name: "Grant discovery", icon: Search }, { name: "Live search", icon: Globe2 }, { name: "Opportunity pipeline", icon: Activity }, { name: "Grant studio", icon: Sparkles }, { name: "Proposal workspace", icon: FileText }, { name: "Submission tracker", icon: FileCheck2 }, { name: "Funding calendar", icon: CalendarDays }];

function Score({ value }: { value: number }) {
  return <div className="score-ring" style={{ "--score": `${value * 3.6}deg` } as React.CSSProperties}><strong>{value}</strong><small>match</small></div>;
}

const pipelineItems = [
  { grant: grants[0], stage: "Opportunity approved", owner: "Alex Morgan", due: "Nov 18, 2026", progress: 36 },
  { grant: grants[1], stage: "Requirements gathering", owner: "Jordan Lee", due: "Dec 02, 2026", progress: 18 },
  { grant: grants[2], stage: "Internal review", owner: "Sam Rivera", due: "Jan 14, 2027", progress: 78 },
];

function OverviewView({ goTo }: { goTo: (view: string) => void }) {
  return <>
    <div className="overview-intro"><div><label className="eyebrow-label">TUESDAY, OCTOBER 27, 2026</label><h2>Good morning, Alex</h2><p>Here’s the funding work that needs your attention.</p></div><button className="action-primary" onClick={() => goTo("Grant discovery")}><Search size={16} /> Find opportunities</button></div>
    <div className="metrics"><article><label>New opportunities<Search size={16} /></label><strong>24</strong><small className="up">↑ 18% <span>vs. last month</span></small></article><article><label>Ready to review<FileCheck2 size={16} /></label><strong>8</strong><small>Across 3 programs</small></article><article><label>Potential funding<Gauge size={16} /></label><strong>$485k</strong><small>Estimated · not awarded</small></article><article><label>Next deadline<CalendarDays size={16} /></label><strong>22 <em>days</em></strong><small>Youth Resilience · Nov 18</small></article></div>
    <div className="overview-grid"><section className="surface"><div className="surface-heading"><div><h3>Active grant work</h3><p>3 projects moving through your pipeline</p></div><button className="inline-link" onClick={() => goTo("Opportunity pipeline")}>View pipeline <ArrowUpRight size={14} /></button></div>{pipelineItems.slice(0, 2).map((item) => <div className="compact-project" key={item.grant.id}><div className={`funder ${item.grant.tone}`}>{item.grant.initials}</div><div><b>{item.grant.title}</b><span>{item.stage} · {item.due}</span></div><button aria-label={`Open ${item.grant.title}`} onClick={() => goTo("Opportunity pipeline")}><ArrowUpRight size={15} /></button></div>)}</section><section className="surface attention"><div className="surface-heading"><div><h3>Coming up</h3><p>Keep these dates on your radar</p></div><CalendarDays size={17} /></div><div className="attention-row"><b className="date-tile"><small>NOV</small>18</b><span><strong>HHS Youth Resilience</strong><small>Application deadline · 22 days</small></span></div><div className="attention-row"><b className="date-tile"><small>NOV</small>04</b><span><strong>Executive review</strong><small>Riverbend youth program proposal</small></span></div></section></div>
    <section className="surface recommendation"><div className="recommendation-icon"><Sparkles size={17} /></div><div><span>RECOMMENDED NEXT STEP</span><h3>Confirm your federal registration status</h3><p>This is the main eligibility item to resolve before starting the HHS opportunity.</p></div><button onClick={() => goTo("Grant discovery")}>Review opportunity <ArrowUpRight size={14} /></button></section>
  </>;
}

type AiOrganizationProfile = Pick<OrganizationProfileData, "legalName" | "operatingName" | "organizationType" | "taxStatus" | "mission" | "vision" | "programs" | "populations" | "geography" | "annualBudget" | "founded" | "employees" | "volunteers" | "fundingRange" | "fundingNeeds" | "states" | "localAreas" | "serviceScope" | "populationGroups" | "faithBased">;

function ProposalView({ profile }: { profile: AiOrganizationProfile }) {
  const [section, setSection] = useState("Project narrative");
  const [draft, setDraft] = useState("Riverbend Youth will expand community-based mentoring for young people in underserved Kentucky communities. The program pairs trained adult mentors with youth for consistent, relationship-centered support.\n\nOur team will confirm the number of participants, staffing plan, and outcome measures before this narrative is approved.");
  const [saved, setSaved] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [reviewRequested, setReviewRequested] = useState(false);
  const [versions, setVersions] = useState<string[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiResult, setAiResult] = useState<{ draft: string; factReferences: string[]; questions: string[]; notes: string[] } | null>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const sections = ["Project narrative", "Statement of need", "Goals & outcomes", "Implementation plan", "Evaluation", "Budget narrative"];
  function formatSelection(marker: "**" | "*" | "- ") {
    const textarea = editor.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selectedText = draft.slice(start, end) || "text";
    const replacement = marker === "- " ? selectedText.split("\n").map((line) => `${marker}${line}`).join("\n") : `${marker}${selectedText}${marker}`;
    setDraft(`${draft.slice(0, start)}${replacement}${draft.slice(end)}`);
    setSaved(false);
    setReviewRequested(false);
  }
  function saveDraft() {
    setVersions((current) => [draft, ...current]);
    setSaved(true);
  }
  async function requestAiDraft(mode: "draft" | "revise") {
    setAiLoading(true);
    setAiError("");
    setAiResult(null);
    try {
      const response = await fetch("/api/ai/assist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "proposal", mode, section, currentDraft: draft, instruction: mode === "revise" ? "Improve clarity and alignment without adding unsupported facts." : "Create a first draft for this section using supplied profile facts only." , profile }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "AI assistance could not complete this request.");
      setAiResult(payload.result);
    } catch (error) {
      setAiError(error instanceof Error ? error.message : "AI assistance is unavailable.");
    } finally {
      setAiLoading(false);
    }
  }
  return <>
    <div className="view-summary"><div><label className="eyebrow-label">PROPOSAL WORKSPACE</label><h2>Youth Resilience proposal</h2><p>HHS · Youth Mentoring and Community Resilience</p></div><span className="draft-status"><i /> DEMO DRAFT · V1</span></div>
    <div className="proposal-layout"><aside className="proposal-sections"><label>APPLICATION SECTIONS</label>{sections.map((item, index) => <button key={item} className={section === item ? "selected" : ""} onClick={() => { setSection(item); setSaved(false); setReviewRequested(false); setAiResult(null); }}><span className={`section-indicator ${index < 2 ? "done" : ""}`}>{index < 2 ? <Check size={12} /> : index + 1}</span>{item}{item === "Budget narrative" && <small>Needs input</small>}</button>)}<div className="facts-note"><ShieldCheck size={15} /><span><b>Profile context</b><small>{profile.mission ? "Mission and entered profile facts included" : "Add profile details for better assistance"}</small></span></div></aside><section className="editor-area"><div className="editor-top"><div><span>SECTION {sections.indexOf(section) + 1} OF 06</span><b>{section}</b></div><div className="editor-top-actions"><button className="secondary-action ai-action" disabled={aiLoading} onClick={() => requestAiDraft(draft.trim() ? "revise" : "draft")}><Sparkles size={14} />{aiLoading ? "Working…" : draft.trim() ? "Revise with AI" : "Draft with AI"}</button><button className="secondary-action" onClick={saveDraft}><Check size={15} />{saved ? "Saved in demo" : "Save draft"}</button></div></div><div className="editor-toolbar"><button aria-label="Bold selected text" onClick={() => formatSelection("**")}><b>B</b></button><button aria-label="Italicize selected text" onClick={() => formatSelection("*")}><i>I</i></button><button aria-label="Format selection as list" onClick={() => formatSelection("- ")}>List</button><span /><button onClick={() => setHistoryOpen(true)}><Clock3 size={15} />Version history</button></div><textarea ref={editor} aria-label={`${section} draft`} value={draft} onChange={(event) => { setDraft(event.target.value); setSaved(false); setReviewRequested(false); }} /><div className="editor-meta"><span>{draft.trim().split(/\s+/).filter(Boolean).length} words · Suggested limit 500</span><span><ShieldCheck size={13} /> Unverified claims flagged for review</span></div>{aiError && <div className="ai-error" role="alert">{aiError}</div>}{aiResult && <div className="ai-result"><div className="ai-result-title"><span><Sparkles size={14} /><b>AI suggestion</b></span><small>Review before use · not saved</small></div><div className="ai-generated-text">{aiResult.draft}</div><div className="ai-result-meta"><div><b>Profile facts referenced</b>{aiResult.factReferences.length ? aiResult.factReferences.map((fact) => <span key={fact}>• {fact}</span>) : <span>None cited</span>}</div><div><b>Questions to resolve</b>{aiResult.questions.length ? aiResult.questions.map((question) => <span key={question}>• {question}</span>) : <span>No questions returned</span>}</div>{aiResult.notes.map((note) => <span className="ai-note" key={note}>{note}</span>)}</div><div className="ai-result-actions"><button className="secondary-action" onClick={() => setAiResult(null)}>Dismiss</button><button className="action-primary" onClick={() => { setDraft(aiResult.draft); setSaved(false); setReviewRequested(false); setAiResult(null); }}>Insert into draft</button></div></div>}<div className="claim-warning"><LockKeyhole size={15} /><span><b>Needs your input</b><small>Confirm participant count, staffing commitments, and outcome targets before this section can be approved.</small></span><button onClick={() => setReviewRequested((current) => !current)}>{reviewRequested ? "Questions noted" : "Resolve items"}</button></div><div className="editor-bottom"><span>{reviewRequested ? "Questions flagged for your team · demo only" : "Session-only draft · Demo workspace"}</span><button className="action-primary" onClick={() => setReviewRequested(true)}><FileCheck2 size={15} />{reviewRequested ? "Review requested" : "Request review"}</button></div></section></div>
    {historyOpen && <div className="modal-backdrop" onClick={() => setHistoryOpen(false)}><section className="version-modal" role="dialog" aria-modal="true" aria-label="Draft history" onClick={(event) => event.stopPropagation()}><div><span><b>Draft history</b><small>Versions exist only in this browser session.</small></span><button className="icon" aria-label="Close history" onClick={() => setHistoryOpen(false)}><X size={17} /></button></div>{versions.length ? versions.map((text, index) => <button className="version-entry" key={`${index}-${text.slice(0, 12)}`} onClick={() => { setDraft(text); setHistoryOpen(false); setSaved(false); }}><b>Version {versions.length - index}</b><small>{text.slice(0, 110)}{text.length > 110 ? "…" : ""}</small></button>) : <p className="version-empty">No saved versions in this session.</p>}</section></div>}
  </>;
}

function SubmissionView() {
  const [activeTab, setActiveTab] = useState("All applications");
  const [packageReady, setPackageReady] = useState(false);
  const [receiptNote, setReceiptNote] = useState("");
  const [receiptInput, setReceiptInput] = useState("");
  const [receiptOpen, setReceiptOpen] = useState(false);
  function exportDemoList() {
    const data = 'Opportunity,Funder,Status,Deadline\r\n"Youth Mentoring and Community Resilience","U.S. Department of Health & Human Services","Preparing package","Nov 18, 2026"\r\n"Community Leadership & Organizing Fund","Kentucky Foundation for Women","Submitted · confirmation pending","Dec 02, 2026"';
    const url = URL.createObjectURL(new Blob([data], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "goodgrant-demo-submissions.csv";
    link.click();
    URL.revokeObjectURL(url);
  }
  return <>
    <div className="view-summary"><div><label className="eyebrow-label">APPLICATION STATUS</label><h2>Submission tracker</h2><p>Submission status is shown separately from package preparation and confirmation.</p></div><button className="secondary-action" onClick={exportDemoList}><Download size={15} /> Export demo list</button></div>
    <div className="tracker-stats"><article><span>In preparation</span><b>2</b><small>Not submitted</small></article><article><span>Submitted</span><b>1</b><small>Awaiting external receipt</small></article><article><span>Confirmed</span><b>0</b><small>No confirmations recorded</small></article><article><span>Awards</span><b>$0</b><small>Verified awards only</small></article></div>
    <div className="tabs">{["All applications", "Preparing", "Submitted", "Confirmed"].map((tab) => <button className={activeTab === tab ? "active" : ""} key={tab} onClick={() => setActiveTab(tab)}>{tab}</button>)}</div>
    <section className="surface submission-list">{(activeTab === "All applications" || activeTab === "Preparing") && <div className="submission-item"><div className="submission-logo coral">HHS</div><div className="submission-main"><b>Youth Mentoring and Community Resilience</b><span>U.S. Department of Health & Human Services · due Nov 18, 2026</span><div className="submission-state"><i className="state-prep" />{packageReady ? "Package prepared · not submitted" : "Preparing package"}</div></div><div className="submission-buttons"><button className="secondary-action" onClick={() => setPackageReady(true)}><FileCheck2 size={15} />{packageReady ? "Package ready" : "Prepare package"}</button></div></div>}{(activeTab === "All applications" || activeTab === "Submitted") && <div className="submission-item"><div className="submission-logo green">KFW</div><div className="submission-main"><b>Community Leadership & Organizing Fund</b><span>Kentucky Foundation for Women · due Dec 02, 2026</span><div className="submission-state"><i className="state-pending" />Submitted · confirmation pending</div>{receiptNote && <small className="receipt-saved">Receipt note recorded in this demo: {receiptNote}</small>}</div><div className="submission-buttons"><button className="secondary-action" onClick={() => setReceiptOpen((current) => !current)}><Clock3 size={15} />{receiptOpen ? "Close receipt note" : "Add receipt note"}</button></div>{receiptOpen && <div className="receipt-form"><label htmlFor="receipt-note">Reference or note (does not confirm submission)</label><input id="receipt-note" value={receiptInput} onChange={(event) => setReceiptInput(event.target.value)} placeholder="Enter a receipt reference" /><button className="secondary-action" disabled={!receiptInput.trim()} onClick={() => { setReceiptNote(receiptInput.trim()); setReceiptOpen(false); }}>Save note</button></div>}</div>}{activeTab === "Confirmed" && <div className="empty"><ShieldCheck size={21} /><b>No confirmed submissions</b><span>Only externally verified receipts appear here.</span></div>}</section>
    <p className="demo-footnote"><LockKeyhole size={14} /> Preparing a package does not submit it. Submission and award status require human action and evidence.</p>
  </>;
}

function CalendarView() {
  const [monthDate, setMonthDate] = useState(new Date(2026, 10, 1));
  const month = monthDate.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const firstDay = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
  const gridStart = new Date(firstDay);
  gridStart.setDate(1 - ((firstDay.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(gridStart);
    date.setDate(gridStart.getDate() + index);
    return date;
  });
  const events: Record<string, { label: string; tone: string }> = {
    "2026-11-04": { label: "Executive review", tone: "review-event" },
    "2026-11-18": { label: "HHS · deadline", tone: "deadline-event" },
    "2026-12-02": { label: "KFW · deadline", tone: "deadline-event" },
  };
  const agendaEvents = days.flatMap((date) => {
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const event = events[key];
    if (!event) return [];
    return [{ date, label: event.label, tone: event.tone }];
  });
  function moveMonth(offset: number) {
    setMonthDate(new Date(monthDate.getFullYear(), monthDate.getMonth() + offset, 1));
  }
  return <>
    <div className="view-summary"><div><label className="eyebrow-label">DEADLINES & MILESTONES</label><h2>Funding calendar</h2><p>Application dates alongside your internal review milestones.</p></div><div className="calendar-controls"><button aria-label="Previous month" onClick={() => moveMonth(-1)}>‹</button><b>{month}</b><button aria-label="Next month" onClick={() => moveMonth(1)}>›</button></div></div>
    <section className="surface calendar-view"><div className="calendar-week">{["MON","TUE","WED","THU","FRI","SAT","SUN"].map((day) => <span key={day}>{day}</span>)}</div><div className="calendar-days">{days.map((date) => { const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; const event = events[key]; const outsideMonth = date.getMonth() !== monthDate.getMonth(); return <div className={`calendar-day ${outsideMonth ? "outside" : ""} ${event?.tone === "deadline-event" ? "has-event" : ""}`} key={key}><b>{outsideMonth ? `${date.toLocaleDateString("en-US", { month: "short" }).toUpperCase()} ` : ""}{date.getDate()}</b>{event && <span className={`event ${event.tone}`}>{event.label}</span>}</div>; })}</div></section>
    <section className="surface agenda"><div className="surface-heading"><div><h3>Upcoming in {month}</h3><p>Dates shown for the selected month</p></div><CalendarDays size={17} /></div>{agendaEvents.length ? agendaEvents.map((event) => <div className="agenda-row" key={event.date.toISOString()}><b>{event.date.toLocaleDateString("en-US", { month: "short", day: "2-digit" }).toUpperCase()}</b><span><strong>{event.label}</strong><small>{event.tone === "review-event" ? "Internal milestone" : "External application deadline"}</small></span></div>) : <div className="calendar-empty">No demo deadlines or milestones in {month}.</div>}</section>
  </>;
}

function LandingPage({ onEnter }: { onEnter: () => void }) {
  return <main className="landing-page">
    <header className="landing-header"><a className="landing-brand" href="#top" aria-label="Goodgrant home"><i><b /><b /><b /></i><span>goodgrant<span>.</span></span></a><nav aria-label="Landing navigation"><a href="#approach">How it works</a><a href="#workspace-preview">Workspace</a></nav><button className="landing-entry" onClick={onEnter}>Open demo workspace <ArrowUpRight size={15} /></button></header>
    <section className="landing-hero" id="top"><div className="landing-copy"><div className="landing-kicker"><i /> FUNDING OPERATIONS FOR NONPROFITS</div><h1>More time for your mission.<br /><em>Less time chasing grants.</em></h1><p>Bring discovery, proposal work, approvals, and deadlines into one calm, organized workspace for your whole team.</p><div className="landing-actions"><button className="landing-primary" onClick={onEnter}>Explore the demo <ArrowUpRight size={16} /></button><a href="#approach">See how it works <span>↓</span></a></div><div className="landing-trust"><ShieldCheck size={15} /><span>Human decisions stay with your team.</span><i /> <span>Demo access, no sign-in</span></div></div>
      <div className="landing-visual" id="workspace-preview"><div className="visual-caption"><span>GOODGRANT WORKSPACE</span><i>DEMO DATA</i></div><div className="visual-window"><div className="visual-sidebar"><div className="visual-brand"><i><b /><b /><b /></i> goodgrant<span>.</span></div><div className="visual-org"><b>RY</b><span>Riverbend Youth<small>Nonprofit workspace</small></span></div><div className="visual-nav active"><Search size={13} /> Grant discovery</div><div className="visual-nav"><Activity size={13} /> Opportunity pipeline</div><div className="visual-nav"><FileText size={13} /> Proposal workspace</div><div className="visual-nav"><CalendarDays size={13} /> Funding calendar</div></div><div className="visual-main"><div className="visual-topline"><span>Workspace / Grant discovery</span><i>AM</i></div><div className="visual-title"><span>FUNDING INTELLIGENCE</span><b>Grant discovery</b><small>Matched to your organization profile</small></div><div className="visual-metrics"><div><small>New opportunities</small><b>24</b></div><div><small>Ready to review</small><b>8</b></div><div><small>Potential funding</small><b>$485k</b></div></div><div className="visual-list-head"><b>Matched opportunities</b><small>RANKED FOR FIT</small></div><div className="visual-grant"><i className="visual-mark coral">HHS</i><span><b>Youth Mentoring & Community Resilience</b><small>U.S. Department of Health & Human Services · due Nov 18</small></span><strong>94<small> match</small></strong></div><div className="visual-grant"><i className="visual-mark green">KFW</i><span><b>Community Leadership Fund</b><small>Kentucky Foundation for Women · due Dec 02</small></span><strong>87<small> match</small></strong></div><div className="visual-review"><Sparkles size={13} /><span><b>Why this match</b><small>Program fit · geography · funding range</small></span><i>›</i></div></div></div><div className="visual-footnote"><span><i /> Sample records are illustrative</span><span>01 / DISCOVER</span></div></div>
    </section>
    <section className="landing-proof" id="approach"><div><span>DISCOVER</span><b>Find relevant opportunities</b><p>Search supported sources and see why a grant may fit.</p></div><div><span>PREPARE</span><b>Build stronger applications</b><p>Bring verified organization facts into proposal work.</p></div><div><span>CONTROL</span><b>Keep people in charge</b><p>Review and approve before consequential actions.</p></div></section>
    <section className="landing-bottom"><div><span>BUILT FOR THE WORK BEHIND THE MISSION</span><h2>One place to move funding forward.</h2><p>From the first opportunity review to a submission-ready package, keep your team&apos;s work visible and organized.</p></div><button onClick={onEnter}>Open the demo workspace <ArrowUpRight size={16} /></button></section>
    <footer className="landing-footer"><span className="landing-brand"><i><b /><b /><b /></i><span>goodgrant<span>.</span></span></span><span>Funding clarity for mission-driven teams.</span><span>Demo environment · no authentication enabled</span></footer>
  </main>;
}

export default function Home() {
  const [enteredDemo, setEnteredDemo] = useState(false);
  const [activeView, setActiveView] = useState("Grant discovery");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All eligibility");
  const [selectedId, setSelectedId] = useState(grants[0].id);
  const [approved, setApproved] = useState<string | null>(null);
  const [mobile, setMobile] = useState(false);
  const [organizationProfile, setOrganizationProfile] = useState<OrganizationProfileData>(emptyOrganizationProfile);
  const [pipeline, setPipeline] = useState<PipelineItem[]>([]);
  const [grantDetails, setGrantDetails] = useState<Record<string, GrantDetail>>({});
  const [studio, setStudio] = useState<StudioSession>(emptyStudioSession);
  const [searchPrompt, setSearchPrompt] = useState("");
  const [searchPlan, setSearchPlan] = useState<{ searchQuery: string; geography: string; fundingMin: number | null; fundingMax: number | null; deadlineDays: number | null; categories: string[]; funderTypes: string[]; rationale: string; uncertainties: string[] } | null>(null);
  const [searchAiError, setSearchAiError] = useState("");
  const [searchAiLoading, setSearchAiLoading] = useState(false);
  const results = useMemo(() => grants.filter((grant) => `${grant.title} ${grant.funder} ${grant.category}`.toLowerCase().includes(query.toLowerCase()) && (filter === "All eligibility" || filter === grant.eligibility)), [query, filter]);
  const selected = results.find((grant) => grant.id === selectedId) ?? results[0];
  const pageHeading = activeView === "Grant discovery" ? "Grant discovery" : activeView;
  const liveViews = ["Live search", "Grant studio", "Opportunity pipeline"];

  function addToPipeline({ detail, fit }: LiveResult) {
    setGrantDetails((current) => ({ ...current, [detail.id]: detail }));
    setPipeline((current) => current.some((item) => item.id === detail.id) ? current : [...current, { id: detail.id, title: detail.title, funder: detail.funder, source: "Grants.gov", sourceUrl: detail.sourceUrl, deadline: detail.deadline, stage: "prospect", requestedAmount: null, awardedAmount: null, evidence: "", fitScore: fit.score, addedAt: new Date().toISOString().slice(0, 10) }]);
  }

  function openStudio(detail: GrantDetail) {
    setGrantDetails((current) => ({ ...current, [detail.id]: detail }));
    setStudio(sessionFromGrant(detail));
    setActiveView("Grant studio");
  }

  function openStudioFromPipeline(id: string) {
    const detail = grantDetails[id];
    if (detail) setStudio(sessionFromGrant(detail));
    setActiveView("Grant studio");
  }

  async function planGrantSearch() {
    setSearchAiLoading(true);
    setSearchAiError("");
    setSearchPlan(null);
    try {
      const response = await fetch("/api/ai/assist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "search", query: searchPrompt, profile: profileForAi(organizationProfile) }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Search planning is unavailable.");
      setSearchPlan(payload.result);
    } catch (error) {
      setSearchAiError(error instanceof Error ? error.message : "Search planning is unavailable.");
    } finally {
      setSearchAiLoading(false);
    }
  }

  if (!enteredDemo) return <LandingPage onEnter={() => setEnteredDemo(true)} />;

  return <main className="shell">
    <aside className={`sidebar ${mobile ? "sidebar-open" : ""}`}><div className="brand"><i><b /><b /><b /></i><span>goodgrant<span className="brand-period">.</span></span><button className="mobile-close icon" onClick={() => setMobile(false)} aria-label="Close navigation"><X size={18} /></button></div><button className="org-switch"><i>RH</i><span><b>Riverbend Youth</b><small>Nonprofit workspace</small></span><ChevronDown size={16} /></button><label className="nav-caption">WORKSPACE</label><nav>{nav.map(({ name, icon: Icon }) => <button key={name} className={`nav-item ${activeView === name ? "active" : ""}`} onClick={() => { setActiveView(name); setMobile(false); }}><Icon size={17} /><span>{name}</span>{name === "Opportunity pipeline" && <small>8</small>}</button>)}</nav><div className="sidebar-bottom"><label className="nav-caption">ORGANIZATION</label><button className={`nav-item ${activeView === "Organization profile" ? "active" : ""}`} onClick={() => { setActiveView("Organization profile"); setMobile(false); }}><Building2 size={17} /><span>Organization profile</span></button><button className="nav-item"><Users size={17} /><span>Team & permissions</span></button><button className="nav-item"><Settings2 size={17} /><span>Settings</span></button><div className="help"><b>Need a hand?</b><span>Our nonprofit team is here for you.</span><button>Visit help center <ArrowUpRight size={13} /></button></div><div className="account"><i>AM</i><span><b>Alex Morgan</b><small>Grant Manager</small></span><ChevronDown size={15} /></div></div></aside>
    {mobile && <button className="scrim" aria-label="Close navigation" onClick={() => setMobile(false)} />}
    <section className="main"><header className="topbar"><button className="menu icon" onClick={() => setMobile(true)} aria-label="Open navigation"><Menu size={20} /></button><div className="crumb">Workspace <span>/</span> <b>{pageHeading}</b></div><div className="top-actions"><span className="demo"><i /> DEMO WORKSPACE</span><button className="icon notification" aria-label="Notifications"><Bell size={18} /><i /></button><span className="avatar">AM</span></div></header>
      <div className="content">{activeView === "Grant discovery" ? <>
        <div className="heading"><div><label><Sparkles size={14} /> FUNDING INTELLIGENCE</label><h1>{pageHeading}</h1><p>Find funding that moves your mission forward.</p></div><button className="source"><Globe2 size={16} /> Sources <b>2</b><ChevronDown size={14} /></button></div>
        <div className="demo-notice"><ShieldCheck size={17} /><p><b>Demo workspace</b><span> Changes on these screens are illustrative and are not saved to an account.</span></p><button aria-label="Dismiss"><X size={15} /></button></div>
        <section className="ai-search-panel"><div className="ai-search-heading"><span><Sparkles size={16} /><b>AI search planner</b></span><small>Uses profile context · AI provider required</small></div><div className="ai-search-controls"><textarea aria-label="Describe your funding search" rows={2} maxLength={1000} value={searchPrompt} onChange={(event) => setSearchPrompt(event.target.value)} placeholder="Describe the funding you need, for example: youth mentoring grants in Kentucky, $25k–$150k, due in the next 90 days." /><button className="action-primary" onClick={planGrantSearch} disabled={searchAiLoading || searchPrompt.trim().length < 3}><Sparkles size={15} />{searchAiLoading ? "Planning…" : "Plan search"}</button></div>{searchAiError && <p className="ai-error" role="alert">{searchAiError}</p>}{searchPlan && <div className="search-plan"><div className="search-plan-top"><div><b>Suggested criteria</b><small>Review the interpretation before applying it to the demo index.</small></div><button className="secondary-action" onClick={() => { setQuery(searchPlan.searchQuery); setSearchPlan(null); }}>Use keywords in demo search</button></div><div className="search-criteria"><span><b>Terms</b>{searchPlan.searchQuery}</span>{searchPlan.geography && <span><b>Geography</b>{searchPlan.geography}</span>}{(searchPlan.fundingMin !== null || searchPlan.fundingMax !== null) && <span><b>Funding band</b>{searchPlan.fundingMin === null ? "No minimum" : `$${searchPlan.fundingMin.toLocaleString()}`} – {searchPlan.fundingMax === null ? "No maximum" : `$${searchPlan.fundingMax.toLocaleString()}`}</span>}{searchPlan.deadlineDays && <span><b>Deadline</b>Within {searchPlan.deadlineDays} days</span>}{searchPlan.categories.map((category) => <span key={category}><b>Category</b>{category}</span>)}</div><p>{searchPlan.rationale}</p>{searchPlan.uncertainties.length > 0 && <small className="search-uncertainty">Confirm: {searchPlan.uncertainties.join(" · ")}</small>}<div className="demo-only-note">Applying terms searches the illustrative records on this screen only. Live Grants.gov search is not yet connected to this control.</div></div>}</section>
        <div className="metrics"><article><label>New opportunities<Search size={16} /></label><strong>24</strong><small className="up">↑ 18% <span>vs. last month</span></small></article><article><label>Ready to review<FileCheck2 size={16} /></label><strong>8</strong><small>Across 3 programs</small></article><article><label>Potential funding<Gauge size={16} /></label><strong>$485k</strong><small>Estimated · not awarded</small></article><article><label>Next deadline<CalendarDays size={16} /></label><strong>22 <em>days</em></strong><small>Youth Resilience · Nov 18</small></article></div>
        <div className="workspace"><section className="results"><div className="section-title"><div><h2>Matched opportunities</h2><p>Ranked against your verified organization profile</p></div><button onClick={() => setActiveView("Opportunity pipeline")}>View all <ArrowUpRight size={15} /></button></div><div className="toolbar"><label className="search"><Search size={17} /><input placeholder="Search grants, funders, or keywords" value={query} onChange={(event) => setQuery(event.target.value)} /><kbd>/</kbd></label><label className="filter"><Filter size={15} /><select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter eligibility"><option>All eligibility</option><option>Eligible</option><option>Needs verification</option><option>Potentially eligible</option></select><ChevronDown size={14} /></label><button className="filter-button"><SlidersHorizontal size={17} /><span>Filters</span><b>2</b></button></div><div className="grant-list">{results.length ? results.map((grant) => <button key={grant.id} className={`grant ${selected?.id === grant.id ? "chosen" : ""}`} onClick={() => setSelectedId(grant.id)}><i className={`funder ${grant.tone}`}>{grant.initials}</i><span className="grant-copy"><small>{grant.funder}</small><b>{grant.title}</b><span>{grant.category}<i />{grant.amount}</span><small className="eligibility"><i />{grant.eligibility}</small></span><span className="grant-aside"><Score value={grant.score} /><span><b>{grant.days} days</b><small>{grant.deadline}</small></span></span></button>) : <div className="empty"><Search size={22} /><b>No opportunities match</b><span>Adjust your search or eligibility filter.</span></div>}</div><div className="list-footer">Showing {results.length} of 24 opportunities<button onClick={() => setActiveView("Opportunity pipeline")}>Load more <ChevronDown size={14} /></button></div></section>
          <aside className="review">{selected ? <>
            <div className="review-top"><label>OPPORTUNITY REVIEW</label><button className="icon"><ChevronDown size={16} /></button></div>
            <i className={`funder large ${selected.tone}`}>{selected.initials}</i>
            <small className="funder-name">{selected.funder}</small>
            <h2>{selected.title}</h2>
            <p className="description">{selected.description}</p>
            <div className="details">
              <span>Funding range<b>{selected.amount}</b></span>
              <span>Application deadline<b>{selected.deadline}</b></span>
              <span>Geography<b>{selected.location}</b></span>
              <span>Opportunity ID<b>{selected.id}</b></span>
            </div>
            <div className="match">
              <div className="match-head">
                <Sparkles size={15} /><span><b>Why this match</b><small>Score breakdown</small></span><strong>{selected.score}<small>/100</small></strong>
              </div>
              <div className="bars">
                <span>Mission & program fit<i><b style={{ width: `${selected.score - 2}%` }} /></i><strong>25/25</strong></span>
                <span>Geographic eligibility<i><b style={{ width: "90%" }} /></i><strong>14/15</strong></span>
                <span>Funding fit<i><b style={{ width: "85%" }} /></i><strong>9/10</strong></span>
              </div>
              <div className="evidence">{selected.evidence.map((entry) => <span key={entry}><Check size={13} />{entry}</span>)}</div>
            </div>
            <div className="verify">
              <b><LockKeyhole size={15} /> Human verification needed</b>
              <p>{selected.missing}</p>
            </div>
            {approved === selected.id ? <div className="approved"><Check size={16} /><span><b>Added to your pipeline</b><small>Confirm requirements with your team next.</small></span></div> : <div className="review-actions">
              <button onClick={() => setApproved(selected.id)}><Plus size={16} /> Approve & start project</button>
              <button aria-label="Save opportunity"><FileText size={17} /></button>
            </div>}
            <p className="approval-note"><ShieldCheck size={13} /> Final proposals and submissions require authorized human review.</p>
            <button className="source-link">View official source <ArrowUpRight size={14} /></button>
          </> : <div className="empty-review"><FileText size={22} /><b>Select an opportunity</b><span>Review fit and requirements here.</span></div>}</aside>
        </div>
      </> : <>
        <div className="heading"><div><label><Sparkles size={14} /> FUNDING OPERATIONS</label><h1>{pageHeading}</h1><p>{activeView === "Overview" ? "Your team's funding work, in one place." : activeView === "Live search" ? "Search real federal opportunities and see how well each fits." : activeView === "Grant studio" ? "Analyze requirements, draft with an AI coach, and stress-test your proposal." : activeView === "Opportunity pipeline" ? "Track every opportunity from prospect to decision." : "Move grant opportunities forward with clarity and control."}</p></div></div>
        {!liveViews.includes(activeView) && <div className="demo-notice"><ShieldCheck size={17} /><p><b>Demo workspace</b><span> Changes on these screens are illustrative and are not saved to an account.</span></p><button aria-label="Dismiss"><X size={15} /></button></div>}
        {activeView === "Overview" && <OverviewView goTo={setActiveView} />}
        {activeView === "Live search" && <LiveSearch profile={profileForAi(organizationProfile)} pipelineIds={pipeline.map((item) => item.id)} onAdd={addToPipeline} onOpenStudio={openStudio} />}
        {activeView === "Opportunity pipeline" && <PipelineBoard items={pipeline} onChange={setPipeline} onFind={() => setActiveView("Live search")} onOpenStudio={openStudioFromPipeline} />}
        {activeView === "Grant studio" && <GrantStudio profile={profileForAi(organizationProfile)} session={studio} onChange={setStudio} />}
        {activeView === "Proposal workspace" && <ProposalView profile={profileForAi(organizationProfile)} />}
        {activeView === "Submission tracker" && <SubmissionView />}
        {activeView === "Funding calendar" && <CalendarView />}
        {activeView === "Organization profile" && <OrganizationProfile profile={organizationProfile} onChange={setOrganizationProfile} />}
      </>}
        <footer><span><Activity size={14} /> Demo data · not refreshed from live sources</span><span>Source integrations require configuration</span><button>Feedback</button></footer>
      </div></section>
  </main>;
}

function profileForAi(profile: OrganizationProfileData): AiOrganizationProfile {
  return {
    legalName: profile.legalName,
    operatingName: profile.operatingName,
    organizationType: profile.organizationType,
    taxStatus: profile.taxStatus,
    mission: profile.mission,
    vision: profile.vision,
    programs: profile.programs,
    populations: profile.populations,
    geography: profile.geography,
    annualBudget: profile.annualBudget,
    founded: profile.founded,
    employees: profile.employees,
    volunteers: profile.volunteers,
    fundingRange: profile.fundingRange,
    fundingNeeds: profile.fundingNeeds,
    states: profile.states,
    localAreas: profile.localAreas,
    serviceScope: profile.serviceScope,
    populationGroups: profile.populationGroups,
    faithBased: profile.faithBased,
  };
}