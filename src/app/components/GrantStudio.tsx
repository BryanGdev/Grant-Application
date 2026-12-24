"use client";

import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Check, Download, FileText, LockKeyhole, Sparkles, Users } from "lucide-react";
import type { OrganizationContext } from "@/lib/ai-assist";
import type { Requirement, RfpAnalysis, ReviewFinding } from "@/lib/ai-studio";
import { coverage } from "@/lib/ai-studio";
import type { GrantDetail } from "@/lib/grants-gov";
import ProposalLibrary from "./ProposalLibrary";
import type { PipelineItem } from "@/lib/pipeline";
import type { ProposalWorkspaceDraft } from "@/lib/proposal-workspace";

type Draft = { text: string; openQuestions: string[]; factReferences: string[]; notes: string[] };
type Question = { requirementId: string; question: string };
type Review = { reviewers: { role: string; provider: string; strengths: string[]; findings: { severity: string; issue: string; fix: string }[] }[]; summary: string; consensus: ReviewFinding[] };
type Loi = { subject: string; body: string; openQuestions: string[]; factReferences: string[] };

export type StudioSession = {
  grant: GrantDetail | null;
  opportunityId?: string;
  title: string;
  funder: string;
  rfpText: string;
  analysis: RfpAnalysis | null;
  questions: Question[];
  answers: Record<string, string>;
  followUpAnswers?: Record<string, Record<string, string>>;
  loiFollowUpAnswers?: Record<string, string>;
  drafts: Record<string, Draft>;
  proposalText: string;
  review: Review | null;
  reviewedProposalText?: string;
  loi: Loi | null;
  usage: string;
};

export const emptyStudioSession: StudioSession = { grant: null, title: "", funder: "", rfpText: "", analysis: null, questions: [], answers: {}, followUpAnswers: {}, loiFollowUpAnswers: {}, drafts: {}, proposalText: "", review: null, loi: null, usage: "" };

export function sessionFromGrant(grant: GrantDetail): StudioSession {
  const lines = [grant.summary, grant.eligibilityText && `Eligibility: ${grant.eligibilityText}`, grant.applicantTypes.length ? `Eligible applicant types: ${grant.applicantTypes.join("; ")}` : "", grant.awardCeiling ? `Award ceiling: $${grant.awardCeiling.toLocaleString()}` : "", grant.deadline ? `Deadline: ${grant.deadline}` : "", grant.costSharing ? "Cost sharing or matching is required." : ""];
  return { ...emptyStudioSession, grant, title: grant.title, funder: grant.funder, rfpText: lines.filter(Boolean).join("\n\n") };
}

const TABS = ["Proposal builder", "Letter of inquiry", "Review board"] as const;
const WRITABLE: Requirement["kind"][] = ["section", "criterion", "budget"];

export function answeredFollowUps(questions: string[], answers: Record<string, string>) {
  return questions.flatMap((question) => answers[question]?.trim() ? [{ question, answer: answers[question].trim() }] : []).slice(0, 12);
}

export function remainingFollowUps(previous: string[], submitted: { question: string }[], next: string[]) {
  const answered = new Set(submitted.map(({ question }) => question));
  return [...new Set([...previous.filter((question) => !answered.has(question)), ...next])];
}

function FollowUpQuestions({ questions, answers, onAnswer, onSubmit, busy, label }: {
  questions: string[]; answers: Record<string, string>; onAnswer: (question: string, value: string) => void;
  onSubmit: () => void; busy: boolean; label: string;
}) {
  const filled = answeredFollowUps(questions, answers);
  return <div className="studio-followups">
    <div className="draft-flag"><LockKeyhole size={13} /><span><b>Needs your input</b>Answer what you can, then update the {label}. Unanswered questions will remain visible.</span></div>
    {questions.map((question, index) => <label className="coach-question" key={`${index}:${question}`}>{question}
      <textarea rows={2} value={answers[question] ?? ""} onChange={(event) => onAnswer(question, event.target.value)} disabled={busy} maxLength={2000} placeholder="Your answer (only facts you can support)" />
    </label>)}
    {questions.length > 12 && <p className="studio-hint">Up to 12 answered questions are added per update; remaining answers are kept for the next update.</p>}
    <button className="secondary-action ai-action" disabled={busy || filled.length === 0} onClick={onSubmit}><Sparkles size={13} />{busy ? `Updating ${label}…` : `Update ${label} with answers`}</button>
  </div>;
}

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

