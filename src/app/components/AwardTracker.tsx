"use client";

import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { AwardInputSchema, ExpenseInputSchema, awardTotals, spendingByCategory, type AwardRecord, type ExpenseRecord } from "@/lib/award-tracking";

const Records = z.object({
  awards: z.array(AwardInputSchema.extend({ id: z.string().uuid(), createdAt: z.string() })),
  expenses: z.array(ExpenseInputSchema.extend({ id: z.string().uuid(), voidReason: z.string().nullable(), createdAt: z.string() })),
});
const Report = z.object({
  totals: z.object({ awardedCents: z.number(), spentCents: z.number(), remainingCents: z.number(), expenseCount: z.number() }),
  report: z.object({ summary: z.string(), reviewItems: z.array(z.string()) }),
});

function cents(input: string): number | null {
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(input.trim())) return null;
  const [whole, fraction = ""] = input.trim().split(".");
  const value = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return value > 0 && value <= 1_000_000_000_000 ? value : null;
}
function money(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value / 100);
}
async function fetchRecords() {
  const response = await fetch("/api/awards", { cache: "no-store" });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "Could not load awards.");
  return Records.parse(body);
}

export default function AwardTracker({ allowAi }: { allowAi: boolean }) {
  const [awards, setAwards] = useState<AwardRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [selected, setSelected] = useState("");
  const [title, setTitle] = useState("");
  const [funder, setFunder] = useState("");
  const [amount, setAmount] = useState("");
  const [awardDate, setAwardDate] = useState("");
  const [evidence, setEvidence] = useState("");
  const [expenseDate, setExpenseDate] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [receipt, setReceipt] = useState("");
  const [voiding, setVoiding] = useState("");
  const [voidReason, setVoidReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [needsReload, setNeedsReload] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [report, setReport] = useState<z.infer<typeof Report> | null>(null);

  const applyRecords = useCallback((data: z.infer<typeof Records>) => {
    setAwards(data.awards); setExpenses(data.expenses);
    setSelected((current) => data.awards.some((award) => award.id === current) ? current : data.awards[0]?.id ?? "");
  }, []);
  useEffect(() => {
    let active = true;
    fetchRecords().then((data) => { if (active) applyRecords(data); })
      .catch((problem) => { if (active) setError(problem instanceof Error ? problem.message : "Could not load awards."); });
    return () => { active = false; };
  }, [applyRecords]);

  async function submit(action: object) {
    setBusy(true); setError(""); setMessage(""); setReport(null);
    try {
      const response = await fetch("/api/awards", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(action) });
      const body = await response.json();
      if (response.status >= 500) throw new Error("Uncertain save");
      if (!response.ok) {
        setError(typeof body.error === "string" ? body.error : "Could not save this record.");
        return false;
      }
      if (!z.object({ ok: z.literal(true) }).safeParse(body).success) throw new Error("Uncertain save");
      try {
        applyRecords(await fetchRecords());
        setMessage("Record saved.");
      } catch (problem) {
        console.error("Award record refresh failed:", problem);
        setNeedsReload(true);
        setError("Record was saved, but the list could not be refreshed. Reload the page before making further changes.");
      }
      return true;
    } catch (problem) {
      console.error("Award record save could not be confirmed:", problem);
      setNeedsReload(true);
      setError("Could not confirm whether the record was saved. Reload the page and check the records before retrying.");
      return false;
    } finally { setBusy(false); }
  }

  async function addAward() {
    const parsed = AwardInputSchema.safeParse({ title, funder, amountCents: cents(amount), awardDate, evidence });
    if (!parsed.success) { setError("Enter a title, funder, positive USD amount, award date, and award notice reference."); return; }
    if (await submit({ action: "award", award: parsed.data })) { setTitle(""); setFunder(""); setAmount(""); setAwardDate(""); setEvidence(""); }
  }

  async function addExpense() {
    const parsed = ExpenseInputSchema.safeParse({ awardId: selected, expenseDate, description, category, amountCents: cents(expenseAmount), receiptReference: receipt });
    if (!parsed.success) { setError("Select an award and enter a date, description, category, and positive USD amount."); return; }
    if (await submit({ action: "expense", expense: parsed.data })) { setExpenseDate(""); setDescription(""); setCategory(""); setExpenseAmount(""); setReceipt(""); }
  }

  async function generateReport() {
    setBusy(true); setError(""); setReport(null);
    try {
      const response = await fetch("/api/awards/report", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ awardId: selected }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not generate the report.");
      setReport(Report.parse(body));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not generate the report.");
    } finally { setBusy(false); }
  }

  const award = awards.find((item) => item.id === selected);
  const totals = award ? awardTotals(award, expenses) : null;
  return <section className="surface" style={{ padding: 18, marginBottom: 20 }}>
    <h2>Awards and spending</h2>
    <p>Shared organization records in USD. Entries are manually recorded, not independently verified; this does not make payments or approve spending.</p>
    {error && <p className="ai-error" role="alert">{error}</p>}{message && <p role="status">{message}</p>}
    <details><summary>Record an award</summary>
      <p>Only enter an award after receiving an award notice. Record its reference; it is not automatically verified.</p>
      <label>Grant title <input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} /></label>{" "}
      <label>Funder <input value={funder} maxLength={200} onChange={(e) => setFunder(e.target.value)} /></label>{" "}
      <label>Award amount (USD) <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>{" "}
      <label>Award date <input type="date" value={awardDate} onChange={(e) => setAwardDate(e.target.value)} /></label>{" "}
      <label>Award notice reference <input value={evidence} maxLength={500} onChange={(e) => setEvidence(e.target.value)} /></label>{" "}
      <button className="secondary-action" disabled={busy || needsReload} onClick={addAward}>Record award</button>
    </details>
    {awards.length > 0 && <div>
      <label>Choose award <select value={selected} onChange={(e) => { setSelected(e.target.value); setReport(null); }}><option value="">Select</option>{awards.map((item) => <option value={item.id} key={item.id}>{item.title} · {item.funder}</option>)}</select></label>
      {award && totals && <>
        <p>Recorded award: {money(totals.awardedCents)} · Recorded spending: {money(totals.spentCents)} · Difference: {money(totals.remainingCents)}</p>
        {totals.expenseCount > 0 && <p>Recorded spending by category: {spendingByCategory(award.id, expenses).map((item) => `${item.category}: ${money(item.amountCents)}`).join(" · ")}</p>}
        <p>Award notice reference: {award.evidence}. Difference is not a verified available balance.</p>
        <details><summary>Record an expense</summary>
          <label>Date <input type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} /></label>{" "}
          <label>Description <input value={description} maxLength={300} onChange={(e) => setDescription(e.target.value)} /></label>{" "}
          <label>Category <input value={category} maxLength={100} onChange={(e) => setCategory(e.target.value)} /></label>{" "}
          <label>Amount (USD) <input inputMode="decimal" value={expenseAmount} onChange={(e) => setExpenseAmount(e.target.value)} /></label>{" "}
          <label>Receipt reference (optional) <input value={receipt} maxLength={500} onChange={(e) => setReceipt(e.target.value)} /></label>{" "}
          <button className="secondary-action" disabled={busy || needsReload} onClick={addExpense}>Record expense</button>
        </details>
        <h3>Expense records</h3>
        {expenses.filter((entry) => entry.awardId === selected).length === 0 ? <p>No expenses recorded.</p> : <ul>{expenses.filter((entry) => entry.awardId === selected).map((entry) => <li key={entry.id}>
          {entry.expenseDate} · {entry.category} · {entry.description} · {money(entry.amountCents)}{entry.receiptReference && ` · Receipt: ${entry.receiptReference}`}
          {entry.voidReason ? ` · Voided: ${entry.voidReason}` : <button className="secondary-action" disabled={busy || needsReload} onClick={() => { setVoiding(entry.id); setVoidReason(""); }}>Void entry</button>}
          {voiding === entry.id && !entry.voidReason && <div><label>Reason for voiding <input value={voidReason} maxLength={500} onChange={(e) => setVoidReason(e.target.value)} /></label> <button disabled={busy || needsReload || !voidReason.trim()} onClick={async () => { if (await submit({ action: "void", expense: { expenseId: entry.id, reason: voidReason } })) setVoiding(""); }}>Confirm void</button> <button onClick={() => setVoiding("")}>Cancel</button></div>}
        </li>)}</ul>}
        <button className="secondary-action" disabled={busy || !allowAi} onClick={generateReport}>Generate AI report</button>
        {!allowAi && <p>AI assistant access is required for reports.</p>}
        {report && <div><h3>AI report · review required</h3><p>{report.report.summary}</p><ul>{report.report.reviewItems.map((item, index) => <li key={index}>{item}</li>)}</ul><p>Calculated from entered records: {money(report.totals.awardedCents)} awarded; {money(report.totals.spentCents)} spent; {money(report.totals.remainingCents)} difference.</p></div>}
      </>}
    </div>}
  </section>;
}
