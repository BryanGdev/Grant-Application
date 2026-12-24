"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Download, FileCheck2, LockKeyhole, Plus } from "lucide-react";
import { emptySubmissionDetails, moveStage, PipelineItemSchema, PipelineSchema, STAGE_LABELS, SubmissionDetailsSchema, type PipelineItem, type SubmissionDetails } from "@/lib/pipeline";

type Editor = { id: string | null; title: string; funder: string; deadline: string; submission: SubmissionDetails };
type Filter = "all" | "preparing" | "submitted" | "decided";
const preparing = (item: PipelineItem) => ["prospect", "evaluating", "drafting", "in_review"].includes(item.stage);
const methods = { unknown: "Not specified", portal: "Online portal", email: "Email", other: "Other" } as const;

export function submissionCsv(items: PipelineItem[]) {
  const escape = (value: string) => {
    const safe = /^[\s]*[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const rows = [
    ["Opportunity", "Funder", "Stage", "Deadline", "Submission method", "Destination", "Submitted on", "Submission evidence", "Document checklist", "Notes"],
    ...items.map((item) => [item.title, item.funder, STAGE_LABELS[item.stage], item.deadline ?? "", methods[item.submission?.method ?? "unknown"], item.submission?.destination ?? "", item.submissionRecord?.submittedOn ?? "", item.submissionRecord?.evidence ?? (item.stage === "submitted" ? item.evidence : ""), item.submission?.documents.map((doc) => `${doc.name} (${doc.ready ? "ready" : "needed"}${doc.sent ? ", sent externally" : ""})`).join("; ") ?? "", item.submission?.notes ?? ""]),
  ];
  return rows.map((row) => row.map(escape).join(",")).join("\r\n");
}

export default function SubmissionTracker({ items, busy, onChange, onFind }: { items: PipelineItem[]; busy: boolean; onChange: (items: PipelineItem[]) => void; onFind?: () => void }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [editorBaseline, setEditorBaseline] = useState("");
  const [newDocument, setNewDocument] = useState("");
  const [recording, setRecording] = useState<string | null>(null);
  const [evidence, setEvidence] = useState("");
  const [submittedOn, setSubmittedOn] = useState("");
  const [error, setError] = useState("");
  const visible = items.filter((item) => filter === "all" || (filter === "preparing" && preparing(item)) || (filter === "submitted" && item.stage === "submitted") || (filter === "decided" && (item.stage === "awarded" || item.stage === "declined")));
  const formDirty = Boolean((editor && (JSON.stringify(editor) !== editorBaseline || newDocument.trim())) || (recording && (evidence.trim() || submittedOn)));
  useEffect(() => {
    if (!formDirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [formDirty]);

  function canDiscard() {
    return !formDirty || window.confirm("Discard the unsaved submission details in this form?");
  }

  function edit(item?: PipelineItem) {
    if (!canDiscard()) return;
    setError(""); setRecording(null); setNewDocument("");
    const next = item ? { id: item.id, title: item.title, funder: item.funder, deadline: item.deadline ?? "", submission: item.submission ?? emptySubmissionDetails } : { id: null, title: "", funder: "", deadline: "", submission: emptySubmissionDetails };
    setEditor(next); setEditorBaseline(JSON.stringify(next));
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy) return;
    const pendingDocument = newDocument.trim();
    const submission = SubmissionDetailsSchema.safeParse(pendingDocument
      ? { ...editor.submission, documents: [...editor.submission.documents, { name: pendingDocument, ready: false }] }
      : editor.submission);
    if (!submission.success) { setError(submission.error.issues[0]?.message || "Check the submission details."); return; }
    const previous = items.find((item) => item.id === editor.id);
    if (editor.id && !previous) { setError("This application is no longer in the pipeline. Reload and try again."); return; }
    let id = editor.id;
    if (!id) {
      try { id = `manual:${crypto.randomUUID()}`; }
      catch { setError("Could not create an application ID. Please try again."); return; }
    }
    const item = previous
      ? { ...previous, ...(previous.source === "Manual entry" ? { title: editor.title.trim(), funder: editor.funder.trim(), deadline: editor.deadline || null } : {}), submission: submission.data }
      : { id, title: editor.title.trim(), funder: editor.funder.trim(), deadline: editor.deadline || null, source: "Manual entry", sourceUrl: null, stage: "prospect" as const, requestedAmount: null, awardedAmount: null, evidence: "", fitScore: null, addedAt: new Date().toISOString().slice(0, 10), submission: submission.data };
    const parsed = PipelineItemSchema.safeParse(item);
    if (!parsed.success) { setError(parsed.error.issues[0]?.message || "Check the application details."); return; }
    const updated = previous ? items.map((entry) => entry.id === previous.id ? parsed.data : entry) : [...items, parsed.data];
    if (!PipelineSchema.safeParse(updated).success) { setError("The pipeline cannot hold another application or contains invalid data."); return; }
    if (new TextEncoder().encode(JSON.stringify({ items: updated, version: 999999999 })).length > 1_000_000) { setError("The shared pipeline is too large to save these details. Reduce the checklist or notes."); return; }
    onChange(updated);
    setEditor(null); setError("");
  }

  function record(item: PipelineItem) {
    try {
      const updated = moveStage(item, "submitted", evidence, null, submittedOn || null);
      onChange(items.map((entry) => entry.id === item.id ? updated : entry));
      setRecording(null); setEvidence(""); setSubmittedOn(""); setError("");
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Could not record this submission."); }
  }

  function exportCsv() {
    const url = URL.createObjectURL(new Blob([submissionCsv(items)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url; link.download = "konnectgrant-submissions.csv"; link.click(); URL.revokeObjectURL(url);
  }

  const setSubmission = (patch: Partial<SubmissionDetails>) => setEditor((current) => current ? { ...current, submission: { ...current.submission, ...patch } } : current);

  return <div className="submission-tracker">
    <div className="view-summary"><div><label className="eyebrow-label">APPLICATION STATUS</label><h2>Submission tracker</h2><p>Plan the submission, track required documents, and record what was submitted externally.</p></div><div className="live-actions"><button className="secondary-action" disabled={!items.length} onClick={exportCsv}><Download size={14} /> Export CSV</button><button className="action-primary" disabled={busy} onClick={() => edit()}><Plus size={14} /> Add application</button></div></div>
    <div className="tracker-stats">
      <article><span>In preparation</span><b>{items.filter(preparing).length}</b><small>Not recorded as submitted</small></article>
      <article><span>Submitted</span><b>{items.filter((item) => item.stage === "submitted").length}</b><small>Evidence recorded, not independently verified</small></article>
      <article><span>Decided</span><b>{items.filter((item) => item.stage === "awarded" || item.stage === "declined").length}</b><small>Recorded decisions</small></article>
      <article><span>Applications</span><b>{items.length}</b><small>Shared pipeline records</small></article>
    </div>
    <div className="tabs">{([["all", "All applications"], ["preparing", "Preparing"], ["submitted", "Submitted"], ["decided", "Decided"]] as const).map(([key, label]) => <button key={key} className={filter === key ? "active" : ""} onClick={() => setFilter(key)}>{label}</button>)}</div>
    {error && <p className="ai-error" role="alert">{error}</p>}
    {editor && <form className="surface submission-editor" onSubmit={save}>
      <h3>{editor.id ? "Edit submission details" : "Add application"}</h3>
      {(!editor.id || items.find((item) => item.id === editor.id)?.source === "Manual entry") && <>
        <label>Opportunity title<input required maxLength={1000} value={editor.title} onChange={(event) => setEditor({ ...editor, title: event.target.value })} /></label>
        <label>Funder<input maxLength={500} value={editor.funder} onChange={(event) => setEditor({ ...editor, funder: event.target.value })} /></label>
        <label>Deadline<input type="date" value={editor.deadline} onChange={(event) => setEditor({ ...editor, deadline: event.target.value })} /></label>
      </>}
      <label>Submission method<select value={editor.submission.method} onChange={(event) => setSubmission({ method: event.target.value as SubmissionDetails["method"] })}>{Object.entries(methods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>{editor.submission.method === "portal" ? "Portal URL" : editor.submission.method === "email" ? "Recipient email" : "Submission destination"}<input maxLength={2048} value={editor.submission.destination} onChange={(event) => setSubmission({ destination: event.target.value })} placeholder={editor.submission.method === "portal" ? "https://..." : editor.submission.method === "email" ? "grants@example.org" : "Optional"} /></label>
      <label>Instructions and notes<textarea rows={3} maxLength={3000} value={editor.submission.notes} onChange={(event) => setSubmission({ notes: event.target.value })} placeholder="Submission instructions, contact details, or follow-up notes" /></label>
      <div><b>Document checklist</b><p>Record readiness and what you sent externally. Files are not uploaded or sent by KonnectGrant.</p>
        {editor.submission.documents.map((doc, index) => <div className="submission-document" key={index}><b>{doc.name}</b><label><input type="checkbox" aria-label={`Mark ${doc.name} ready`} checked={doc.ready} onChange={(event) => setSubmission({ documents: editor.submission.documents.map((entry, i) => i === index ? { ...entry, ready: event.target.checked } : entry) })} /> Ready</label><label><input type="checkbox" aria-label={`Mark ${doc.name} sent externally`} checked={doc.sent ?? false} onChange={(event) => setSubmission({ documents: editor.submission.documents.map((entry, i) => i === index ? { ...entry, sent: event.target.checked } : entry) })} /> Sent externally</label><button type="button" className="secondary-action" aria-label={`Remove ${doc.name}`} onClick={() => setSubmission({ documents: editor.submission.documents.filter((_, i) => i !== index) })}>Remove</button></div>)}
        <div className="live-actions"><label>Document name<input value={newDocument} maxLength={200} onChange={(event) => setNewDocument(event.target.value)} placeholder="e.g. Budget narrative" /></label><button type="button" className="secondary-action" disabled={!newDocument.trim() || editor.submission.documents.length >= 40} onClick={() => { setSubmission({ documents: [...editor.submission.documents, { name: newDocument.trim(), ready: false }] }); setNewDocument(""); }}>Add document</button></div>
      </div>
      <p className="studio-hint">Do not enter passwords or portal credentials. Saving these details does not submit an application.</p>
      <div className="live-actions"><button className="action-primary" disabled={busy} type="submit">Save application details</button><button className="secondary-action" type="button" onClick={() => { if (canDiscard()) { setEditor(null); setError(""); } }}>Cancel</button></div>
    </form>}
    {!items.length ? <div className="empty surface"><FileCheck2 size={22} /><b>No applications yet</b><span>Add one here{onFind ? " or add an opportunity from Live search" : ""}.</span>{onFind && <button className="secondary-action" onClick={onFind}>Find opportunities</button>}</div> : !visible.length ? <p className="surface">No applications in this category.</p> : <div className="submission-cards">{visible.map((item) => <article className="surface submission-card" key={item.id}>
      <div><h3>{item.title}</h3><p>{item.funder || "Funder not specified"} {item.deadline && `· Due ${item.deadline}`}</p><p><b>{STAGE_LABELS[item.stage]}</b> · {methods[item.submission?.method ?? "unknown"]}</p></div>
      {item.submission?.destination && <p><b>Destination:</b> {item.submission.method === "portal" ? <a className="live-source" href={item.submission.destination} target="_blank" rel="noopener noreferrer">{item.submission.destination} (opens in a new tab)</a> : item.submission.method === "email" ? <a className="live-source" href={`mailto:${item.submission.destination}`}>{item.submission.destination}</a> : item.submission.destination}</p>}
      {item.submission?.notes && <p><b>Instructions:</b> {item.submission.notes}</p>}
      {item.submission?.documents.length ? <div><b>Documents</b><ul>{item.submission.documents.map((doc, index) => <li key={index}>{doc.name} · {doc.ready ? "Ready" : "Needed"}{doc.sent ? " · Sent externally (team recorded)" : ""}</li>)}</ul></div> : <p>No document checklist yet.</p>}
      {item.submissionRecord && <p><b>{preparing(item) ? "Previous submission evidence:" : "Submission evidence:"}</b> {item.submissionRecord.evidence}{item.submissionRecord.submittedOn && ` · Submitted ${item.submissionRecord.submittedOn}`} (recorded by your team; not independently verified)</p>}
      {!item.submissionRecord && item.stage === "submitted" && <p><b>Submission evidence:</b> {item.evidence} (recorded by your team; not independently verified)</p>}
      <div className="live-actions"><button className="secondary-action" disabled={busy} onClick={() => edit(item)}>Edit submission details</button>{preparing(item) && <button className="secondary-action" disabled={busy} onClick={() => { if (!canDiscard()) return; setEditor(null); setRecording(item.id); setEvidence(""); setSubmittedOn(""); setError(""); }}>Record external submission</button>}</div>
      {recording === item.id && <div className="submission-editor"><b>Record an external submission</b><p>Only do this after sending the application. Provide a reference such as a portal confirmation or a sent email reference.</p><label>Evidence or reference<input required maxLength={300} value={evidence} onChange={(event) => setEvidence(event.target.value)} /></label><label>Submission date (optional)<input type="date" value={submittedOn} onChange={(event) => setSubmittedOn(event.target.value)} /></label><div className="live-actions"><button className="action-primary" disabled={busy || !evidence.trim()} onClick={() => record(item)}>Record submission</button><button className="secondary-action" onClick={() => { if (canDiscard()) { setRecording(null); setError(""); } }}>Cancel</button></div></div>}
    </article>)}</div>}
    <p className="demo-footnote"><LockKeyhole size={14} /> Changes are shared with authorized organization members. KonnectGrant does not upload documents, send email, submit applications, or verify receipts.</p>
  </div>;
}
