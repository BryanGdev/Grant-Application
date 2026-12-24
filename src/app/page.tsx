"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { Activity, ArrowUpRight, Building2, CalendarDays, Check, Clock3, FileCheck2, FileText, Globe2, LayoutDashboard, LockKeyhole, Menu, Search, Settings2, ShieldCheck, Sparkles, Users, X } from "lucide-react";
import OrganizationProfile, { emptyOrganizationProfile, type OrganizationProfileData } from "@/app/components/OrganizationProfile";
import LiveSearch, { type LiveResult, type PlanCriteria } from "@/app/components/LiveSearch";
import GrantStudio, { emptyStudioSession, sessionFromGrant, type StudioSession } from "@/app/components/GrantStudio";
import PipelineBoard from "@/app/components/PipelineBoard";
import SubmissionTracker from "@/app/components/SubmissionTracker";
import type { GrantDetail } from "@/lib/grants-gov";
import { PROFILE_UPDATE_EVENT, mergeProfileUpdate } from "@/lib/profile-merge";
import { useSession } from "@/lib/use-session";
import { openAssistant, openHelpCenter, PROFILE_STORAGE_KEY } from "@/app/components/chat/ChatWidget";
import { applyWorkspaceRevision, ASSISTANT_DRAFT_EVENT, ASSISTANT_DRAFT_KEY, ASSISTANT_WORKSPACE_REQUEST_EVENT, ASSISTANT_WORKSPACE_REVISION_EVENT, requestedWorkspaceSections, WorkspaceRevisionSchema, type DraftTransfer, type WorkspaceRequest, type WorkspaceRevisionRequest } from "@/lib/assistant-draft";
import { useProposalWorkspace } from "@/lib/use-proposal-workspace";
import { formatProposalSections, type ProposalWorkspaceDraft } from "@/lib/proposal-workspace";
import ProposalLibrary from "@/app/components/ProposalLibrary";
import AwardTracker from "@/app/components/AwardTracker";
import { ProposalAssistResultSchema, type ProposalAssistResult } from "@/lib/ai-assist";
import DiscoveryResults from "@/app/components/DiscoveryResults";
import BusinessFunding from "@/app/components/BusinessFunding";
import OpportunityUpload from "@/app/components/OpportunityUpload";
import { SavedSearchSchema, type SavedSearch } from "@/lib/saved-search";
import { usePipeline } from "@/lib/use-pipeline";
import RaiselyCampaigns from "@/app/components/RaiselyCampaigns";
import OverviewDashboard from "@/app/components/OverviewDashboard";
import SettingsView from "@/app/components/SettingsView";
import LandingPage from "@/app/components/LandingPage";
import PlanNotification from "@/app/components/PlanNotification";
import { saveDashboardTheme, useDashboardTheme, type DashboardTheme } from "@/lib/dashboard-theme";
import "./dashboard-theme.css";
import "./dashboard-contrast.css";
import { AdminConsole } from "@/app/components/AdminConsole";

const nav = [{ name: "Overview", icon: LayoutDashboard }, { name: "Grant discovery", icon: Search }, { name: "Live search", icon: Globe2 }, { name: "Funding search", icon: Globe2 }, { name: "Opportunity pipeline", icon: Activity }, { name: "Grant studio", icon: Sparkles }, { name: "Proposal workspace", icon: FileText }, { name: "Raisely campaigns", icon: Globe2 }, { name: "Submission tracker", icon: FileCheck2 }, { name: "Funding calendar", icon: CalendarDays }];

type AiOrganizationProfile = Pick<OrganizationProfileData, "legalName" | "operatingName" | "organizationType" | "taxStatus" | "mission" | "vision" | "programs" | "populations" | "geography" | "annualBudget" | "founded" | "employees" | "volunteers" | "fundingRange" | "fundingNeeds" | "states" | "localAreas" | "serviceScope" | "populationGroups" | "faithBased" | "entityKind" | "website" | "industry" | "businessStage" | "businessModel" | "annualRevenue" | "fundingTypes" | "checkSize" | "ownership">;

type ProposalDraft = ProposalWorkspaceDraft & { demo: boolean };

function workspaceDraftFromTransfer(transfer: DraftTransfer): ProposalWorkspaceDraft {
  return { text: transfer.text, title: transfer.opportunity || transfer.section, funder: transfer.funder, section: transfer.section, ...(transfer.package ? { package: transfer.package } : {}) };
}

