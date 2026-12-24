"use client";

import { useMemo, useState } from "react";
import { Check, Download, FileText, LockKeyhole, Sparkles, Users } from "lucide-react";
import type { OrganizationContext } from "@/lib/ai-assist";
import type { Requirement, RfpAnalysis, ReviewFinding } from "@/lib/ai-studio";
import { coverage } from "@/lib/ai-studio";
import type { GrantDetail } from "@/lib/grants-gov";

type Draft = { text: string; openQuestions: string[]; factReferences: string[]; notes: string[] };
type Question = { requirementId: string; question: string };
type Review = { reviewers: { role: string; provider: string; strengths: string[]; findings: { severity: string; issue: string; fix: string }[] }[]; summary: string; consensus: ReviewFinding[] };
type Loi = { subject: string; body: string; openQuestions: string[]; factReferences: string[] };

export type StudioSession = {
  grant: GrantDetail | null;
  title: string;
  funder: string;
  rfpText: string;
  analysis: RfpAnalysis | null;
  questions: Question[];
  answers: Record<string, string>;
  drafts: Record<string, Draft>;
  proposalText: string;
  review: Review | null;
  loi: Loi | null;
  usage: string;
};

export const emptyStudioSession: StudioSession = { grant: null, title: "", funder: "", rfpText: "", analysis: null, questions: [], answers: {}, drafts: {}, proposalText: "", review: null, loi: null, usage: "" };

export function sessionFromGrant(grant: GrantDetail): StudioSession {
  const lines = [grant.summary, grant.eligibilityText && `Eligibility: ${grant.eligibilityText}`, grant.applicantTypes.length ? `Eligible applicant types: ${grant.applicantTypes.join("; ")}` : "", grant.awardCeiling ? `Award ceiling: $${grant.awardCeiling.toLocaleString()}` : "", grant.deadline ? `Deadline: ${grant.deadline}` : "", grant.costSharing ? "Cost sharing or matching is required." : ""];
  return { ...emptyStudioSession, grant, title: grant.title, funder: grant.funder, rfpText: lines.filter(Boolean).join("\n\n") };
}

const TABS = ["Proposal builder", "Letter of inquiry", "Review board"] as const;
const WRITABLE: Requirement["kind"][] = ["section", "criterion", "budget"];

async function callStudio<T>(body: unknown): Promise<{ result: T; usage: { calls: number; inputTokens: number; outputTokens: number; providers: string[] } }> {
  const response = await fetch("/api/ai/studio", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "AI assistance could not complete this request.");
  return payload;
}

