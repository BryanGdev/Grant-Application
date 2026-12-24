import { beforeEach, describe, expect, it, vi } from "vitest";
import { moveStage, PipelineSchema, type PipelineItem } from "./pipeline";

const db = vi.hoisted(() => ({ query: vi.fn(), tenant: vi.fn() }));
vi.mock("./proposal-workspace-db", () => ({
  withWorkspace: async (tenant: string, run: (client: { query: typeof db.query }) => Promise<unknown>) => {
    db.tenant(tenant);
    return run({ query: db.query });
  },
}));
import { loadPipeline, savePipeline, validatePipelineChanges } from "./pipeline-db";

const prospect: PipelineItem = {
  id: "grant-1", title: "Grant", funder: "Funder", source: "Grants.gov",
  sourceUrl: "https://example.org/grant", deadline: null, stage: "prospect",
  requestedAmount: null, awardedAmount: null, evidence: "", fitScore: 80, addedAt: "2026-01-01",
};

describe("pipeline persistence", () => {
  beforeEach(() => { vi.clearAllMocks(); db.query.mockResolvedValue({ rows: [] }); });

  it("uses the supplied tenant for context and the load query", async () => {
    db.query.mockResolvedValueOnce({ rows: [{ items: [prospect], version: 3 }] });
    expect(await loadPipeline("tenant-a")).toEqual({ items: [prospect], version: 3 });
    expect(db.tenant).toHaveBeenCalledWith("tenant-a");
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining("where tenant_id = $1"), ["tenant-a"]);
  });

  it("does not overwrite a newer version", async () => {
    db.query.mockResolvedValueOnce({ rows: [{ items: [prospect], version: 3 }] });
    expect(await savePipeline("tenant-a", [prospect], 2)).toBeNull();
    expect(db.query).toHaveBeenCalledTimes(1);
  });

  it("uses a versioned update for a valid change", async () => {
    db.query.mockResolvedValueOnce({ rows: [{ items: [prospect], version: 3 }] }).mockResolvedValueOnce({ rows: [{ version: 4 }] });
    const changed = moveStage(prospect, "evaluating");
    expect(await savePipeline("tenant-a", [changed], 3)).toBe(4);
    expect(db.query).toHaveBeenLastCalledWith(expect.stringContaining("where tenant_id = $1 and version = $3"), ["tenant-a", JSON.stringify([changed]), 3]);
  });

  it("rejects evidence-free or skipped submission and award transitions", () => {
    const review = { ...prospect, stage: "in_review" as const };
    expect(() => validatePipelineChanges([review], [{ ...review, stage: "submitted" }])).toThrow(/evidence/i);
    expect(() => validatePipelineChanges([prospect], [{ ...prospect, stage: "awarded", evidence: "letter", awardedAmount: 10 }])).toThrow(/Cannot move/);
    const submitted = moveStage(review, "submitted", "confirmation");
    expect(() => validatePipelineChanges([review], [submitted])).not.toThrow();
    expect(() => validatePipelineChanges([submitted], [moveStage(submitted, "awarded", "notice", 10)])).not.toThrow();
  });

  it("rejects changed source data, duplicate IDs, and new items past prospect", () => {
    expect(() => validatePipelineChanges([prospect], [{ ...prospect, title: "Altered" }])).toThrow(/cannot be changed/);
    expect(() => validatePipelineChanges([], [{ ...prospect, stage: "drafting" }])).toThrow(/prospects/);
    expect(PipelineSchema.safeParse([prospect, prospect]).success).toBe(false);
  });

  it("allows submission details and edits to manual records without changing sourced opportunities", () => {
    const submission = { method: "email" as const, destination: "grants@example.org", notes: "Include budget", documents: [{ name: "Budget", ready: false }] };
    expect(() => validatePipelineChanges([prospect], [{ ...prospect, submission }])).not.toThrow();
    const manual = { ...prospect, source: "Manual entry" };
    expect(() => validatePipelineChanges([manual], [{ ...manual, title: "Updated", deadline: "2026-12-20", submission }])).not.toThrow();
    expect(() => validatePipelineChanges([prospect], [{ ...prospect, title: "Updated", submission }])).toThrow(/cannot be changed/);
  });

  it("requires a real transition and evidence for submission records", () => {
    const forged = { ...prospect, submissionRecord: { evidence: "fake", submittedOn: null } };
    expect(() => validatePipelineChanges([prospect], [forged])).toThrow(/Evidence/);
    expect(() => validatePipelineChanges([], [forged])).toThrow(/prospects/);
    const submitted = moveStage(prospect, "submitted", "Sent email", null, "2026-10-01");
    expect(() => validatePipelineChanges([prospect], [submitted])).not.toThrow();
    expect(() => validatePipelineChanges([submitted], [{ ...submitted, submissionRecord: { evidence: "altered", submittedOn: null } }])).toThrow(/Evidence/);
    expect(() => validatePipelineChanges([prospect], [{ ...submitted, submissionRecord: { evidence: "different", submittedOn: null } }])).toThrow(/evidence/i);
  });
});