function ProposalView({ profile, proposal, onChange, onSave, saving, dirty, version, error, conflict, onReload }: { profile: AiOrganizationProfile; proposal: ProposalDraft; onChange: (draft: ProposalDraft) => void; onSave: () => void; saving: boolean; dirty: boolean; version: number; error: string; conflict: boolean; onReload: () => void }) {
  const [legacySection, setLegacySection] = useState(proposal.section);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [reviewRequested, setReviewRequested] = useState(false);
  const [versions, setVersions] = useState<ProposalDraft[]>([]);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiInstruction, setAiInstruction] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiResult, setAiResult] = useState<(ProposalAssistResult & { baseText: string; title: string; funder: string; heading: string; sectionIndex: number; structured: boolean }) | null>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const packageSections = proposal.package?.sections;
  const structured = packageSections && formatProposalSections(packageSections) === proposal.text ? packageSections : undefined;
  const activeIndex = structured && selectedIndex < structured.length ? selectedIndex : 0;
  const section = structured?.[activeIndex]?.heading ?? legacySection;
  const draft = structured?.[activeIndex]?.text ?? proposal.text;
  function setSectionDraft(index: number, text: string) {
    if (!structured || !proposal.package) { onChange({ ...proposal, text }); return true; }
    const updated = structured.map((item, i) => i === index ? { ...item, text } : item);
    const combined = formatProposalSections(updated);
    if (combined.length > 30000) { setAiError("The complete proposal exceeds 30,000 characters. Shorten it before adding this text."); return false; }
    onChange({ ...proposal, text: combined, package: { ...proposal.package, sections: updated } });
    return true;
  }
  const setDraft = (text: string) => setSectionDraft(activeIndex, text);
  const standardSections = ["Project narrative", "Statement of need", "Goals & outcomes", "Implementation plan", "Evaluation", "Budget narrative"];
  const sections = structured ? structured.map((item) => item.heading) : standardSections.includes(proposal.section) ? standardSections : [proposal.section, ...standardSections];
  function selectSection(index: number) {
    if (structured) setSelectedIndex(index);
    else setLegacySection(sections[index]);
    setReviewRequested(false);
    setAiError("");
    setAiResult(null);
  }
  function formatSelection(marker: "**" | "*" | "- ") {
    const textarea = editor.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selectedText = draft.slice(start, end) || "text";
    const replacement = marker === "- " ? selectedText.split("\n").map((line) => `${marker}${line}`).join("\n") : `${marker}${selectedText}${marker}`;
    setDraft(`${draft.slice(0, start)}${replacement}${draft.slice(end)}`);
    setReviewRequested(false);
  }
  function saveDraft() {
    setVersions((current) => [proposal, ...current]);
    onSave();
  }
  async function requestAiDraft(mode: "draft" | "revise") {
    setAiLoading(true);
    setAiError("");
    setAiResult(null);
    try {
      const longRevision = mode === "revise" && draft.length > 12000;
      const instruction = aiInstruction.trim() || (mode === "revise" ? "Improve clarity and alignment without adding unsupported facts." : "Create a first draft for this section using supplied profile facts only.");
      const response = await fetch(longRevision ? "/api/ai/studio" : "/api/ai/assist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(longRevision
          ? { action: "revise", proposal: draft, findings: [{ issue: `Revise ${section}`, fix: instruction }], profile }
          : { action: "proposal", mode, section, currentDraft: draft, instruction, profile }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "AI assistance could not complete this request.");
      const result = longRevision
        ? (() => { const parsed = z.object({ revised: z.string().min(1).max(30000), changes: z.array(z.string()) }).parse(payload.result); return { draft: parsed.revised, factReferences: [], questions: [], notes: parsed.changes }; })()
        : ProposalAssistResultSchema.parse(payload.result);
      setAiResult({ ...result, baseText: proposal.text, title: proposal.title, funder: proposal.funder, heading: section, sectionIndex: activeIndex, structured: Boolean(structured) });
    } catch (error) {
      setAiError(error instanceof Error ? error.message : "AI assistance is unavailable.");
    } finally {
      setAiLoading(false);
    }
  }
  function applyAiResult() {
    if (!aiResult) return;
    if (error || conflict) { setAiError("Resolve the workspace save error before applying this suggestion."); return; }
    if (aiResult.structured) {
      const result = applyWorkspaceRevision(proposal, { title: aiResult.title, funder: aiResult.funder, baseText: aiResult.baseText, sectionIndex: aiResult.sectionIndex, heading: aiResult.heading, revisedText: aiResult.draft });
      if ("error" in result) { setAiError(result.error); return; }
      onChange({ ...result.draft, demo: proposal.demo });
    } else {
      if (proposal.title !== aiResult.title || proposal.funder !== aiResult.funder || proposal.text !== aiResult.baseText || section !== aiResult.heading) {
        setAiError("The workspace changed since this suggestion was prepared. Request a new revision.");
        return;
      }
      if (!setDraft(aiResult.draft)) return;
    }
    setAiError("");
    setReviewRequested(false);
    setAiResult(null);
  }
  return <>
    <div className="view-summary"><div><label className="eyebrow-label">PROPOSAL WORKSPACE</label><h2>{proposal.title}</h2><p>{proposal.funder || "Funder not specified"}</p></div><span className="draft-status"><i /> {proposal.demo ? "DEMO DRAFT" : "DRAFT · HUMAN REVIEW REQUIRED"}</span></div>
    <div className="proposal-layout"><aside className="proposal-sections"><label>APPLICATION SECTIONS</label>{sections.map((item, index) => <button key={`${item}-${index}`} disabled={aiLoading} className={(structured ? activeIndex === index : section === item) ? "selected" : ""} onClick={() => selectSection(index)}><span className="section-indicator">{index + 1}</span>{item}</button>)}<div className="facts-note"><ShieldCheck size={15} /><span><b>Profile context</b><small>{profile.mission ? "Mission and entered profile facts included" : "Add profile details for better assistance"}</small></span></div></aside>
      <section className="editor-area">
        <div className="editor-top"><div><span>SECTION {structured ? activeIndex + 1 : sections.indexOf(section) + 1} OF {sections.length}</span><b>{section}</b></div><div className="editor-top-actions"><button className="secondary-action ai-action" aria-expanded={aiOpen} disabled={aiLoading} onClick={() => setAiOpen((open) => !open)}><Sparkles size={14} />{draft.trim() ? "Revise with AI" : "Draft with AI"}</button><button className="secondary-action" disabled={saving || conflict} onClick={saveDraft}><Check size={15} />{saving ? "Saving…" : "Save draft"}</button></div></div>
        {aiOpen && <div className="proposal-ai-panel">
          <div className="proposal-ai-heading"><span><Sparkles size={15} /><b>AI section editor</b></span><button className="icon" aria-label="Close AI section editor" disabled={aiLoading} onClick={() => setAiOpen(false)}><X size={16} /></button></div>
          <label htmlFor="proposal-ai-section">Section</label>
          <select id="proposal-ai-section" value={structured ? activeIndex : sections.indexOf(section)} disabled={aiLoading} onChange={(event) => selectSection(Number(event.target.value))}>{sections.map((name, index) => <option key={`${name}-${index}`} value={index}>{name}</option>)}</select>
          {!structured && <p>This proposal is stored as one text field. AI changes will replace the entire text shown, not a separately saved section.</p>}
          <label htmlFor="proposal-ai-instruction">What would you like the AI to change?</label>
          <textarea id="proposal-ai-instruction" maxLength={500} disabled={aiLoading} value={aiInstruction} onChange={(event) => setAiInstruction(event.target.value)} placeholder="For example: Emphasize our technology training programs and use a more personal tone." />
          <div className="proposal-ai-actions"><span>Optional instructions · {aiInstruction.length}/500 · Review before applying</span><button className="action-primary" disabled={aiLoading || conflict || Boolean(error)} onClick={() => requestAiDraft(draft.trim() ? "revise" : "draft")}>{aiLoading ? "Working…" : draft.trim() ? "Generate revision" : "Generate draft"}</button></div>
          {error && <p role="status">Resolve the workspace save error below before generating or applying a suggestion.</p>}
          {aiError && <div className="ai-error" role="alert">{aiError}</div>}
          {aiResult && <div className="ai-result"><div className="ai-result-title"><span><Sparkles size={14} /><b>AI suggestion: {aiResult.heading}</b></span><small>Review before use · not saved</small></div><div className="ai-generated-text">{aiResult.draft}</div><div className="ai-result-meta"><div><b>Profile facts referenced</b>{aiResult.factReferences.length ? aiResult.factReferences.map((fact) => <span key={fact}>• {fact}</span>) : <span>None cited</span>}</div><div><b>Questions to resolve</b>{aiResult.questions.length ? aiResult.questions.map((question) => <span key={question}>• {question}</span>) : <span>No questions returned</span>}</div>{aiResult.notes.map((note) => <span className="ai-note" key={note}>{note}</span>)}</div><div className="ai-result-actions"><button className="secondary-action" onClick={() => setAiResult(null)}>Dismiss</button><button className="action-primary" onClick={applyAiResult}>{aiResult.structured ? `Apply to ${aiResult.heading}` : "Replace displayed text"}</button></div></div>}
        </div>}
        {proposal.package && <div className="live-why"><b>Application checklist</b><ul className="live-evidence">{proposal.package.checklist.map((entry, index) => <li key={`${entry.item}-${index}`}><span><b>{entry.item}: {entry.status === "have" ? "you have this" : entry.status === "need" ? "needed" : "confirm"}</b> {entry.note}</span></li>)}</ul>{proposal.package.questions.length > 0 && <><b>Information to add before submitting</b><ul className="live-evidence">{proposal.package.questions.map((question, index) => <li key={index}>{question}</li>)}</ul></>}</div>}
        {packageSections && !structured && <p role="status">This draft was revised as a complete document, so its original section layout is no longer available. The full revised text is shown below.</p>}
        <div className="editor-toolbar"><button aria-label="Bold selected text" onClick={() => formatSelection("**")}><b>B</b></button><button aria-label="Italicize selected text" onClick={() => formatSelection("*")}><i>I</i></button><button aria-label="Format selection as list" onClick={() => formatSelection("- ")}>List</button><span /><button onClick={() => setHistoryOpen(true)}><Clock3 size={15} />Version history</button></div>
        {structured ? structured.map((item, index) => <div key={`${item.heading}-${index}`}><b>{item.heading}</b><textarea ref={index === activeIndex ? editor : undefined} aria-label={`${item.heading} draft`} disabled={aiLoading} maxLength={30000 - (proposal.text.length - item.text.length)} value={item.text} onFocus={() => { if (activeIndex !== index) { setSelectedIndex(index); setAiResult(null); } }} onChange={(event) => { setSectionDraft(index, event.target.value); setReviewRequested(false); }} /></div>) : <textarea ref={editor} aria-label={`${section} draft`} disabled={aiLoading} maxLength={30000} value={draft} onChange={(event) => { setDraft(event.target.value); setReviewRequested(false); }} />}
        <div className="editor-meta"><span>{draft.trim().split(/\s+/).filter(Boolean).length} words · Suggested limit 500</span><span><ShieldCheck size={13} /> Unverified claims flagged for review</span></div>
        {error && <div className="ai-error" role="alert">{error} {conflict ? <button onClick={onReload}>Load latest saved version</button> : <button onClick={onSave}>Retry save</button>}</div>}
        {!aiOpen && aiError && <div className="ai-error" role="alert">{aiError}</div>}
        <div className="claim-warning"><LockKeyhole size={15} /><span><b>Needs your input</b><small>Confirm participant count, staffing commitments, and outcome targets before this section can be approved.</small></span><button onClick={() => setReviewRequested((current) => !current)}>{reviewRequested ? "Questions noted" : "Resolve items"}</button></div>
        <div className="editor-bottom"><span role="status">{saving ? "Saving…" : error ? "Not saved" : dirty ? "Unsaved changes" : version ? "Saved workspace · shared with authorized organization members" : "No saved proposal yet"}</span><button className="action-primary" onClick={() => setReviewRequested(true)}><FileCheck2 size={15} />{reviewRequested ? "Questions noted" : "Flag questions"}</button></div>
      </section>
    </div>
    {historyOpen && <div className="modal-backdrop" onClick={() => setHistoryOpen(false)}><section className="version-modal" role="dialog" aria-modal="true" aria-label="Draft history" onClick={(event) => event.stopPropagation()}><div><span><b>Draft history</b><small>Version snapshots exist only while this workspace is open.</small></span><button className="icon" aria-label="Close history" onClick={() => setHistoryOpen(false)}><X size={17} /></button></div>{versions.length ? versions.map((saved, index) => <button className="version-entry" key={`${index}-${saved.text.slice(0, 12)}`} onClick={() => { onChange(saved); setHistoryOpen(false); }}><b>Version {versions.length - index}</b><small>{saved.text.slice(0, 110)}{saved.text.length > 110 ? "…" : ""}</small></button>) : <p className="version-empty">No saved versions in this session.</p>}</section></div>}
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

