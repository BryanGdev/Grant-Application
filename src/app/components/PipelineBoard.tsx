"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, CalendarDays, Download, ExternalLink, LockKeyhole, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { STAGES, STAGE_LABELS, moveStage, nextStages, pipelineStats, upcomingDeadlines, type PipelineItem, type Stage } from "@/lib/pipeline";

const NEEDS_FORM: Stage[] = ["submitted", "awarded", "declined"];

function money(value: number) {
  return `$${value.toLocaleString("en-US")}`;
}

export default function PipelineBoard({ items, onChange, onFind, onOpenStudio, onOpenProposals, busy }: { items: PipelineItem[]; onChange: (items: PipelineItem[]) => void; onFind: () => void; onOpenStudio: (id: string) => void; onOpenProposals?: (id: string) => void; busy: boolean }) {
  const [filter, setFilter] = useState<Stage | "all">("all");
  const [moving, setMoving] = useState<{ id: string; to: Stage } | null>(null);
  const [evidence, setEvidence] = useState("");
  const [amount, setAmount] = useState("");
  const [requestedEdits, setRequestedEdits] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const stats = useMemo(() => pipelineStats(items), [items]);
  const deadlines = useMemo(() => upcomingDeadlines(items, new Date()), [items]);
  const visible = items.filter((item) => filter === "all" || item.stage === filter);

  function apply(id: string, to: Stage, proof = "", awarded: number | null = null) {
    try {
      onChange(items.map((item) => (item.id === id ? moveStage(item, to, proof, awarded) : item)));
      setMoving(null); setEvidence(""); setAmount(""); setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That change is not allowed.");
    }
  }

  function startMove(item: PipelineItem, to: Stage) {
    setError("");
    const early = to === "declined" && ["prospect", "evaluating", "drafting"].includes(item.stage);
    if (NEEDS_FORM.includes(to) && !early) { setMoving({ id: item.id, to }); setEvidence(""); setAmount(""); return; }
    apply(item.id, to);
  }

  function updateRequested(id: string, value: string) {
    const parsed = Number(value.replace(/[$,]/g, ""));
    if (value.trim() && (!Number.isFinite(parsed) || parsed < 0)) { setError("Enter a nonnegative amount or leave the amount blank."); return; }
    setError("");
    onChange(items.map((item) => (item.id === id ? { ...item, requestedAmount: value.trim() === "" ? null : parsed } : item)));
    setRequestedEdits((current) => { const next = { ...current }; delete next[id]; return next; });
  }

  function exportCsv() {
    const escape = (value: string | number | null) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const rows = [["Title", "Funder", "Stage", "Deadline", "Requested", "Awarded (recorded)", "Fit score", "Source URL", "Evidence"], ...items.map((item) => [item.title, item.funder, STAGE_LABELS[item.stage], item.deadline, item.requestedAmount, item.stage === "awarded" ? item.awardedAmount : null, item.fitScore, item.sourceUrl, item.evidence])];
    const url = URL.createObjectURL(new Blob([rows.map((row) => row.map(escape).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url; link.download = "konnectgrant-pipeline.csv"; link.click(); URL.revokeObjectURL(url);
  }

  return <div className="pipeline-board">
    <div className="view-summary"><div><label className="eyebrow-label">FUNDING PIPELINE</label><h2>Track every opportunity</h2><p>From first prospect to a decision, with evidence required for submissions and awards.</p></div><div className="live-actions"><button className="secondary-action" disabled={!items.length} onClick={exportCsv}><Download size={14} /> Export CSV</button><button className="action-primary" onClick={onFind}><Sparkles size={14} /> Find grants</button></div></div>

    <div className="tracker-stats">
      <article><span>Active</span><b>{stats.totalActive}</b><small>Not yet decided</small></article>
      <article><span>Submitted funding requested</span><b>{money(stats.requestedFunding)}</b><small>Submitted and awarded only</small></article>
      <article><span>Awarded (recorded)</span><b>{money(stats.awardedFunding)}</b><small>Evidence reference required; not independently verified</small></article>
      <article><span>Win rate</span><b>{stats.winRate.percent === null ? "—" : `${stats.winRate.percent}%`}</b><small>{stats.winRate.decided ? `${stats.winRate.won} of ${stats.winRate.decided} decided with evidence` : "No decisions recorded yet"}</small></article>
    </div>

    {deadlines.length > 0 && <section className="surface"><div className="surface-heading"><div><h3>Upcoming deadlines</h3><p>Open items due in the next 60 days</p></div><CalendarDays size={17} /></div>{deadlines.slice(0, 5).map(({ item, days }) => <div className="agenda-row" key={item.id}><b>{item.deadline}</b><span><strong>{item.title}</strong><small>{days === 0 ? "Due today" : `${days} days left`} · {STAGE_LABELS[item.stage]}</small></span></div>)}</section>}

    <div className="tabs"><button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>All ({items.length})</button>{STAGES.map((stage) => <button key={stage} className={filter === stage ? "active" : ""} onClick={() => setFilter(stage)}>{STAGE_LABELS[stage]} ({stats.byStage[stage]})</button>)}</div>
    {error && <p className="ai-error" role="alert">{error}</p>}

    {!items.length && <div className="empty surface"><Sparkles size={22} /><b>Your pipeline is empty</b><span>Search live grants and add promising opportunities to start tracking them.</span><button className="action-primary" onClick={onFind}>Search live grants</button></div>}

    <fieldset disabled={busy} style={{ border: 0, padding: 0, minWidth: 0 }}><div className="pipeline-cards">{visible.map((item) => {
      const requested = requestedEdits[item.id] ?? String(item.requestedAmount ?? "");
      const pendingAmount = requested !== String(item.requestedAmount ?? "");
      return <article className="pipeline-card" key={item.id}>
      <div className="pipeline-card-main"><small>{item.funder}</small><h3>{item.title}</h3><div className="live-facts">{item.deadline && <span>Due {item.deadline}</span>}{item.fitScore !== null && <span>Fit {item.fitScore}</span>}<span className={`stage-chip ${item.stage}`}>{STAGE_LABELS[item.stage]}</span></div></div>
      <label className="requested">Amount requested<input inputMode="numeric" value={requested} onChange={(event) => setRequestedEdits((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="$0" />{pendingAmount && <button className="secondary-action" onClick={() => updateRequested(item.id, requested)}>Save amount</button>}</label>
      <div className="pipeline-card-actions">
        {nextStages(item.stage).map((stage) => <button key={stage} disabled={pendingAmount} title={pendingAmount ? "Save the requested amount first." : undefined} className="secondary-action" onClick={() => startMove(item, stage)}>{stage === "prospect" && item.stage === "declined" ? "Reopen" : STAGE_LABELS[stage]}</button>)}
        <button className="secondary-action ai-action" disabled={!item.grantDetail} title={!item.grantDetail ? "Full grant details are unavailable for this item." : undefined} onClick={() => onOpenStudio(item.id)}><Sparkles size={13} /> Studio</button>
        {onOpenProposals && <button className="secondary-action" onClick={() => onOpenProposals(item.id)}>View proposals</button>}
        {item.sourceUrl && <a className="live-source" href={item.sourceUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={13} /> Listing</a>}
        <button className="row-action" disabled={pendingAmount} title={pendingAmount ? "Save the requested amount first." : undefined} aria-label={`Remove ${item.title}`} onClick={() => onChange(items.filter((entry) => entry.id !== item.id))}><Trash2 size={14} /></button>
      </div>
      {item.evidence && <p className="evidence-note"><ShieldCheck size={13} /> Evidence on record: {item.evidence}</p>}
      {moving?.id === item.id && <div className="evidence-form"><LockKeyhole size={14} /><div><b>Record evidence to mark as {STAGE_LABELS[moving.to].toLowerCase()}</b><small>Describe the confirmation, notice, or letter you have, such as a portal confirmation number. This is not verified automatically.</small><input value={evidence} onChange={(event) => setEvidence(event.target.value)} placeholder="Confirmation number, award notice, or decline letter reference" maxLength={300} />{moving.to === "awarded" && <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="numeric" placeholder="Awarded amount from the notice" />}<div className="live-actions"><button className="action-primary" onClick={() => apply(item.id, moving.to, evidence, moving.to === "awarded" ? Number(amount.replace(/[$,]/g, "")) || null : null)}>Confirm</button><button className="secondary-action" onClick={() => setMoving(null)}>Cancel</button></div></div></div>}
    </article>; })}</div></fieldset>
    <p className="demo-footnote"><ArrowUpRight size={12} /> Pipeline changes are shared with authorized organization members. Moving an item never submits an application.</p>
  </div>;
}
