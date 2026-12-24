import { describe, expect, it } from "vitest";
import { docxBuffer, safeFileName } from "./docx";
import { moveStage, nextStages, pipelineStats, SubmissionDetailsSchema, upcomingDeadlines, type PipelineItem } from "./pipeline";

const item = (over: Partial<PipelineItem> = {}): PipelineItem => ({
  id: "1", title: "Grant", funder: "F", source: "Grants.gov", sourceUrl: null, deadline: "2026-11-20", stage: "prospect",
  requestedAmount: 100000, awardedAmount: null, evidence: "", fitScore: 80, addedAt: "2026-10-01", ...over,
});

describe("pipeline stage rules", () => {
  it("only allows defined transitions", () => {
    expect(nextStages("prospect")).toContain("evaluating");
    expect(() => moveStage(item(), "awarded")).toThrow(/Cannot move/);
  });

  it("requires evidence to record a submission, award, or later decline", () => {
    const inReview = item({ stage: "in_review" });
    expect(() => moveStage(inReview, "submitted")).toThrow(/evidence/);
    const submitted = moveStage(inReview, "submitted", "Portal confirmation #123");
    expect(submitted.evidence).toBe("Portal confirmation #123");
    expect(() => moveStage(submitted, "awarded", "Award letter", null)).toThrow(/awarded amount/);
    expect(moveStage(submitted, "awarded", "Award letter", 50000).awardedAmount).toBe(50000);
  });

  it("lets a team drop an early-stage prospect without evidence", () => {
    expect(moveStage(item({ stage: "evaluating" }), "declined").stage).toBe("declined");
  });

  it("records an external submission directly from preparation and preserves its evidence after a decision", () => {
    expect(() => moveStage(item(), "submitted")).toThrow(/evidence/);
    const submitted = moveStage(item(), "submitted", "Sent email reference", null, "2026-10-10");
    expect(submitted.submissionRecord).toEqual({ evidence: "Sent email reference", submittedOn: "2026-10-10" });
    expect(moveStage(submitted, "awarded", "Award notice", 100).submissionRecord).toEqual(submitted.submissionRecord);
    expect(() => moveStage(item(), "submitted", "reference", null, "not-a-date")).toThrow(/date/);
  });
});

describe("submission details", () => {
  const details = { method: "portal" as const, destination: "https://example.org/apply", notes: "", documents: [{ name: "Budget", ready: false }] };
  it("validates destinations without assuming documents are uploaded", () => {
    expect(SubmissionDetailsSchema.safeParse(details).success).toBe(true);
    expect(SubmissionDetailsSchema.safeParse({ ...details, destination: "javascript:alert(1)" }).success).toBe(false);
    expect(SubmissionDetailsSchema.safeParse({ ...details, method: "email", destination: "not-an-email" }).success).toBe(false);
    expect(SubmissionDetailsSchema.safeParse({ ...details, method: "email", destination: "grants@example.org" }).success).toBe(true);
  });
});

describe("pipeline stats", () => {
  it("counts only evidence-backed awards and states the win-rate denominator", () => {
    const items = [
      item({ id: "a", stage: "awarded", awardedAmount: 40000, evidence: "notice" }),
      item({ id: "b", stage: "declined", evidence: "decline letter" }),
      item({ id: "c", stage: "submitted", evidence: "confirmation", requestedAmount: 25000 }),
      item({ id: "d", stage: "drafting" }),
      item({ id: "e", stage: "declined", evidence: "" }),
    ];
    const stats = pipelineStats(items);
    expect(stats.awardedFunding).toBe(40000);
    expect(stats.requestedFunding).toBe(125000);
    expect(stats.winRate).toEqual({ won: 1, decided: 2, percent: 50 });
    expect(stats.totalActive).toBe(2);
  });

  it("reports no win rate until something is decided", () => {
    expect(pipelineStats([item()]).winRate.percent).toBeNull();
  });

  it("lists only open, upcoming deadlines in order", () => {
    const today = new Date("2026-10-28T12:00:00");
    const result = upcomingDeadlines([item({ id: "x", deadline: "2026-11-20" }), item({ id: "y", deadline: "2026-11-01" }), item({ id: "z", deadline: "2026-01-01" }), item({ id: "w", stage: "submitted", deadline: "2026-11-02" })], today);
    expect(result.map((entry) => entry.item.id)).toEqual(["y", "x"]);
  });
});

describe("docx export", () => {
  it("produces a valid zip-based document and safe file names", async () => {
    const buffer = await docxBuffer("Letter of Inquiry", "Dear Funder,\n\nThank you.", ["Draft for review"]);
    expect(buffer.subarray(0, 2).toString()).toBe("PK");
    expect(safeFileName("Youth Mentoring: 2026/27!")).toBe("youth-mentoring-2026-27");
    expect(safeFileName("???")).toBe("document");
  });
});