export default function Home() {
  const router = useRouter();
  const { user: account, loading: sessionLoading, error: sessionError, refresh: refreshSession } = useSession();
  const savedTheme = useDashboardTheme();
  const theme = savedTheme === "dark" ? "dark" : "light";
  const [themeError, setThemeError] = useState("");
  const [sessionActionError, setSessionActionError] = useState("");
  useEffect(() => {
    if (!account) return;
    document.documentElement.dataset.dashboardTheme = theme;
    return () => { delete document.documentElement.dataset.dashboardTheme; };
  }, [account, theme]);
  function changeTheme(value: DashboardTheme) {
    try {
      saveDashboardTheme(value);
      setThemeError("");
    } catch {
      setThemeError("Your browser could not save the theme. Check your browser storage settings.");
    }
  }
  const [activeView, setActiveView] = useState("Grant discovery");
  const [mobile, setMobile] = useState(false);
  const [organizationProfile, setOrganizationProfile] = useState<OrganizationProfileData>(emptyOrganizationProfile);
  const [profileSaveError, setProfileSaveError] = useState("");
  const [liveKeyword, setLiveKeyword] = useState("");
  const [liveRun, setLiveRun] = useState(0);
  const [liveCriteria, setLiveCriteria] = useState<PlanCriteria | null>(null);
  const profileLoaded = useRef(false);
  // The profile belongs to the signed-in organization and is stored in Aurora, so members share it and accounts never mix.
  useEffect(() => {
    if (!account?.id) return;
    let cancelled = false;
    profileLoaded.current = false;
    localStorage.removeItem(PROFILE_STORAGE_KEY);
    fetch("/api/profile", { cache: "no-store" })
      .then((res) => { if (!res.ok) throw new Error("Could not load the organization profile."); return res.json(); })
      .then((data) => {
        if (cancelled) return;
        setOrganizationProfile({ ...emptyOrganizationProfile, ...(data?.profile ?? {}) });
        setProfileSaveError("");
        profileLoaded.current = true;
      })
      .catch((error) => { if (!cancelled) setProfileSaveError(error instanceof Error ? error.message : "Could not load the organization profile."); });
    const onUpdate = (event: Event) => {
      const update = (event as CustomEvent<Record<string, unknown>>).detail;
      setOrganizationProfile((current) => mergeProfileUpdate(current as unknown as Record<string, unknown>, update) as unknown as OrganizationProfileData);
    };
    window.addEventListener(PROFILE_UPDATE_EVENT, onUpdate);
    return () => { cancelled = true; window.removeEventListener(PROFILE_UPDATE_EVENT, onUpdate); };
  }, [account?.id]);
  useEffect(() => {
    if (!profileLoaded.current || account?.permissions.profile_edit === false) return;
    const timer = setTimeout(() => {
      fetch("/api/profile", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ profile: organizationProfile }) }).then((res) => {
        if (!res.ok) throw new Error("Could not save the organization profile.");
        setProfileSaveError("");
      }).catch((error) => setProfileSaveError(error instanceof Error ? error.message : "Could not save the organization profile."));
    }, 800);
    return () => clearTimeout(timer);
  }, [organizationProfile, account?.permissions.profile_edit]);
  const pipelineStore = usePipeline(account?.id, account?.organizationId, Boolean(account?.permissions.pipeline));
  const pipeline = pipelineStore.items;
  const pipelineBusy = pipelineStore.phase !== "ready" || pipelineStore.dirty || pipelineStore.saving || Boolean(pipelineStore.error);
  const [snapshot, setSnapshot] = useState<SavedSearch | null>(null);
  const [restoredSearch, setRestoredSearch] = useState<SavedSearch | null>(null);
  const [snapshotOwner, setSnapshotOwner] = useState("");
  const currentSnapshotOwner = `${account?.id ?? ""}:${account?.organizationId ?? ""}`;
  const currentSnapshot = snapshotOwner === currentSnapshotOwner ? snapshot : null;
  const currentRestoredSearch = snapshotOwner === currentSnapshotOwner ? restoredSearch : null;
  const [snapshotLoading, setSnapshotLoading] = useState(true);
  const [snapshotError, setSnapshotError] = useState("");
  const snapshotInteracted = useRef(false);
  useEffect(() => {
    if (!account?.id || !account.organizationId || !account.permissions.grant_search) return;
    let active = true;
    snapshotInteracted.current = false;
    Promise.resolve().then(() => {
      if (!active) return null;
      if (!snapshotInteracted.current) { setSnapshot(null); setRestoredSearch(null); setSnapshotLoading(true); setSnapshotError(""); }
      return fetch("/api/saved-searches", { cache: "no-store" });
    }).then(async (response) => {
      if (!response) return null;
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not load saved searches.");
      const list = z.object({ searches: z.array(z.object({ id: z.string().uuid() })) }).parse(body);
      if (!list.searches.length) return null;
      const saved = await fetch(`/api/saved-searches?id=${encodeURIComponent(list.searches[0].id)}`, { cache: "no-store" });
      const data = await saved.json();
      if (!saved.ok) throw new Error(data.error || "Could not load the most recent saved search.");
      return SavedSearchSchema.parse(data.search);
    }).then((search) => {
      if (active && !snapshotInteracted.current) { setSnapshotOwner(currentSnapshotOwner); setSnapshot(search); setRestoredSearch(search); }
    }).catch((error) => {
      if (active && !snapshotInteracted.current) setSnapshotError(error instanceof Error ? error.message : "Could not load saved searches.");
    }).finally(() => { if (active) setSnapshotLoading(false); });
    return () => { active = false; };
  }, [account?.id, account?.organizationId, account?.permissions.grant_search, currentSnapshotOwner]);
  const [studio, setStudio] = useState<StudioSession>(emptyStudioSession);
  const [studioRun, setStudioRun] = useState(0);
  const workspace = useProposalWorkspace(account?.id, account?.organizationId, Boolean(account?.permissions.grant_studio));
  const { draft: workspaceDraft, phase: workspacePhase, error: workspaceError, edit: editWorkspace } = workspace;
  const proposal: ProposalDraft = { ...workspace.draft, demo: false };
  const [pendingTransfer, setPendingTransfer] = useState<DraftTransfer | null>(null);
  const [transferMessage, setTransferMessage] = useState("");
  const [proposalOpportunity, setProposalOpportunity] = useState<string | null>(null);
  const proposalLibraryRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (proposalOpportunity && activeView === "Opportunity pipeline") proposalLibraryRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [proposalOpportunity, activeView]);
  function openSavedProposal(draft: ProposalWorkspaceDraft) {
    if (workspace.phase !== "ready" || workspace.error) {
      setTransferMessage("The proposal workspace is unavailable or has an unresolved save error. Resolve it before opening a saved copy.");
      setActiveView("Proposal workspace");
      return;
    }
    workspace.edit(draft);
    setTransferMessage("Saved proposal opened in the shared workspace. Changes will be saved automatically.");
    setActiveView("Proposal workspace");
  }
  useEffect(() => {
    if (!account?.permissions.grant_studio || workspace.phase !== "ready" || !proposal.text.trim()) return;
    const provideDraft = (event: Event) => {
      const request = (event as CustomEvent<WorkspaceRequest>).detail;
      const draft = { text: proposal.text, section: proposal.section, funder: proposal.funder, opportunity: proposal.title, ...(proposal.package ? { package: proposal.package } : {}) };
      if (activeView !== "Proposal workspace" && !requestedWorkspaceSections(request.content, draft).length &&
          !/\b(?:(?:current|my|this)\s+(?:full\s+)?proposal|proposal workspace)\b/i.test(request.content)) return;
      request.receive(draft);
    };
    window.addEventListener(ASSISTANT_WORKSPACE_REQUEST_EVENT, provideDraft);
    return () => window.removeEventListener(ASSISTANT_WORKSPACE_REQUEST_EVENT, provideDraft);
  }, [account?.permissions.grant_studio, activeView, proposal.text, proposal.section, proposal.funder, proposal.title, proposal.package, workspace.phase]);
  useEffect(() => {
    if (!account?.permissions.grant_studio) return;
    const apply = (event: Event) => {
      const { revision, receive } = (event as CustomEvent<WorkspaceRevisionRequest>).detail;
      const parsed = WorkspaceRevisionSchema.safeParse(revision);
      if (!parsed.success) { receive({ error: "This revision is invalid. Ask the assistant to prepare it again." }); return; }
      if (workspacePhase !== "ready" || workspaceError) { receive({ error: "The workspace is unavailable or has an unresolved save error. Open it and resolve the error first." }); return; }
      const result = applyWorkspaceRevision(workspaceDraft, parsed.data);
      if ("error" in result) { receive(result); return; }
      editWorkspace(result.draft);
      receive({ ok: true });
    };
    window.addEventListener(ASSISTANT_WORKSPACE_REVISION_EVENT, apply);
    return () => window.removeEventListener(ASSISTANT_WORKSPACE_REVISION_EVENT, apply);
  }, [account?.permissions.grant_studio, workspacePhase, workspaceError, workspaceDraft, editWorkspace]);
  useEffect(() => {
    if (!account?.id) return;
    const accept = (transfer: DraftTransfer) => {
      if (transfer.userId !== account.id || !account.permissions.grant_studio || !transfer.text || !transfer.section) return;
      if (transfer.target === "studio") {
        if (!window.confirm("Open this AI draft in Grant Studio? This will replace the current studio session.")) return;
        setStudio({ ...emptyStudioSession, title: transfer.opportunity, funder: transfer.funder, proposalText: transfer.text });
        setStudioRun((current) => current + 1);
        setActiveView("Grant studio");
      } else {
        setPendingTransfer(transfer);
        setActiveView("Proposal workspace");
      }
    };
    const onDraft = (event: Event) => accept((event as CustomEvent<DraftTransfer>).detail);
    window.addEventListener(ASSISTANT_DRAFT_EVENT, onDraft);
    const stored = sessionStorage.getItem(ASSISTANT_DRAFT_KEY);
    if (stored) {
      sessionStorage.removeItem(ASSISTANT_DRAFT_KEY);
      try {
        const value = JSON.parse(stored);
        if (value && typeof value.userId === "string" && typeof value.text === "string" && typeof value.section === "string" && typeof value.funder === "string" && typeof value.opportunity === "string" && (value.target === "studio" || value.target === "proposal")) accept(value);
      } catch (error) {
        console.error("Could not load assistant draft", error);
      }
    }
    return () => window.removeEventListener(ASSISTANT_DRAFT_EVENT, onDraft);
  }, [account?.id, account?.permissions.grant_studio]);
  const [searchPrompt, setSearchPrompt] = useState("");
  const [searchPlan, setSearchPlan] = useState<{ searchQuery: string; geography: string; fundingMin: number | null; fundingMax: number | null; deadlineDays: number | null; categories: string[]; funderTypes: string[]; rationale: string; uncertainties: string[] } | null>(null);
  const [searchAiError, setSearchAiError] = useState("");
  const [searchAiLoading, setSearchAiLoading] = useState(false);
  const pageHeading = activeView === "Grant discovery" ? "Grant discovery" : activeView;
  const liveViews = ["Live search", "Funding search", "Grant studio", "Opportunity pipeline"];

  function addToPipeline({ detail, fit }: LiveResult) {
    if (pipelineBusy || !account?.permissions.pipeline || pipeline.some((item) => item.id === detail.id)) return;
    pipelineStore.edit([...pipeline, { id: detail.id, title: detail.title, funder: detail.funder, source: "Grants.gov", sourceUrl: detail.sourceUrl, deadline: detail.deadline, stage: "prospect", requestedAmount: null, awardedAmount: null, evidence: "", fitScore: fit.score, addedAt: new Date().toISOString().slice(0, 10), grantDetail: detail }]);
  }

  function openStudio(detail: GrantDetail) {
    setStudio({ ...sessionFromGrant(detail), ...(pipeline.some((item) => item.id === detail.id) ? { opportunityId: detail.id } : {}) });
    setActiveView("Grant studio");
  }

  function openStudioFromPipeline(id: string) {
    const detail = pipeline.find((item) => item.id === id)?.grantDetail;
    if (detail) setStudio({ ...sessionFromGrant(detail), opportunityId: id });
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

  if (sessionLoading) return <main className="shell" aria-busy="true" />;
  if (sessionError) return <main className="p-8"><p role="alert">{sessionError}</p><button onClick={() => void refreshSession()}>Retry</button></main>;
  if (!account) return <LandingPage onEnter={() => router.push("/login")} onSignup={() => router.push("/signup")} />;
  const can = (permission: string) => account.permissions[permission] !== false;
  const viewPermission: Record<string, string> = { "Grant discovery": "grant_search", "Live search": "grant_search", "Funding search": "grant_search", "Grant studio": "grant_studio", "Proposal workspace": "grant_studio", "Opportunity pipeline": "pipeline", "Submission tracker": "pipeline" };
  const raiselyAllowed = account.role !== "user" && !account.impersonatedBy && Boolean(account.organizationId);
  const visibleNav = nav.filter(({ name }) => (name !== "Raisely campaigns" || raiselyAllowed) && (!viewPermission[name] || can(viewPermission[name])));
  const viewBlocked = Boolean(viewPermission[activeView]) && !can(viewPermission[activeView]);
  const endSession = async (url: string, method: "POST" | "DELETE") => {
    try {
      setSessionActionError("");
      const response = await fetch(url, { method });
      if (!response.ok) throw new Error("The session could not be updated. Please try again.");
      window.location.assign("/");
    } catch (error) {
      setSessionActionError(error instanceof Error ? error.message : "The session could not be updated. Please try again.");
    }
  };
  const signOut = () => endSession("/api/auth/logout", "POST");
  const stopImpersonating = () => endSession("/api/auth/impersonate", "DELETE");
  const initialsOf = (value: string) => value.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";
  const roleLabel = account.role === "superadmin" ? "Super admin" : account.role === "admin" ? "Organization admin" : "Member";

  return <main className="shell">
    <aside className={`sidebar ${mobile ? "sidebar-open" : ""}`}><div className="brand"><i><b /><b /><b /></i><span>KonnectGrant<span className="brand-period">.</span></span><button className="mobile-close icon" onClick={() => setMobile(false)} aria-label="Close navigation"><X size={18} /></button></div><div className="org-switch"><i>{initialsOf(account.organizationName ?? "KonnectGrant")}</i><span><b>{account.organizationName ?? "KonnectGrant platform"}</b><small>Organization workspace</small></span></div><label className="nav-caption">WORKSPACE</label><nav>{visibleNav.map(({ name, icon: Icon }) => <button key={name} className={`nav-item ${activeView === name ? "active" : ""}`} onClick={() => { setActiveView(name); setMobile(false); }}><Icon size={17} /><span>{name}</span>{name === "Opportunity pipeline" && pipelineStore.phase === "ready" && <small>{pipeline.length}</small>}</button>)}</nav><div className="sidebar-bottom"><label className="nav-caption">ORGANIZATION</label><button className={`nav-item ${activeView === "Organization profile" ? "active" : ""}`} onClick={() => { setActiveView("Organization profile"); setMobile(false); }}><Building2 size={17} /><span>Organization profile</span></button>{account.role !== "user" && <button className={`nav-item ${activeView === "Team & permissions" ? "active" : ""}`} onClick={() => { setActiveView("Team & permissions"); setMobile(false); }}><Users size={17} /><span>Team & permissions</span></button>}{account.role === "superadmin" && <button className="nav-item" onClick={() => router.push("/superadmin")}><ShieldCheck size={17} /><span>Platform admin</span></button>}<button className={`nav-item ${activeView === "Settings" ? "active" : ""}`} onClick={() => { setActiveView("Settings"); setMobile(false); }}><Settings2 size={17} /><span>Settings</span></button><div className="help"><b>Need a hand?</b><span>Ask our AI about using KonnectGrant.</span><button onClick={() => { setMobile(false); openHelpCenter(); }}>Visit help center <ArrowUpRight size={13} /></button></div><button className="account" onClick={signOut} title="Sign out"><i>{initialsOf(account.name)}</i><span><b>{account.name}</b><small>{roleLabel} · Sign out</small></span></button></div></aside>
    {mobile && <button className="scrim" aria-label="Close navigation" onClick={() => setMobile(false)} />}
    <section className="main"><header className="topbar"><button className="menu icon" onClick={() => setMobile(true)} aria-label="Open navigation"><Menu size={20} /></button><div className="crumb">Workspace <span>/</span> <b>{pageHeading}</b></div><div className="top-actions">{account.impersonatedBy && <span className="demo"><i /> Viewing as {account.name} · <button onClick={stopImpersonating} style={{ textDecoration: "underline" }}>Exit</button></span>}<PlanNotification /><span className="avatar">{initialsOf(account.name)}</span></div></header>
      <div className="content">{sessionActionError && <p className="ai-error" role="alert">{sessionActionError}</p>}{profileSaveError && <p className="ai-error" role="alert">{profileSaveError}</p>}{activeView !== "Proposal workspace" && workspace.error && <p className="ai-error" role="alert">{workspace.error} <button onClick={() => setActiveView("Proposal workspace")}>Open Proposal workspace</button></p>}{pendingTransfer?.target === "proposal" && !account.organizationId && <p className="ai-error" role="alert">This account has no organization for saving proposals.</p>}{pendingTransfer?.target === "proposal" && account.organizationId && workspace.phase === "loading" && <p role="status">Loading the saved proposal before transferring the draft…</p>}
      {account.permissions.pipeline && ["Grant discovery", "Live search", "Opportunity pipeline", "Submission tracker"].includes(activeView) && (!account.organizationId ? <p className="ai-error" role="alert">This account has no organization for saving the pipeline.</p> : pipelineStore.error ? <div className="ai-error" role="alert">{pipelineStore.error} {pipelineStore.dirty && !pipelineStore.conflict && <button onClick={() => void pipelineStore.save()}>Retry saving</button>} <button onClick={() => { if (!pipelineStore.dirty || window.confirm("Reloading will discard your unsaved pipeline changes. Continue?")) pipelineStore.reload(); }}>Reload saved pipeline</button></div> : pipelineStore.phase === "loading" ? <p role="status">Loading saved pipeline…</p> : pipelineStore.dirty || pipelineStore.saving ? <p role="status">Saving pipeline changes…</p> : null)}
      {activeView === "Grant discovery" && !viewBlocked ? <>
        <div className="heading"><div><label><Sparkles size={14} /> FUNDING INTELLIGENCE</label><h1>{pageHeading}</h1><p>Find funding for your nonprofit or business.</p></div></div>
        <OpportunityUpload key={`${account.id}:${account.organizationId}`} allowed={Boolean(account.permissions.grant_studio)} profile={profileForAi(organizationProfile)} onOpenStudio={({ title, funder, text }) => {
          if (!account.permissions.grant_studio) return;
          if ((studio.title || studio.funder || studio.rfpText || studio.proposalText || studio.analysis || studio.review || studio.loi || Object.keys(studio.drafts).length) && !window.confirm("Open this announcement in Grant Studio? This replaces the current studio session.")) return;
          setStudio({ ...emptyStudioSession, title, funder, rfpText: text });
          setStudioRun((current) => current + 1);
          setActiveView("Grant studio");
        }} />
        <section className="ai-search-panel"><div className="ai-search-heading"><span><Sparkles size={16} /><b>AI search planner</b></span><small>Uses profile context · AI provider required</small></div><div className="ai-search-controls"><textarea aria-label="Describe your funding search" rows={2} maxLength={1000} value={searchPrompt} onChange={(event) => setSearchPrompt(event.target.value)} placeholder="Describe the funding you need, for example: youth mentoring grants in Kentucky, $25k–$150k, due in the next 90 days." /><button className="action-primary" onClick={planGrantSearch} disabled={searchAiLoading || searchPrompt.trim().length < 3}><Sparkles size={15} />{searchAiLoading ? "Planning…" : "Plan search"}</button></div>{searchAiError && <p className="ai-error" role="alert">{searchAiError}</p>}{searchPlan && <div className="search-plan"><div className="search-plan-top"><div><b>Suggested criteria</b><small>Review the interpretation, then search real Grants.gov listings and community funders with these keywords.</small></div><button className="action-primary" onClick={() => { snapshotInteracted.current = true; setLiveKeyword(searchPlan.searchQuery); setLiveCriteria({ categories: searchPlan.categories, geography: searchPlan.geography, fundingMin: searchPlan.fundingMin, fundingMax: searchPlan.fundingMax, deadlineDays: searchPlan.deadlineDays }); setLiveRun((n) => n + 1); setActiveView("Live search"); }}><Search size={15} /> Search live data with these keywords</button></div><div className="search-criteria"><span><b>Terms</b>{searchPlan.searchQuery}</span>{searchPlan.geography && <span><b>Geography</b>{searchPlan.geography}</span>}{(searchPlan.fundingMin !== null || searchPlan.fundingMax !== null) && <span><b>Funding band</b>{searchPlan.fundingMin === null ? "No minimum" : `$${searchPlan.fundingMin.toLocaleString()}`} – {searchPlan.fundingMax === null ? "No maximum" : `$${searchPlan.fundingMax.toLocaleString()}`}</span>}{searchPlan.deadlineDays && <span><b>Deadline</b>Within {searchPlan.deadlineDays} days</span>}{searchPlan.categories.map((category) => <span key={category}><b>Category</b>{category}</span>)}</div><p>{searchPlan.rationale}</p>{searchPlan.uncertainties.length > 0 && <small className="search-uncertainty">Confirm: {searchPlan.uncertainties.join(" · ")}</small>}</div>}</section>
        <DiscoveryResults snapshot={currentSnapshot} loading={Boolean(account.organizationId) && snapshotLoading} error={account.organizationId ? snapshotError : "This account has no organization for saved searches."} pipeline={pipeline} pipelineBusy={pipelineBusy} canPipeline={Boolean(account.permissions.pipeline)} onAddFederal={addToPipeline} onAddWeb={(item) => {
          if (pipelineBusy || !account.permissions.pipeline) return;
          const id = `web:${item.url}`;
          if (pipeline.some((entry) => entry.id === id)) return;
          const deadline = item.reportedDeadline && z.iso.date().safeParse(item.reportedDeadline).success ? item.reportedDeadline : null;
          pipelineStore.edit([...pipeline, { id, title: item.name, funder: item.funder, source: "Funder website", sourceUrl: item.url, deadline, stage: "prospect", requestedAmount: null, awardedAmount: null, evidence: "", fitScore: null, addedAt: new Date().toISOString().slice(0, 10) }]);
        }} onSearch={() => setActiveView("Live search")} />
      </> : <>
        <div className="heading"><div><label><Sparkles size={14} /> FUNDING OPERATIONS</label><h1>{pageHeading}</h1><p>{activeView === "Overview" ? "Your team's funding work, in one place." : activeView === "Live search" ? "Search real federal opportunities and see how well each fits." : activeView === "Funding search" ? "Share your website and let AI agents search grants, investors, and similar funded companies." : activeView === "Grant studio" ? "Analyze requirements, draft with an AI coach, and stress-test your proposal." : activeView === "Opportunity pipeline" ? "Track every opportunity from prospect to decision." : activeView === "Team & permissions" ? "Add team members and choose which features they can use." : activeView === "Settings" ? "Your account details, feature access, and session." : "Move grant opportunities forward with clarity and control."}</p></div><button className="action-primary" onClick={() => openAssistant()}><Sparkles size={15} /> Ask AI assistant</button></div>
        {false && !liveViews.includes(activeView) && <div className="demo-notice"><ShieldCheck size={17} /><p><b>Demo workspace</b><span> Changes on these screens are illustrative and are not saved to an account.</span></p><button aria-label="Dismiss"><X size={15} /></button></div>}
        {viewBlocked && <div className="demo-notice"><ShieldCheck size={17} /><p><b>Access turned off</b><span> Your administrator has not enabled this feature for your account.</span></p></div>}
        {!viewBlocked && activeView === "Overview" && (account.permissions.pipeline && account.organizationId ? <OverviewDashboard name={account.name} refreshKey={pipelineStore.version} pending={pipelineStore.dirty || pipelineStore.saving} goTo={setActiveView} /> : <p className="live-hint">Live overview data needs pipeline access and an organization. Ask an organization admin to enable it.</p>)}
        {activeView === "Raisely campaigns" && raiselyAllowed && <RaiselyCampaigns />}
        {!viewBlocked && activeView === "Opportunity pipeline" && <AwardTracker allowAi={can("ai_assistant")} />}
        {!viewBlocked && activeView === "Grant studio" && <GrantStudio key={studioRun} profile={profileForAi(organizationProfile)} session={studio} onChange={setStudio} opportunities={account.permissions.pipeline ? pipeline : []} canStore={Boolean(account.organizationId)} onOpenProposal={openSavedProposal} />}
        {!viewBlocked && activeView === "Proposal workspace" && transferMessage && <p role="status">{transferMessage}</p>}
        {!viewBlocked && activeView === "Proposal workspace" && pendingTransfer?.userId === account.id && <div className="demo-notice"><ShieldCheck size={17} /><p><b>Proposal ready: {pendingTransfer.opportunity || pendingTransfer.section}</b><span> Review and confirm to open it. This replaces the shared active workspace draft; save a copy of that draft first if you need to keep it.</span>{pendingTransfer.package?.sections && <span> Sections: {pendingTransfer.package.sections.map((item) => item.heading).join(", ")}.</span>}</p><button disabled={workspace.phase !== "ready" || Boolean(workspace.error)} onClick={() => { workspace.edit(workspaceDraftFromTransfer(pendingTransfer)); setPendingTransfer(null); setTransferMessage("Proposal opened in the workspace. Changes will be saved automatically."); }}>Replace shared draft and open</button><button onClick={() => setPendingTransfer(null)}>Keep current draft</button></div>}
        {!viewBlocked && activeView === "Proposal workspace" && (!account.organizationId
          ? <p className="ai-error" role="alert">This account has no organization for saving proposals.</p>
          : workspace.phase === "loading"
            ? <p role="status">Loading saved proposal…</p>
            : workspace.phase === "error"
              ? <div className="ai-error" role="alert">{workspace.error} <button onClick={workspace.reload}>Retry loading</button></div>
              : <><ProposalLibrary key={workspace.draft.opportunityId ?? "unlinked"} draft={workspace.draft} opportunities={account.permissions.pipeline ? pipeline : []} onOpen={openSavedProposal} /><ProposalView key={`${proposal.title}:${proposal.section}`} profile={profileForAi(organizationProfile)} proposal={proposal}
                  onChange={(draft) => workspace.edit({ text: draft.text, title: draft.title, funder: draft.funder, section: draft.section, ...(draft.opportunityId ? { opportunityId: draft.opportunityId } : {}), ...(draft.package ? { package: draft.package } : {}) })}
                  onSave={() => { void workspace.save(); }} saving={workspace.saving} dirty={workspace.dirty} version={workspace.version} error={workspace.error} conflict={workspace.conflict}
                  onReload={() => { if (window.confirm("Loading the latest saved version will discard your unsaved edits. Copy them first if needed. Continue?")) workspace.reload(); }} /></>)}
        {activeView === "Funding calendar" && <CalendarView />}
        {activeView === "Organization profile" && <><fieldset disabled={!can("profile_edit")} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}><OrganizationProfile profile={organizationProfile} onChange={setOrganizationProfile} /></fieldset>{can("grant_studio") && account.organizationId && <ProposalLibrary key={workspace.draft.opportunityId ?? "unlinked"} draft={workspace.phase === "ready" ? workspace.draft : undefined} opportunities={account.permissions.pipeline ? pipeline : []} onOpen={openSavedProposal} />}</>}
        {!viewBlocked && activeView === "Funding search" && <BusinessFunding profile={organizationProfile} aiProfile={profileForAi(organizationProfile)} canEditProfile={can("profile_edit")} pipelineIds={pipeline.map((item) => item.id)} onApplySuggestions={(patch) => setOrganizationProfile((current) => ({ ...current, ...patch }))} onTrack={(item) => { if (pipelineBusy || !account.permissions.pipeline) return; if (pipeline.some((entry) => entry.id === item.id)) return; pipelineStore.edit([...pipeline, item]); }} />}
        {activeView === "Team & permissions" && (account.role !== "user" ? <AdminConsole scope="admin" embedded /> : <p className="live-hint">Only organization administrators can manage the team.</p>)}
        {activeView === "Settings" && <SettingsView account={account} roleLabel={roleLabel} goTo={setActiveView} onSignOut={signOut} theme={theme} onThemeChange={changeTheme} themeError={themeError || (savedTheme === "unavailable" ? "Your browser could not read the saved theme. Check your browser storage settings." : "")} />}
      </>}
        {account.permissions.pipeline && <div hidden={activeView !== "Opportunity pipeline"}><PipelineBoard key={`${account.id}:${account.organizationId}`} items={pipeline} onChange={pipelineStore.edit} busy={pipelineBusy} onFind={() => setActiveView("Live search")} onOpenStudio={openStudioFromPipeline} onOpenProposals={can("grant_studio") && account.organizationId ? (id) => { if (id === proposalOpportunity) proposalLibraryRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); else setProposalOpportunity(id); } : undefined} />{activeView === "Opportunity pipeline" && proposalOpportunity && can("grant_studio") && account.organizationId && <div ref={proposalLibraryRef}><ProposalLibrary key={proposalOpportunity} filterOpportunityId={proposalOpportunity} draft={workspace.phase === "ready" ? { ...workspace.draft, opportunityId: proposalOpportunity } : undefined} opportunities={pipeline} onOpen={openSavedProposal} /></div>}</div>}
        {account.permissions.pipeline && account.organizationId && pipelineStore.phase === "ready" && <div hidden={activeView !== "Submission tracker"}><SubmissionTracker key={`${account.id}:${account.organizationId}`} items={pipeline} busy={pipelineBusy} onChange={pipelineStore.edit} onFind={account.permissions.grant_search ? () => setActiveView("Live search") : undefined} /></div>}
        {can("grant_search") && <div hidden={activeView !== "Live search"}><LiveSearch key={`${account.id}:${account.organizationId}:${liveRun}:${currentRestoredSearch ? "restored" : "empty"}`} initialKeyword={liveKeyword} initialCriteria={liveCriteria} restoredSearch={currentRestoredSearch} onSnapshot={(search) => { snapshotInteracted.current = true; setSnapshotError(""); if (search) { setSnapshotOwner(currentSnapshotOwner); setSnapshot(search); } }} pipelineBusy={pipelineBusy || !account.permissions.pipeline} profile={profileForAi(organizationProfile)} pipelineIds={pipeline.map((item) => item.id)} onAdd={addToPipeline} onOpenStudio={openStudio} onOpenProposal={(draft) => {
          if (!account.permissions.grant_studio) return "Proposal workspace access is required. Ask your administrator to enable Grant Studio access.";
          if (!account.organizationId) return "This account has no organization for saving proposals.";
          if (workspace.phase === "loading") return "The Proposal workspace is still loading. Please try again.";
          if (workspace.phase === "error" || workspace.error) return "The Proposal workspace could not be loaded or saved. Open it to resolve the error, then return to this proposal.";
          const transfer: DraftTransfer = { ...draft, userId: account.id, target: "proposal" };
          if ((workspace.version > 0 || workspace.dirty || workspace.saving || workspace.draft.text.trim()) &&
              !window.confirm("Open this proposal? It will replace your organization's shared active workspace draft. Save a copy of the current draft first if you need to keep it.")) {
            return "Transfer canceled. Your current workspace draft was not changed.";
          }
          workspace.edit(workspaceDraftFromTransfer(transfer));
          setPendingTransfer(null);
          setTransferMessage("Proposal opened in the workspace. Changes will be saved automatically.");
          setActiveView("Proposal workspace");
          return null;
        }} /></div>}
        <footer><span><Activity size={14} /> Search snapshots are not automatically refreshed</span><span>Source integrations require configuration</span></footer>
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
    entityKind: profile.entityKind,
    website: profile.website,
    industry: profile.industry,
    businessStage: profile.businessStage,
    businessModel: profile.businessModel,
    annualRevenue: profile.annualRevenue,
    fundingTypes: profile.fundingTypes,
    checkSize: profile.checkSize,
    ownership: profile.ownership,
  };
}