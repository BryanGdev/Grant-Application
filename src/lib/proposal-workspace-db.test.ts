import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  query: vi.fn(),
  release: vi.fn(),
  ensureSchema: vi.fn(),
}));
vi.mock("./accounts", () => ({ ensureSchema: db.ensureSchema }));
vi.mock("./db", () => ({ getPool: () => ({ connect: async () => ({ query: db.query, release: db.release }) }) }));

import { createSavedProposal, listSavedProposals, loadProposalWorkspace, saveProposalWorkspace } from "./proposal-workspace-db";

const draft = { text: "Proposal", title: "Project", funder: "", section: "Full proposal" };

describe("proposal workspace database operations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.query.mockResolvedValue({ rows: [] });
  });

  it("uses a transaction-local tenant context and a tenant-filtered query", async () => {
    db.query.mockImplementation(async (sql: string) => sql.startsWith("select draft, version") ? { rows: [{ draft, version: 3 }] } : { rows: [] });
    expect(await loadProposalWorkspace("tenant-a")).toEqual({ draft, version: 3 });
    expect(db.query).toHaveBeenCalledWith("select set_config('app.workspace_tenant_id', $1, true)", ["tenant-a"]);
    expect(db.query).toHaveBeenCalledWith("select draft, version from acct_proposal_workspaces where tenant_id = $1", ["tenant-a"]);
    expect(db.query).toHaveBeenCalledWith("commit");
    expect(db.release).toHaveBeenCalled();
  });

  it("returns a conflict when the expected version no longer matches", async () => {
    expect(await saveProposalWorkspace("tenant-a", draft, 4)).toBeNull();
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining("where tenant_id = $1 and version = $3"), ["tenant-a", JSON.stringify(draft), 4]);
    expect(db.query).toHaveBeenCalledWith("commit");
  });

  it("rolls back and releases the connection when saving fails", async () => {
    db.query.mockImplementation(async (sql: string) => {
      if (sql.startsWith("insert into acct_proposal_workspaces")) throw new Error("database failure");
      return { rows: [] };
    });
    await expect(saveProposalWorkspace("tenant-a", draft, 0)).rejects.toThrow("database failure");
    expect(db.query).toHaveBeenCalledWith("rollback");
    expect(db.release).toHaveBeenCalled();
  });

  it("checks a linked opportunity against the same tenant's pipeline before saving", async () => {
    const item = { id: "grant-1", title: "Grant", funder: "", source: "Manual entry", sourceUrl: null, deadline: null, stage: "prospect", requestedAmount: null, awardedAmount: null, evidence: "", fitScore: null, addedAt: "2026-01-01" };
    const linked = { ...draft, opportunityId: "grant-1" };
    db.query.mockImplementation(async (sql: string) => {
      if (sql.startsWith("select items from acct_opportunity_pipelines")) return { rows: [{ items: [item] }] };
      if (sql.startsWith("insert into acct_saved_proposals")) return { rows: [{ id: "saved-id" }] };
      return { rows: [] };
    });
    await expect(createSavedProposal("tenant-a", linked)).resolves.toEqual({ id: "saved-id" });
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining("where tenant_id = $1 for share"), ["tenant-a"]);
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining("insert into acct_saved_proposals"), ["tenant-a", JSON.stringify(linked)]);
  });

  it("rejects links absent from the organization's pipeline without inserting a proposal", async () => {
    db.query.mockImplementation(async (sql: string) => sql.startsWith("select items from acct_opportunity_pipelines") ? { rows: [{ items: [] }] } : { rows: [] });
    await expect(createSavedProposal("tenant-a", { ...draft, opportunityId: "other-tenant" })).rejects.toThrow(/no longer in your organization's pipeline/);
    expect(db.query).not.toHaveBeenCalledWith(expect.stringContaining("insert into acct_saved_proposals"), expect.anything());
    expect(db.query).toHaveBeenCalledWith("rollback");
  });

  it("filters linked proposals within the tenant before applying the result limit", async () => {
    await listSavedProposals("tenant-a", "grant-1");
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining("where tenant_id = $1 and draft->>'opportunityId' = $2 order by created_at desc limit 200"),
      ["tenant-a", "grant-1"],
    );
  });
});
