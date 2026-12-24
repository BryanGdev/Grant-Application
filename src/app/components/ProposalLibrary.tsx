"use client";

import { useEffect, useState } from "react";
import { ProposalWorkspaceDraftSchema, type ProposalWorkspaceDraft } from "@/lib/proposal-workspace";
import type { PipelineItem } from "@/lib/pipeline";
import { z } from "zod";

const RecordsSchema = z.object({
  proposals: z.array(z.object({ id: z.string().uuid(), draft: ProposalWorkspaceDraftSchema, created_at: z.string() })),
});
type Record = z.infer<typeof RecordsSchema>["proposals"][number];

export default function ProposalLibrary({ draft, onOpen, opportunities = [], filterOpportunityId, allowStorage = true }: {
  draft?: ProposalWorkspaceDraft;
  onOpen?: (draft: ProposalWorkspaceDraft) => void;
  opportunities?: PipelineItem[];
  filterOpportunityId?: string;
  allowStorage?: boolean;
}) {
  const [records, setRecords] = useState<Record[]>([]);
  const [loading, setLoading] = useState(allowStorage);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [link, setLink] = useState(draft?.opportunityId ?? "");
  const [preview, setPreview] = useState<ProposalWorkspaceDraft | null>(null);
  const selectedOpportunity = filterOpportunityId ?? link;

  useEffect(() => {
    if (!allowStorage) return;
    let active = true;
    const url = filterOpportunityId ? `/api/proposals?opportunityId=${encodeURIComponent(filterOpportunityId)}` : "/api/proposals";
    fetch(url, { cache: "no-store" }).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not load saved proposals.");
      return RecordsSchema.parse(body);
    }).then((body) => { if (active) setRecords(body.proposals); })
      .catch((problem) => { if (active) setError(problem instanceof Error ? problem.message : "Could not load saved proposals."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filterOpportunityId, allowStorage]);

  async function save() {
    if (!draft) return;
    setBusy(true); setError(""); setMessage("");
    const { opportunityId: _old, ...content } = draft;
    void _old;
    const snapshot = { ...content, ...(selectedOpportunity ? { opportunityId: selectedOpportunity } : {}) };
    try {
      const response = await fetch("/api/proposals", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(snapshot) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not save this proposal.");
      const saved = RecordsSchema.shape.proposals.element.parse(body.proposal);
      setRecords((current) => [saved, ...current].slice(0, 200));
      setMessage("Proposal copy saved to your organization's library.");
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not save this proposal.");
    } finally { setBusy(false); }
  }

  async function download(item: ProposalWorkspaceDraft, format: "pdf" | "docx") {
    setError("");
    try {
      const { downloadProposal } = await import("@/lib/proposal-export");
      await downloadProposal(item, format);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not create the document.");
    }
  }

  const shown = filterOpportunityId ? records.filter((record) => record.draft.opportunityId === filterOpportunityId) : records;
  const actions = (item: ProposalWorkspaceDraft, label: string) => <span className="live-actions">
    <button className="secondary-action" onClick={() => setPreview(item)} aria-label={`View ${label}`}>View document</button>
    <button className="secondary-action" onClick={() => void download(item, "pdf")} aria-label={`Download ${label} as PDF`}>Download PDF</button>
    <button className="secondary-action" onClick={() => void download(item, "docx")} aria-label={`Download ${label} as Word`}>Download Word</button>
  </span>;

  return <section className="surface" style={{ marginBottom: 16, padding: 16 }}>
    <h3>{!allowStorage ? "Proposal document" : filterOpportunityId ? "Proposals for this opportunity" : "Saved proposals"}</h3>
    {allowStorage ? <p>Saved copies are shared with authorized organization members. PDF and Word files are generated from each saved snapshot; saving or downloading does not submit or approve it. Showing up to 200 most recent {filterOpportunityId ? "copies linked to this opportunity" : "copies"}.</p> : <p>An organization is required to save proposal copies. Downloading does not submit or approve a proposal.</p>}
    {draft && <div>
      <p>{allowStorage ? "Save, view, or download the current draft shown here. Saving creates a separate copy." : "View or download the current draft."}</p>
      {allowStorage && (opportunities.length > 0 || selectedOpportunity) && <label>Link this copy to an opportunity <select value={selectedOpportunity} disabled={Boolean(filterOpportunityId)} onChange={(event) => setLink(event.target.value)}><option value="">No opportunity selected</option>{selectedOpportunity && !opportunities.some((item) => item.id === selectedOpportunity) && <option value={selectedOpportunity}>Previously linked opportunity unavailable</option>}{opportunities.map((item) => <option value={item.id} key={item.id}>{item.title} · {item.funder}</option>)}</select></label>}
      {allowStorage && <button className="secondary-action" disabled={busy || !draft.text.trim()} onClick={save}>{busy ? "Saving…" : "Save proposal to library"}</button>}
      {draft.text.trim() && actions(draft, "current proposal")}
    </div>}
    {message && <p role="status">{message}</p>}
    {error && <p className="ai-error" role="alert">{error}</p>}
    {preview && <section className="surface" aria-label="Document preview" style={{ marginTop: 16, padding: 20 }}>
      <div className="live-actions"><h4>Document view</h4><button className="secondary-action" onClick={() => setPreview(null)}>Close preview</button></div>
      <h3>{preview.title}</h3>{preview.funder && <p>Funder: {preview.funder}</p>}
      <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 500, overflowY: "auto" }}>{preview.text}</div>
      <p>Review and verify this draft before use.</p>
    </section>}
    {allowStorage && (loading ? <p>Loading saved proposals…</p> : shown.length === 0 ? <p>No saved proposals{filterOpportunityId ? " linked to this opportunity" : " yet"}.</p> : <ul>{shown.map((record) => <li key={record.id} style={{ marginTop: 12 }}>
      <span>{record.draft.title} · {record.draft.funder || "Funder not specified"} · {new Date(record.created_at).toLocaleString()}{record.draft.opportunityId && ` · Linked: ${opportunities.find((item) => item.id === record.draft.opportunityId)?.title ?? "opportunity unavailable or not accessible"}`}</span>{" "}
      {actions(record.draft, record.draft.title)}
      {onOpen && <button className="secondary-action" onClick={() => { if (window.confirm("Open this saved proposal? This will replace the shared active workspace draft.")) onOpen(record.draft); }}>Open in workspace</button>}
    </li>)}</ul>)}
  </section>;
}
