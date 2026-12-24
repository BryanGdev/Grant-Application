import { describe, expect, it } from "vitest";
import { submissionCsv } from "./SubmissionTracker";
import type { PipelineItem } from "@/lib/pipeline";

describe("submission export", () => {
  it("exports recorded details and neutralizes spreadsheet formulas", () => {
    const item: PipelineItem = { id: "1", title: "=HYPERLINK(\"bad\")", funder: "Example", source: "Manual entry", sourceUrl: null, deadline: null, stage: "submitted", requestedAmount: null, awardedAmount: null, evidence: "sent", fitScore: null, addedAt: "2026-01-01", submission: { method: "email", destination: "grants@example.org", notes: "+test", documents: [{ name: "Budget", ready: true, sent: true }] }, submissionRecord: { evidence: "sent", submittedOn: "2026-01-02" } };
    const csv = submissionCsv([item]);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain("'+test");
    expect(csv).toContain("Budget (ready, sent externally)");
    expect(csv).toContain("2026-01-02");
  });
});