async function download(title: string, body: string, meta: string[]) {
  const { docxBlob, safeFileName } = await import("@/lib/docx");
  const url = URL.createObjectURL(await docxBlob(title, body, meta));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${safeFileName(title)}.docx`;
  link.click();
  URL.revokeObjectURL(url);
}

export default function GrantStudio({ profile, session, onChange }: { profile: OrganizationContext; session: StudioSession; onChange: (next: StudioSession) => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Proposal builder");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [tone, setTone] = useState<"professional" | "warm" | "concise">("professional");
  const [ask, setAsk] = useState("");
  const [loiNotes, setLoiNotes] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const [revision, setRevision] = useState<{ revised: string; changes: string[] } | null>(null);

  const update = (patch: Partial<StudioSession>) => onChange({ ...session, ...patch });
  const requirements = session.analysis?.requirements ?? [];
  const answersByRequirement = useMemo(() => {
    const grouped: Record<string, string[]> = {};
    session.questions.forEach((question, index) => { (grouped[question.requirementId] ??= []).push(session.answers[String(index)] ?? ""); });
    return grouped;
  }, [session.questions, session.answers]);
  const progress = coverage(requirements, answersByRequirement, Object.keys(session.drafts));

  async function run<T>(label: string, task: () => Promise<{ result: T; usage: { calls: number; inputTokens: number; outputTokens: number; providers: string[] } }>, apply: (result: T) => Partial<StudioSession> | void) {
    setBusy(label);
    setError("");
    try {
      const { result, usage } = await task();
      const patch = apply(result) ?? {};
      update({ ...patch, usage: `${usage.calls} AI call${usage.calls === 1 ? "" : "s"} · ${usage.inputTokens + usage.outputTokens} tokens · ${usage.providers.join(", ")}` });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "AI assistance is unavailable.");
    } finally {
      setBusy("");
    }
  }

  const analyze = () => run<RfpAnalysis>("analyze", () => callStudio({ action: "analyze", title: session.title, funder: session.funder, text: session.rfpText }), (analysis) => ({ analysis, questions: [], answers: {}, drafts: {}, review: null }));
  const askCoach = () => run<{ questions: Question[] }>("coach", () => callStudio({ action: "coach", requirements, profile }), ({ questions }) => ({ questions, answers: {} }));
  const draft = (requirement: Requirement) => run<{ draft: string; openQuestions: string[]; factReferences: string[]; notes: string[] }>(`draft:${requirement.id}`, () => callStudio({ action: "draft", requirement, funder: session.funder, opportunity: session.title, answers: answersByRequirement[requirement.id] ?? [], existingDraft: session.drafts[requirement.id]?.text ?? "", profile }), (result) => ({ drafts: { ...session.drafts, [requirement.id]: { text: result.draft, openQuestions: result.openQuestions, factReferences: result.factReferences, notes: result.notes } } }));
  const writeLoi = () => run<Loi>("loi", () => callStudio({ action: "loi", funder: session.funder, opportunity: session.title, tone, ask, notes: loiNotes, profile }), (loi) => ({ loi }));
  const runReview = () => { setRevision(null); setPicked([]); return run<Review>("review", () => callStudio({ action: "review", proposal: session.proposalText, opportunity: session.title, funder: session.funder, source: session.grant ? "Grants.gov" : "Other", requirements, profile }), (review) => ({ review })); };
  const revise = () => run<{ revised: string; changes: string[] }>("revise", () => callStudio({ action: "revise", proposal: session.proposalText, findings: picked.map((index) => session.review!.consensus[index]).map(({ issue, fix }) => ({ issue, fix })), profile }), (result) => { setRevision(result); });

  const assembled = () => requirements.filter((item) => session.drafts[item.id]).map((item) => `${item.title}\n${session.drafts[item.id].text}`).join("\n\n");
  const exportMeta = [`Funder: ${session.funder}`, "Draft generated with AI assistance. Review and verify every statement before use."];

  return <div className="studio">
    <div className="view-summary"><div><label className="eyebrow-label">AI GRANT STUDIO</label><h2>{session.title || "Start a proposal"}</h2><p>{session.funder || "Pick an opportunity from Live search, or paste a funding announcement below."}</p></div><span className="draft-status"><i /> AI DRAFTS · HUMAN REVIEW REQUIRED</span></div>
    <div className="tabs">{TABS.map((name) => <button key={name} className={tab === name ? "active" : ""} onClick={() => setTab(name)}>{name}</button>)}</div>
    {error && <p className="ai-error" role="alert">{error}</p>}
    {session.usage && <p className="studio-usage">{session.usage}</p>}

    {tab === "Proposal builder" && <div className="studio-builder">
      <section className="surface studio-step"><div className="studio-step-title"><span>1</span><div><h3>Funding announcement</h3><p>The AI reads this text to list every required section, criterion, attachment, and compliance item.</p></div></div>
        <div className="studio-fields"><label>Opportunity title<input value={session.title} onChange={(event) => update({ title: event.target.value })} maxLength={300} /></label><label>Funder<input value={session.funder} onChange={(event) => update({ funder: event.target.value })} maxLength={300} /></label></div>
        <label className="studio-textarea">Announcement or guidelines text<textarea rows={7} value={session.rfpText} onChange={(event) => update({ rfpText: event.target.value })} maxLength={30000} placeholder="Paste the funding announcement, RFP, or guidelines here." /></label>
        {session.grant && <p className="studio-hint">Grants.gov publishes a synopsis for each listing. For complete requirement extraction, paste the full announcement text from the official listing.</p>}
        <button className="action-primary" disabled={busy !== "" || session.rfpText.trim().length < 20 || session.title.trim().length < 2} onClick={analyze}><Sparkles size={15} />{busy === "analyze" ? "Reading…" : "Analyze requirements"}</button></section>

      {session.analysis && <section className="surface studio-step"><div className="studio-step-title"><span>2</span><div><h3>Requirements and coverage</h3><p>{session.analysis.summary}</p></div></div>
        <div className="coverage-bar"><div><b>{progress.percent}% of required items addressed</b><small>{progress.addressed} of {progress.total} required · counts items you answered or drafted</small></div><i><b style={{ width: `${progress.percent}%` }} /></i></div>
        {session.analysis.keyDates.length > 0 && <p className="studio-hint"><b>Dates:</b> {session.analysis.keyDates.join(" · ")}</p>}
        {session.analysis.eligibilityNotes.length > 0 && <p className="studio-hint"><b>Eligibility notes:</b> {session.analysis.eligibilityNotes.join(" · ")}</p>}
        <button className="secondary-action ai-action" disabled={busy !== ""} onClick={askCoach}><Users size={14} />{busy === "coach" ? "Preparing questions…" : session.questions.length ? "Ask coach again" : "Start coach Q&A"}</button>
        <div className="requirement-list">{requirements.map((requirement) => {
          const questions = session.questions.map((question, index) => ({ question, index })).filter(({ question }) => question.requirementId === requirement.id);
          const draftState = session.drafts[requirement.id];
          const addressed = draftState || (answersByRequirement[requirement.id] ?? []).some((value) => value.trim());
          return <article className="requirement" key={requirement.id}>
            <div className="requirement-head"><span className={`section-indicator ${addressed ? "done" : ""}`}>{addressed ? <Check size={12} /> : null}</span><div><b>{requirement.title}</b><small>{requirement.kind}{requirement.required ? " · required" : " · optional"}{requirement.limit ? ` · ${requirement.limit}` : ""}</small></div>
              {WRITABLE.includes(requirement.kind) && <button className="secondary-action ai-action" disabled={busy !== ""} onClick={() => draft(requirement)}><Sparkles size={13} />{busy === `draft:${requirement.id}` ? "Drafting…" : draftState ? "Redraft" : "Draft section"}</button>}</div>
            <p>{requirement.description}</p>
            {questions.map(({ question, index }) => <label className="coach-question" key={index}>{question.question}<textarea rows={2} value={session.answers[String(index)] ?? ""} onChange={(event) => update({ answers: { ...session.answers, [String(index)]: event.target.value } })} placeholder="Your answer (only facts you can support)" maxLength={2000} /></label>)}
            {draftState && <div className="section-draft"><textarea aria-label={`${requirement.title} draft`} rows={8} value={draftState.text} onChange={(event) => update({ drafts: { ...session.drafts, [requirement.id]: { ...draftState, text: event.target.value } } })} />
              {draftState.openQuestions.length > 0 && <div className="draft-flag"><LockKeyhole size={13} /><span><b>Needs your input</b>{draftState.openQuestions.join(" · ")}</span></div>}
              {draftState.factReferences.length > 0 && <small className="draft-facts">Facts used: {draftState.factReferences.join(" · ")}</small>}
              {draftState.notes.map((note) => <small className="draft-facts" key={note}>{note}</small>)}</div>}
          </article>;
        })}</div>
        <div className="studio-footer"><button className="secondary-action" disabled={!Object.keys(session.drafts).length} onClick={() => { update({ proposalText: assembled() }); setTab("Review board"); }}><FileText size={14} /> Assemble and review</button><button className="secondary-action" disabled={!Object.keys(session.drafts).length} onClick={() => download(session.title || "Proposal", assembled(), exportMeta)}><Download size={14} /> Export DOCX</button></div></section>}
    </div>}

    {tab === "Letter of inquiry" && <section className="surface studio-step"><div className="studio-step-title"><span><FileText size={13} /></span><div><h3>Letter of inquiry</h3><p>A short introduction to a funder, grounded in your profile. Funder relationships are only stated if you provide them in the notes.</p></div></div>
      <div className="studio-fields"><label>Funder<input value={session.funder} onChange={(event) => update({ funder: event.target.value })} maxLength={300} /></label><label>Tone<select value={tone} onChange={(event) => setTone(event.target.value as typeof tone)}><option value="professional">Professional</option><option value="warm">Warm</option><option value="concise">Concise</option></select></label></div>
      <label className="studio-textarea">Support you are requesting<input value={ask} onChange={(event) => setAsk(event.target.value)} maxLength={600} placeholder="e.g. $75,000 over two years to expand mentoring" /></label>
      <label className="studio-textarea">Notes for the AI (optional)<textarea rows={3} value={loiNotes} onChange={(event) => setLoiNotes(event.target.value)} maxLength={3000} placeholder="Anything the funder should know, such as a prior conversation or a program they funded" /></label>
      <button className="action-primary" disabled={busy !== "" || session.funder.trim().length < 2} onClick={writeLoi}><Sparkles size={15} />{busy === "loi" ? "Writing…" : "Write letter"}</button>
      {session.loi && <div className="section-draft"><label className="studio-textarea">Subject<input value={session.loi.subject} onChange={(event) => update({ loi: { ...session.loi!, subject: event.target.value } })} /></label><textarea aria-label="Letter body" rows={14} value={session.loi.body} onChange={(event) => update({ loi: { ...session.loi!, body: event.target.value } })} />
        {session.loi.openQuestions.length > 0 && <div className="draft-flag"><LockKeyhole size={13} /><span><b>Needs your input</b>{session.loi.openQuestions.join(" · ")}</span></div>}
        <div className="studio-footer"><button className="secondary-action" onClick={() => download(`LOI ${session.funder}`, `${session.loi!.subject}\n${session.loi!.body}`, exportMeta)}><Download size={14} /> Export DOCX</button></div></div>}
    </section>}

    {tab === "Review board" && <section className="surface studio-step"><div className="studio-step-title"><span><Users size={13} /></span><div><h3>Review board</h3><p>Independent reviewers critique the draft from different roles, then a chair merges overlapping concerns. Reviewers use every configured AI provider.</p></div></div>
      <label className="studio-textarea">Proposal text to review<textarea rows={10} value={session.proposalText} onChange={(event) => update({ proposalText: event.target.value })} maxLength={30000} placeholder="Assemble section drafts from the Proposal builder, or paste a draft here." /></label>
      <div className="studio-footer"><button className="secondary-action" disabled={!Object.keys(session.drafts).length} onClick={() => update({ proposalText: assembled() })}>Load section drafts</button><button className="action-primary" disabled={busy !== "" || session.proposalText.trim().length < 40} onClick={runReview}><Sparkles size={15} />{busy === "review" ? "Panel reviewing…" : "Run review board"}</button></div>
      {session.review && <div className="review-results"><p className="review-summary">{session.review.summary}</p>
        <div className="reviewer-chips">{session.review.reviewers.map((reviewer) => <span key={reviewer.role}><b>{reviewer.role}</b><small>{reviewer.provider} · {reviewer.findings.length} findings</small></span>)}</div>
        <h4>Consensus findings</h4>
        {session.review.consensus.length === 0 && <p className="studio-hint">The panel raised no consensus issues.</p>}
        {session.review.consensus.map((finding, index) => <label className={`finding ${finding.severity}`} key={`${index}-${finding.issue}`}><input type="checkbox" checked={picked.includes(index)} onChange={() => setPicked((current) => current.includes(index) ? current.filter((value) => value !== index) : [...current, index])} /><span><b>{finding.issue}</b><em>Fix: {finding.fix}</em><small>{finding.severity} · raised by {finding.raisedBy.join(", ")} ({finding.agreement})</small></span></label>)}
        <button className="action-primary" disabled={busy !== "" || picked.length === 0} onClick={revise}><Sparkles size={15} />{busy === "revise" ? "Revising…" : `Revise for ${picked.length} selected`}</button>
        {revision && <div className="ai-result"><div className="ai-result-title"><span><Sparkles size={14} /><b>Proposed revision</b></span><small>Review before use</small></div><div className="ai-generated-text">{revision.revised}</div>{revision.changes.length > 0 && <div className="ai-result-meta"><div><b>Changes and gaps</b>{revision.changes.map((change) => <span key={change}>• {change}</span>)}</div></div>}<div className="ai-result-actions"><button className="secondary-action" onClick={() => setRevision(null)}>Dismiss</button><button className="action-primary" onClick={() => { update({ proposalText: revision.revised, review: null }); setRevision(null); setPicked([]); }}>Use revision</button></div></div>}
        <div className="studio-footer"><button className="secondary-action" onClick={() => download(session.title || "Proposal", session.proposalText, exportMeta)}><Download size={14} /> Export DOCX</button></div>
        <p className="studio-hint">The panel critiques the writing; it does not predict whether you will win and cannot approve a proposal.</p></div>}
    </section>}
  </div>;
}
