import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

vi.mock("@/lib/accounts", () => ({ authorize: vi.fn() }));
vi.mock("@/lib/proposal-workspace-db", () => ({
  loadProposalWorkspace: vi.fn(), saveProposalWorkspace: vi.fn(),
}));

import { authorize, type SessionUser } from "@/lib/accounts";
import { loadProposalWorkspace, saveProposalWorkspace } from "@/lib/proposal-workspace-db";
import { GET, PUT } from "./route";

const user: SessionUser = {
  id: "user-1", organizationId: "org-1", email: "", name: "", role: "user", organizationName: "",
  impersonatedBy: null, permissions: { ai_assistant: true, grant_search: true, grant_studio: true, profile_edit: true, pipeline: true },
};
const draft = { text: "Our proposal", title: "Project", funder: "", section: "Full proposal" };

function request(body: unknown) {
  return new Request("http://localhost/api/proposal-workspace", {
    method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
}

describe("shared proposal workspace", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(authorize).mockResolvedValue({ user });
  });

  it("loads the signed-in organization's draft", async () => {
    vi.mocked(loadProposalWorkspace).mockResolvedValue({ draft, version: 3 });
    const response = await GET(new Request("http://localhost/api/proposal-workspace?tenant_id=another-org"));
    expect(await response.json()).toEqual({ draft, version: 3 });
    expect(authorize).toHaveBeenCalledWith(expect.any(Request), { permission: "grant_studio" });
    expect(loadProposalWorkspace).toHaveBeenCalledWith("org-1");
  });

  it("rejects unauthorized users and users without an organization", async () => {
    vi.mocked(authorize).mockResolvedValueOnce({ response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });
    expect((await GET(new Request("http://localhost"))).status).toBe(403);
    vi.mocked(authorize).mockResolvedValueOnce({ user: { ...user, organizationId: null } });
    expect((await PUT(request({ draft, version: 0 }))).status).toBe(400);
    expect(saveProposalWorkspace).not.toHaveBeenCalled();
  });

  it("saves the signed-in organization's draft using the expected version", async () => {
    vi.mocked(saveProposalWorkspace).mockResolvedValue(4);
    const response = await PUT(request({ draft, version: 3 }));
    expect(await response.json()).toEqual({ version: 4 });
    expect(saveProposalWorkspace).toHaveBeenCalledWith("org-1", draft, 3);
  });

  it("saves and reloads a full proposal with its editable sections and checklist", async () => {
    const fullDraft = {
      ...draft, text: "Cover letter\n\nEdited introduction\n\nBudget narrative\n\nBudget text",
      package: {
        checklist: [{ item: "Budget", status: "confirm" as const, note: "Check amount" }],
        questions: ["What is the budget?"],
        sections: [{ heading: "Cover letter", text: "Edited introduction" }, { heading: "Budget narrative", text: "Budget text" }],
      },
    };
    vi.mocked(saveProposalWorkspace).mockResolvedValue(4);
    expect((await PUT(request({ draft: fullDraft, version: 3 }))).status).toBe(200);
    expect(saveProposalWorkspace).toHaveBeenCalledWith("org-1", fullDraft, 3);
    vi.mocked(loadProposalWorkspace).mockResolvedValue({ draft: fullDraft, version: 4 });
    expect(await (await GET(new Request("http://localhost/api/proposal-workspace"))).json()).toEqual({ draft: fullDraft, version: 4 });
  });

  it("does not overwrite a newer draft", async () => {
    vi.mocked(saveProposalWorkspace).mockResolvedValue(null);
    const response = await PUT(request({ draft, version: 3 }));
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain("have not been saved");
  });

  it("rejects oversized drafts and browser-supplied tenant identifiers", async () => {
    expect((await PUT(request({ draft: { ...draft, text: "x".repeat(30001) }, version: 0 }))).status).toBe(400);
    expect((await PUT(request({ draft: { ...draft, package: { checklist: [], questions: [], sections: [{ heading: "Heading", text: "x".repeat(30000) }] } }, version: 0 }))).status).toBe(400);
    expect((await PUT(request({ draft, version: 0, tenant_id: "another-org" }))).status).toBe(400);
    expect(saveProposalWorkspace).not.toHaveBeenCalled();
  });

  it("surfaces database failures instead of claiming a save", async () => {
    vi.mocked(saveProposalWorkspace).mockRejectedValue(new Error("database unavailable"));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await PUT(request({ draft, version: 0 }));
    expect(response.status).toBe(503);
    expect((await response.json()).error).toContain("Could not save");
    log.mockRestore();
  });
});
