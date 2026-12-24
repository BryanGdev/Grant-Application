"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { FileUp, Sparkles } from "lucide-react";
import type { OrganizationContext } from "@/lib/ai-assist";
import { extractOpportunityFile, MAX_OPPORTUNITY_TEXT } from "@/lib/opportunity-file";
import { OpportunityAnalysisSchema, type OpportunityAnalysis } from "@/lib/opportunity-analysis-schema";
import "./opportunity-upload.css";

type UploadDraft = { title: string; funder: string; text: string };

export default function OpportunityUpload({ profile, allowed, onOpenStudio }: {
  profile: OrganizationContext;
  allowed: boolean;
  onOpenStudio: (draft: UploadDraft) => void;
}) {
  const [title, setTitle] = useState("");
  const [funder, setFunder] = useState("");
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"reading" | "analyzing" | "">("");
  const [analysis, setAnalysis] = useState<OpportunityAnalysis | null>(null);

  async function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (text && !window.confirm("Replace the current announcement text and analysis with this file?")) return;
    setBusy("reading");
    setError("");
    try {
      const extracted = await extractOpportunityFile(file);
      setText(extracted.text);
      setFileName(file.name);
      setNotice(extracted.notice);
      setAnalysis(null);
      if (!title.trim()) setTitle(file.name.replace(/\.(pdf|docx|txt)$/i, "").slice(0, 300));
    } catch (caught) {
      setError(caught instanceof Error && /^(The file|Choose a file|Choose a PDF|This text file|This PDF|This document|No readable text)/.test(caught.message)
        ? caught.message
        : "Could not read this file. Check that it is a valid, unencrypted PDF, DOCX, or UTF-8 text file and try again.");
    } finally {
      setBusy("");
    }
  }

  async function analyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!allowed || busy || title.trim().length < 2 || text.trim().length < 20 || text.length > MAX_OPPORTUNITY_TEXT) return;
    setBusy("analyzing");
    setError("");
    setAnalysis(null);
    try {
      const response = await fetch("/api/ai/studio", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "analyze-opportunity", title, funder, text, profile }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message = typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string" ? payload.error : "The analysis request failed.";
        throw new Error(message);
      }
      const parsed = OpportunityAnalysisSchema.safeParse(typeof payload === "object" && payload !== null && "result" in payload ? payload.result : null);
      if (!parsed.success) throw new Error("The AI returned an invalid analysis. Please try again.");
      setAnalysis(parsed.data);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The analysis request failed. Please try again.");
    } finally {
      setBusy("");
    }
  }

  const groups = analysis && [
    { title: "Potential alignment", items: analysis.alignment },
    { title: "Eligibility to verify", items: analysis.eligibilityConsiderations },
    { title: "Risks and constraints", items: analysis.risks },
    { title: "Missing information", items: analysis.missingInformation },
    { title: "Suggested next steps", items: analysis.nextSteps },
  ];

  return <section className="surface opportunity-upload" aria-labelledby="opportunity-upload-heading">
    <div className="opportunity-upload-heading"><span><FileUp size={19} aria-hidden="true" /></span><div><h2 id="opportunity-upload-heading">Analyze your own opportunity</h2><p>Upload an announcement or guidelines for an AI-assisted strategic review against your organization profile.</p></div></div>
    <p className="opportunity-upload-note">Temporarily available to authorized users while Pro plans are not yet available. Grant discovery and Grant Studio access are required.</p>
    {!allowed ? <p className="opportunity-upload-note">Ask your organization administrator to enable Grant Studio access to use this feature.</p> : <form onSubmit={analyze}>
      <p className="opportunity-upload-note">PDF, DOCX, or UTF-8 TXT, up to 5 MB. Files are read in your browser; the extracted text and your profile are sent to the configured AI provider when you analyze. They are not saved here and will be lost when you leave this page or reload.</p>
      <fieldset disabled={Boolean(busy)}>
        <label className="opportunity-file-label">Choose an opportunity file<input type="file" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" onChange={(event) => void selectFile(event)} /></label>
        {fileName && <p className="opportunity-upload-note">Selected: {fileName}</p>}
        {notice && <p className="opportunity-upload-notice">{notice}</p>}
        <div className="opportunity-upload-fields">
          <label>Opportunity title<input required minLength={2} maxLength={300} value={title} onChange={(event) => { setTitle(event.target.value); setAnalysis(null); }} /></label>
          <label>Funder <span>(optional)</span><input maxLength={300} value={funder} onChange={(event) => { setFunder(event.target.value); setAnalysis(null); }} /></label>
        </div>
        <label className="opportunity-text-label">Review and edit extracted text<textarea rows={8} value={text} onChange={(event) => { setText(event.target.value); setAnalysis(null); }} placeholder="Upload a file or paste the announcement text here." /></label>
        <p className="opportunity-upload-note">{text.length.toLocaleString()} / {MAX_OPPORTUNITY_TEXT.toLocaleString()} characters for analysis.{text.length > MAX_OPPORTUNITY_TEXT && " Shorten the text before analyzing; it will not be truncated automatically."}</p>
        <button className="action-primary" type="submit" disabled={title.trim().length < 2 || text.trim().length < 20 || text.length > MAX_OPPORTUNITY_TEXT}><Sparkles size={15} /> Analyze opportunity</button>
      </fieldset>
      {busy && <p role="status">{busy === "reading" ? "Reading the document in your browser…" : "Analyzing the opportunity…"}</p>}
      {error && <p className="ai-error" role="alert">{error}</p>}
      {analysis && <div className="opportunity-analysis">
        <h3>Strategic review</h3>
        <p className="opportunity-upload-notice">AI-generated guidance, not confirmed eligibility or a funding decision. Check the original announcement and funder before proceeding.</p>
        <p>{analysis.summary}</p>
        <div className="opportunity-analysis-grid">{groups?.map((group) => <section key={group.title}><h4>{group.title}</h4>{group.items.length ? <ul>{group.items.map((item, index) => <li key={index}>{item}</li>)}</ul> : <p>None identified; review the source.</p>}</section>)}</div>
        <button type="button" className="secondary-action" onClick={() => onOpenStudio({ title, funder, text })}>Open announcement in Grant Studio</button>
      </div>}
    </form>}
  </section>;
}