export default function GrantStudio({ profile, session, onChange, opportunities = [], canStore = false, onOpenProposal }: { profile: OrganizationContext; session: StudioSession; onChange: Dispatch<SetStateAction<StudioSession>>; opportunities?: PipelineItem[]; canStore?: boolean; onOpenProposal?: (draft: ProposalWorkspaceDraft) => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>(session.proposalText ? "Review board" : "Proposal builder");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [tone, setTone] = useState<"professional" | "warm" | "concise">("professional");
  const [ask, setAsk] = useState("");
  const [loiNotes, setLoiNotes] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const [revision, setRevision] = useState<{ revised: string; changes: string[]; baseText: string; information: Record<number, string>; indexes: number[]; applied: boolean } | null>(null);
  const [findingInformation, setFindingInformation] = useState<Record<number, string>>({});

  const mounted = useRef(false);
  const latestSession = useRef(session);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { latestSession.current = session; }, [session]);
  const update = (patch: Partial<StudioSession>) => onChange((current) => ({ ...current, ...patch }));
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
      if (!mounted.current) return;
      if (latestSession.current !== session) {
        setError("Your Studio work changed while the AI was working. Nothing was replaced; please try again.");
        return;
      }
      const patch = apply(result) ?? {};
      onChange((current) => current === session ? { ...current, ...patch, usage: `${usage.calls} AI call${usage.calls === 1 ? "" : "s"} · ${usage.inputTokens + usage.outputTokens} tokens · ${usage.providers.join(", ")}` } : current);
    } catch (caught) {
      if (mounted.current) setError(caught instanceof Error ? caught.message : "AI assistance is unavailable.");
    } finally {
      if (mounted.current) setBusy("");
    }
  }

  const analyze = () => run<RfpAnalysis>("analyze", () => callStudio({ action: "analyze", title: session.title, funder: session.funder, text: session.rfpText }), (analysis) => ({ analysis, questions: [], answers: {}, followUpAnswers: {}, drafts: {}, review: null }));
  const askCoach = () => run<{ questions: Question[] }>("coach", () => callStudio({ action: "coach", requirements, profile }), ({ questions }) => ({ questions, answers: {} }));
  const draft = (requirement: Requirement) => {
    const previous = session.drafts[requirement.id];
    const coachAnswers = answersByRequirement[requirement.id] ?? [];
    const savedAnswers = session.followUpAnswers?.[requirement.id] ?? {};
    const followUpAnswers = answeredFollowUps(previous?.openQuestions ?? [], savedAnswers);
    return run<{ draft: string; openQuestions: string[]; factReferences: string[]; notes: string[] }>(`draft:${requirement.id}`,
      () => callStudio({ action: "draft", requirement, funder: session.funder, opportunity: session.title, answers: coachAnswers, followUpAnswers, existingDraft: previous?.text ?? "", profile }),
      (result) => {
        const openQuestions = remainingFollowUps(previous?.openQuestions ?? [], followUpAnswers, result.openQuestions);
        const retainedAnswers = Object.fromEntries(Object.entries(savedAnswers).filter(([question]) => openQuestions.includes(question)));
        return { drafts: { ...session.drafts, [requirement.id]: { text: result.draft, openQuestions, factReferences: result.factReferences, notes: result.notes } }, followUpAnswers: { ...session.followUpAnswers, [requirement.id]: retainedAnswers } };
      });
  };
  const writeLoi = () => {
    const previous = session.loi;
    const savedAnswers = session.loiFollowUpAnswers ?? {};
    const followUpAnswers = answeredFollowUps(previous?.openQuestions ?? [], savedAnswers);
    return run<Loi>("loi", () => callStudio({ action: "loi", funder: session.funder, opportunity: session.title, tone, ask, notes: loiNotes, profile, followUpAnswers, ...(previous ? { existingLoi: { subject: previous.subject, body: previous.body } } : {}) }), (loi) => {
      const openQuestions = remainingFollowUps(previous?.openQuestions ?? [], followUpAnswers, loi.openQuestions);
      return { loi: { ...loi, openQuestions }, loiFollowUpAnswers: Object.fromEntries(Object.entries(savedAnswers).filter(([question]) => openQuestions.includes(question))) };
    });
  };
  const runReview = () => run<Review>("review", () => callStudio({ action: "review", proposal: session.proposalText, opportunity: session.title, funder: session.funder, source: session.grant ? "Grants.gov" : "Other", requirements, profile }), (review) => {
    setRevision(null); setPicked([]); setFindingInformation({});
    return { review, reviewedProposalText: session.proposalText };
  });
  const revise = (indexes: number[]) => run<{ revised: string; changes: string[] }>("revise", () => callStudio({
    action: "revise", proposal: session.proposalText,
    findings: indexes.map((index) => {
      const { issue, fix } = session.review!.consensus[index];
      return { issue, fix, information: (findingInformation[index] ?? "").trim() };
    }), profile,
  }), (result) => { setRevision({ ...result, baseText: session.proposalText, information: findingInformation, indexes, applied: false }); });

  const exportProposal = async () => {
    setError("");
    try { await download(session.title || "Proposal", session.proposalText, []); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Could not create the document."); }
  };
  const revisionOutdated = revision !== null && (revision.baseText !== session.proposalText || revision.indexes.some((index) => (revision.information[index] ?? "").trim() !== (findingInformation[index] ?? "").trim()));

  const assembled = () => requirements.filter((item) => session.drafts[item.id]).map((item) => `${item.title}\n${session.drafts[item.id].text}`).join("\n\n");
  const loadSections = () => {
    const text = assembled();
    if (session.proposalText && session.proposalText !== text && !window.confirm("Replace the review board text with the current section drafts? Any edits made there will be lost.")) return false;
    update({ proposalText: text, review: null });
    return true;
  };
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
              {WRITABLE.includes(requirement.kind) && <button className="secondary-action ai-action" disabled={busy !== ""} onClick={() => draft(requirement)}><Sparkles size={13} />{busy === `draft:${requirement.id}` ? "Updating…" : draftState ? "Update draft" : "Draft section"}</button>}</div>
            <p>{requirement.description}</p>
            {questions.map(({ question, index }) => <label className="coach-question" key={index}>{question.question}<textarea rows={2} value={session.answers[String(index)] ?? ""} onChange={(event) => update({ answers: { ...session.answers, [String(index)]: event.target.value } })} disabled={busy !== ""} placeholder="Your answer (only facts you can support)" maxLength={2000} /></label>)}
            {draftState && questions.length > 0 && <p className="studio-hint">Changed a coach answer? Select Update draft to incorporate it.</p>}
            {draftState && <div className="section-draft"><textarea aria-label={`${requirement.title} draft`} rows={8} value={draftState.text} disabled={busy !== ""} onChange={(event) => update({ drafts: { ...session.drafts, [requirement.id]: { ...draftState, text: event.target.value } } })} maxLength={12000} />
              {draftState.openQuestions.length > 0 && <FollowUpQuestions questions={draftState.openQuestions} answers={session.followUpAnswers?.[requirement.id] ?? {}} busy={busy !== ""} label="draft" onAnswer={(question, value) => update({ followUpAnswers: { ...session.followUpAnswers, [requirement.id]: { ...session.followUpAnswers?.[requirement.id], [question]: value } } })} onSubmit={() => draft(requirement)} />}
              {draftState.factReferences.length > 0 && <small className="draft-facts">Facts used: {draftState.factReferences.join(" · ")}</small>}
              {draftState.notes.map((note) => <small className="draft-facts" key={note}>{note}</small>)}</div>}
          </article>;
        })}</div>
        <p className="studio-hint">Section updates do not replace review board text. Use Assemble and review to load the latest sections.</p>
        <div className="studio-footer"><button className="secondary-action" disabled={busy !== "" || !Object.keys(session.drafts).length} onClick={() => { if (loadSections()) setTab("Review board"); }}><FileText size={14} /> Assemble and review</button><button className="secondary-action" disabled={!Object.keys(session.drafts).length} onClick={() => download(session.title || "Proposal", assembled(), exportMeta)}><Download size={14} /> Export DOCX</button></div></section>}
    </div>}

    {tab === "Letter of inquiry" && <section className="surface studio-step"><div className="studio-step-title"><span><FileText size={13} /></span><div><h3>Letter of inquiry</h3><p>A short introduction to a funder, grounded in your profile. Funder relationships are only stated if you provide them in the notes.</p></div></div>
      <div className="studio-fields"><label>Funder<input value={session.funder} onChange={(event) => update({ funder: event.target.value })} maxLength={300} /></label><label>Tone<select value={tone} onChange={(event) => setTone(event.target.value as typeof tone)}><option value="professional">Professional</option><option value="warm">Warm</option><option value="concise">Concise</option></select></label></div>
      <label className="studio-textarea">Support you are requesting<input value={ask} onChange={(event) => setAsk(event.target.value)} maxLength={600} placeholder="e.g. $75,000 over two years to expand mentoring" /></label>
      <label className="studio-textarea">Notes for the AI (optional)<textarea rows={3} value={loiNotes} onChange={(event) => setLoiNotes(event.target.value)} maxLength={3000} placeholder="Anything the funder should know, such as a prior conversation or a program they funded" /></label>
      <button className="action-primary" disabled={busy !== "" || session.funder.trim().length < 2} onClick={writeLoi}><Sparkles size={15} />{busy === "loi" ? "Writing…" : session.loi ? "Update letter" : "Write letter"}</button>
      {session.loi && <div className="section-draft"><label className="studio-textarea">Subject<input value={session.loi.subject} disabled={busy !== ""} maxLength={200} onChange={(event) => update({ loi: { ...session.loi!, subject: event.target.value } })} /></label><textarea aria-label="Letter body" rows={14} value={session.loi.body} disabled={busy !== ""} maxLength={9000} onChange={(event) => update({ loi: { ...session.loi!, body: event.target.value } })} />
        {session.loi.openQuestions.length > 0 && <FollowUpQuestions questions={session.loi.openQuestions} answers={session.loiFollowUpAnswers ?? {}} busy={busy !== ""} label="letter" onAnswer={(question, value) => update({ loiFollowUpAnswers: { ...session.loiFollowUpAnswers, [question]: value } })} onSubmit={writeLoi} />}
        <div className="studio-footer"><button className="secondary-action" onClick={() => download(`LOI ${session.funder}`, `${session.loi!.subject}\n${session.loi!.body}`, exportMeta)}><Download size={14} /> Export DOCX</button></div></div>}
    </section>}

    {tab === "Review board" && <section className="surface studio-step"><div className="studio-step-title"><span><Users size={13} /></span><div><h3>Review board</h3><p>Independent reviewers critique the draft from different roles, then a chair merges overlapping concerns. Reviewers use every configured AI provider.</p></div></div>
      <label className="studio-textarea">Proposal text to review<textarea rows={10} value={session.proposalText} onChange={(event) => update({ proposalText: event.target.value })} maxLength={30000} placeholder="Assemble section drafts from the Proposal builder, or paste a draft here." /></label>
      <div className="studio-footer"><button className="secondary-action" disabled={busy !== "" || !Object.keys(session.drafts).length} onClick={loadSections}>Load section drafts</button><button className="action-primary" disabled={busy !== "" || session.proposalText.trim().length < 40} onClick={runReview}><Sparkles size={15} />{busy === "review" ? "Panel reviewing…" : session.review ? "Run review board again" : "Run review board"}</button></div>
      {session.review && <div className="review-results"><p className="review-summary">{session.review.summary}</p>
        <div className="reviewer-chips">{session.review.reviewers.map((reviewer) => <span key={reviewer.role}><b>{reviewer.role}</b><small>{reviewer.provider} · {reviewer.findings.length} findings</small></span>)}</div>
        <h4>Consensus findings</h4>
        {session.reviewedProposalText !== session.proposalText && <p className="studio-hint" role="status">The proposal has changed since this review. These findings may be out of date; run the review board again to assess the current text.</p>}
        {session.review.consensus.length === 0 && <p className="studio-hint">The panel raised no consensus issues.</p>}
        {session.review.consensus.length > 0 && <><p className="studio-hint">Add any known facts below. AI can improve the writing, but cannot supply missing facts, attachments, or approvals for you.</p>
          <div className="studio-footer"><button className="action-primary" disabled={busy !== ""} onClick={() => revise(session.review!.consensus.map((_, index) => index))}><Sparkles size={15} />{busy === "revise" ? "Preparing revision…" : "Address all findings with AI"}</button><button className="secondary-action" disabled={busy !== "" || picked.length === 0} onClick={() => revise(picked)}><Sparkles size={14} />{`Address ${picked.length} selected`}</button></div></>}
        {session.review.consensus.map((finding, index) => <div className="studio-finding" key={`${index}-${finding.issue}`}><label className={`finding ${finding.severity}`}><input type="checkbox" checked={picked.includes(index)} disabled={busy !== ""} onChange={() => setPicked((current) => current.includes(index) ? current.filter((value) => value !== index) : [...current, index])} /><span><b>{finding.issue}</b><em>Fix: {finding.fix}</em><small>{finding.severity} · raised by {finding.raisedBy.join(", ")} ({finding.agreement})</small></span></label><label className="coach-question">Information for this finding (optional)<textarea aria-label={`Information for ${finding.issue}`} rows={2} maxLength={2000} disabled={busy !== ""} value={findingInformation[index] ?? ""} onChange={(event) => setFindingInformation((current) => ({ ...current, [index]: event.target.value }))} placeholder="Provide facts or context the AI can use" /></label></div>)}
        {revision && <div className="ai-result"><div className="ai-result-title"><span><Sparkles size={14} /><b>{revision.applied ? "Applied revision" : "Proposed revision"}</b></span><small>Review and verify before use</small></div>{!revision.applied && <div className="ai-generated-text">{revision.revised}</div>}{revision.changes.length > 0 && <div className="ai-result-meta"><div><b>Changes and outstanding gaps reported by AI</b>{revision.changes.map((change, index) => <span key={`${index}-${change}`}>• {change}</span>)}</div></div>}{!revision.applied && revisionOutdated && <p className="studio-hint">The proposal or supplied information changed after this revision was generated. Request a new revision before applying it.</p>}<div className="ai-result-actions"><button className="secondary-action" onClick={() => setRevision(null)}>Dismiss</button>{!revision.applied && <button className="action-primary" disabled={busy !== "" || revisionOutdated} onClick={() => { update({ proposalText: revision.revised }); setRevision({ ...revision, applied: true }); setPicked([]); }}>Use revision</button>}</div></div>}
        <p className="studio-hint">The panel critiques the writing; it does not predict whether you will win and cannot approve a proposal.</p></div>}
      {revision && !revision.applied && <p className="studio-hint">The proposed revision is not in the current proposal until you select Use revision. Saving and downloading use the current proposal text.</p>}
      <div className="studio-footer"><button className="secondary-action" disabled={busy !== "" || !session.proposalText.trim()} onClick={exportProposal}><Download size={14} /> Download proposal DOCX</button></div>
      <p className="studio-hint">Review the current proposal, outstanding gaps, funder instructions, and required attachments before submission. Saving or downloading does not approve or submit it.</p>
    </section>}
    <p className="studio-hint">The current proposal below uses the Review Board text when present; otherwise it uses the assembled section drafts. Load section drafts in the Review Board to update its text.</p><ProposalLibrary key={session.opportunityId ?? "unlinked"} draft={{ title: session.title.trim() || "Untitled proposal", funder: session.funder, section: "Full proposal", text: session.proposalText.trim() ? session.proposalText : assembled(), ...(session.opportunityId ? { opportunityId: session.opportunityId } : {}) }} opportunities={opportunities} allowStorage={canStore} onOpen={onOpenProposal} />
  </div>;
}
