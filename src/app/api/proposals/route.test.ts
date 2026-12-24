import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

vi.mock("@/lib/accounts", () => ({ authorize: vi.fn() }));
vi.mock("@/lib/proposal-workspace-db", () => ({
  createSavedProposal: vi.fn(), listSavedProposals: vi.fn(),
  ProposalOpportunityError: class ProposalOpportunityError extends Error {},
}));
import { authorize, type SessionUser } from "@/lib/accounts";
import { createSavedProposal, listSavedProposals, ProposalOpportunityError } from "@/lib/proposal-workspace-db";
import { GET, POST } from "./route";

const user: SessionUser = { id: "u", organizationId: "org", email: "", name: "", role: "user", organizationName: "", impersonatedBy: null, permissions: { ai_assistant: true, grant_search: true, grant_studio: true, profile_edit: true, pipeline: true } };
const draft = { text: "Cover letter\n\nProposal text", title: "Project", funder: "Funder", section: "Full proposal", package: { checklist: [{ item: "Budget", status: "confirm" as const, note: "Check" }], questions: ["Budget?"], sections: [{ heading: "Cover letter", text: "Proposal text" }] } };
const request = () => new Request("http://localhost/api/proposals", { method: "POST", body: JSON.stringify(draft) });

describe("proposal library", () => {
  beforeEach(() => { vi.resetAllMocks(); vi.mocked(authorize).mockResolvedValue({ user }); });
  it("saves the full proposal and checklist for the authenticated organization", async () => {
    vi.mocked(createSavedProposal).mockResolvedValue({ id: "p", created_at: new Date() });
    expect((await POST(request())).status).toBe(201);
    expect(createSavedProposal).toHaveBeenCalledWith("org", draft);
  });
  it("requires workspace permission", async () => {
    vi.mocked(authorize).mockResolvedValueOnce({ response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });
    expect((await POST(request())).status).toBe(403);
    expect(createSavedProposal).not.toHaveBeenCalled();
  });
  it("returns saved checklists for the authenticated organization", async () => {
    const saved = { id: "p", draft, created_at: new Date("2026-01-01") };
    vi.mocked(listSavedProposals).mockResolvedValue([saved]);
    const response = await GET(new Request("http://localhost/api/proposals"));
    expect((await response.json()).proposals[0].draft.package).toEqual(draft.package);
    expect(listSavedProposals).toHaveBeenCalledWith("org");
  });
  it("filters opportunity proposals using the authenticated organization", async () => {
    vi.mocked(listSavedProposals).mockResolvedValue([]);
    const response = await GET(new Request("http://localhost/api/proposals?opportunityId=grant-1"));
    expect(response.status).toBe(200);
    expect(listSavedProposals).toHaveBeenCalledWith("org", "grant-1");
  });
  it("requires pipeline permission before linking a proposal", async () => {
    vi.mocked(authorize).mockResolvedValueOnce({ user: { ...user, permissions: { ...user.permissions, pipeline: false } } });
    const response = await POST(new Request("http://localhost/api/proposals", { method: "POST", body: JSON.stringify({ ...draft, opportunityId: "grant-1" }) }));
    expect(response.status).toBe(403);
    expect(createSavedProposal).not.toHaveBeenCalled();
  });
  it("reports an unavailable linked opportunity", async () => {
    vi.mocked(createSavedProposal).mockRejectedValueOnce(new ProposalOpportunityError("Opportunity unavailable."));
    const response = await POST(new Request("http://localhost/api/proposals", { method: "POST", body: JSON.stringify({ ...draft, opportunityId: "grant-1" }) }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Opportunity unavailable." });
  });
});
