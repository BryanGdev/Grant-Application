import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const db = vi.hoisted(() => ({
  release: vi.fn(),
  clientQuery: vi.fn(async (sql: string): Promise<{ rows: Record<string, unknown>[] }> => ({ rows: sql.includes("SELECT id FROM conversations") ? [{ id: "stored-id" }] : [] })),
  poolQuery: vi.fn(async (...args: [string, unknown[]?]) => {
    void args;
    return { rows: [{ id: "reply", content: "Search complete", created_at: new Date().toISOString() }] };
  }),
}));
vi.mock("@/lib/db", () => ({
  getPool: () => ({ connect: async () => ({ query: db.clientQuery, release: db.release }), query: db.poolQuery }),
}));
vi.mock("@/lib/accounts", () => ({
  authorize: vi.fn(async (_request: Request, options: { permission: string }) => options.permission === "ai_assistant"
    ? { user: { id: "test-user" } }
    : { response: NextResponse.json({ error: "Access turned off" }, { status: 403 }) }),
  logEvent: vi.fn(),
}));
vi.mock("@/lib/assistant-tools", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/assistant-tools")>();
  return { ...actual, planAssistantAction: vi.fn() };
});
vi.mock("@/app/api/ai/studio/route", () => ({ POST: vi.fn() }));

import { authorize, type SessionUser } from "@/lib/accounts";
import { planAssistantAction } from "@/lib/assistant-tools";
import { POST as studio } from "@/app/api/ai/studio/route";
import { POST } from "./route";

describe("assistant message actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(planAssistantAction).mockResolvedValue({
      action: "search", query: "youth mentoring", section: "", funder: "", opportunity: "", fullProposal: false, useWorkspaceDraft: false, target: null, profileUpdate: {},
    });
  });

  it("rechecks the feature permission before searching and forwards the session", async () => {
    const request = new NextRequest("http://localhost/api/ai/conversations/local-test/messages", {
      method: "POST",
      headers: { cookie: "gg_session=test-session", "content-type": "application/json" },
      body: JSON.stringify({ content: "Find youth mentoring grants", profile: {} }),
    });
    const response = await POST(request, { params: Promise.resolve({ id: "local-test" }) });
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body.message.content).toContain("Access turned off");
    const calls = vi.mocked(authorize).mock.calls;
    expect(calls.filter(([, options]) => options?.permission === "grant_search")).toHaveLength(2);
    expect(calls.every(([req]) => req.headers.get("cookie") === "gg_session=test-session")).toBe(true);
  });

  it("does not plan or run actions if assistant access is denied", async () => {
    vi.mocked(authorize).mockResolvedValueOnce({ response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });
    const request = new NextRequest("http://localhost/api/ai/conversations/local-test/messages", {
      method: "POST", body: JSON.stringify({ content: "Find grants" }),
    });
    const response = await POST(request, { params: Promise.resolve({ id: "local-test" }) });
    expect(response.status).toBe(403);
    expect(planAssistantAction).not.toHaveBeenCalled();
  });

  it("releases the conversation connection before running slow assistant tools", async () => {
    vi.mocked(planAssistantAction).mockImplementation(async () => {
      expect(db.release).toHaveBeenCalledOnce();
      return { action: "search", query: "youth mentoring", section: "", funder: "", opportunity: "", fullProposal: false, useWorkspaceDraft: false, target: null, profileUpdate: {} };
    });
    const request = new NextRequest("http://localhost/api/ai/conversations/stored-id/messages", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: "Find grants", profile: {} }),
    });
    const response = await POST(request, { params: Promise.resolve({ id: "stored-id" }) });
    expect(response.status).toBe(201);
    expect(db.poolQuery).toHaveBeenCalledTimes(2);
  });

  it("transfers the original draft to the requested proposal workspace without invoking the planner", async () => {
    const draft = { text: "Original proposal text", section: "Full proposal", funder: "", opportunity: "" };
    const user: SessionUser = { id: "test-user", email: "", name: "", role: "user", organizationId: "test-org", organizationName: "", impersonatedBy: null, permissions: { ai_assistant: true, grant_search: true, grant_studio: true, profile_edit: true, pipeline: true } };
    vi.mocked(authorize).mockResolvedValueOnce({ user });
    vi.mocked(authorize).mockResolvedValueOnce({ user });
    const request = new NextRequest("http://localhost/api/ai/conversations/local-test/messages", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: "Place the Draft you created in to my Proposal workspace", history: [
        { role: "user", content: "Write a proposal" }, { role: "assistant", content: "Here is your draft", draft },
        { role: "user", content: "Try again" }, { role: "assistant", content: "Grant Studio could not complete the draft." },
      ] }),
    });
    const response = await POST(request, { params: Promise.resolve({ id: "local-test" }) });
    const body = await response.json();
    expect(body.transferTarget).toBe("proposal");
    expect(body.draft).toEqual(draft);
    expect(planAssistantAction).not.toHaveBeenCalled();
  });

  it("retrieves a stored draft from the owned conversation and skips later errors", async () => {
    const draft = { text: "Stored proposal content", section: "Full proposal", funder: "", opportunity: "" };
    const user: SessionUser = { id: "test-user", email: "", name: "", role: "user", organizationId: "test-org", organizationName: "", impersonatedBy: null, permissions: { ai_assistant: true, grant_search: true, grant_studio: true, profile_edit: true, pipeline: true } };
    vi.mocked(authorize).mockResolvedValueOnce({ user }).mockResolvedValueOnce({ user });
    db.clientQuery.mockImplementationOnce(async () => ({ rows: [{ id: "stored-id" }] }));
    db.clientQuery.mockImplementationOnce(async () => ({ rows: [
      { role: "assistant", content: "Grant Studio could not complete the draft.", metadata: null },
      { role: "user", content: "Try again", metadata: null },
      { role: "assistant", content: "Your proposal", metadata: { draft } },
      { role: "user", content: "Write a proposal", metadata: null },
    ] }));
    const request = new NextRequest("http://localhost/api/ai/conversations/stored-id/messages", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: "Place in Proposal Workspace not Grant Studio" }),
    });
    const response = await POST(request, { params: Promise.resolve({ id: "stored-id" }) });
    const body = await response.json();
    expect(body.draft).toEqual(draft);
    expect(body.transferTarget).toBe("proposal");
    expect(planAssistantAction).not.toHaveBeenCalled();
  });

  it("does not offer a transfer when workspace permission is denied", async () => {
    const request = new NextRequest("http://localhost/api/ai/conversations/local-test/messages", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: "Place this draft in Proposal workspace", history: [
        { role: "user", content: "Write a proposal" },
        { role: "assistant", content: "Draft", draft: { text: "Draft content", section: "Proposal", funder: "", opportunity: "" } },
      ] }),
    });
    const response = await POST(request, { params: Promise.resolve({ id: "local-test" }) });
    const body = await response.json();
    expect(body.message.content).toContain("Access turned off");
    expect(body.draft).toBeUndefined();
    expect(body.transferTarget).toBeUndefined();
    expect(planAssistantAction).not.toHaveBeenCalled();
  });

  it("returns a section revision for the open proposal rather than a replacement draft", async () => {
    vi.mocked(studio).mockResolvedValueOnce(NextResponse.json({ result: { revised: "Updated letter", changes: [] } }));
    const workspaceDraft = { text: "Cover letter\n\nOriginal letter\n\nBudget narrative\n\nBudget", section: "Full proposal", opportunity: "Project", funder: "Funder", package: { checklist: [], questions: [], sections: [{ heading: "Cover letter", text: "Original letter" }, { heading: "Budget narrative", text: "Budget" }] } };
    const request = new NextRequest("http://localhost/api/ai/conversations/local-test/messages", {
      method: "POST", headers: { "content-type": "application/json", cookie: "gg_session=test-session" },
      body: JSON.stringify({ content: "Change the Cover Letter and place it in the Proposal workspace", profile: {}, workspaceDraft }),
    });
    const response = await POST(request, { params: Promise.resolve({ id: "local-test" }) });
    const body = await response.json();
    expect(body.workspaceRevision).toEqual({ title: "Project", funder: "Funder", baseText: workspaceDraft.text, sectionIndex: 0, heading: "Cover letter", revisedText: "Updated letter" });
    expect(body.draft).toBeUndefined();
    expect(planAssistantAction).not.toHaveBeenCalled();
    const passed = vi.mocked(studio).mock.calls[0][0];
    expect(passed.headers.get("cookie")).toBe("gg_session=test-session");
    expect((await passed.json()).proposal).toBe("Original letter");
  });

  it("recognizes organizational background and revises only that section", async () => {
    vi.mocked(studio).mockResolvedValueOnce(NextResponse.json({ result: { revised: "Updated background", changes: [] } }));
    const workspaceDraft = { text: "Cover letter\n\nLetter\n\nOrganization background\n\nOriginal background", section: "Full proposal", opportunity: "Project", funder: "", package: { checklist: [], questions: [], sections: [{ heading: "Cover letter", text: "Letter" }, { heading: "Organization background", text: "Original background" }] } };
    const request = new NextRequest("http://localhost/api/ai/conversations/local-test/messages", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: "Change the Organizational Background", profile: {}, workspaceDraft }),
    });
    const response = await POST(request, { params: Promise.resolve({ id: "local-test" }) });
    const body = await response.json();
    expect(body.workspaceRevision).toEqual(expect.objectContaining({ sectionIndex: 1, heading: "Organization background", revisedText: "Updated background" }));
    expect((await vi.mocked(studio).mock.calls[0][0].json()).proposal).toBe("Original background");
    expect(planAssistantAction).not.toHaveBeenCalled();
  });

  it("offers the existing cover letter for the exact follow-up request without generating a new draft", async () => {
    const user: SessionUser = { id: "test-user", email: "", name: "", role: "user", organizationId: "test-org", organizationName: "", impersonatedBy: null, permissions: { ai_assistant: true, grant_search: true, grant_studio: true, profile_edit: true, pipeline: true } };
    vi.mocked(authorize).mockResolvedValueOnce({ user }).mockResolvedValueOnce({ user });
    const workspaceDraft = { text: "Cover letter\n\nOriginal\n\nBudget narrative\n\nBudget", section: "Full proposal", opportunity: "Project", funder: "", package: { checklist: [], questions: [], sections: [{ heading: "Cover letter", text: "Original" }, { heading: "Budget narrative", text: "Budget" }] } };
    const draft = { ...workspaceDraft, text: "## Cover letter\n\nUpdated letter\n\n## Budget narrative\n\nUpdated budget" };
    const request = new NextRequest("http://localhost/api/ai/conversations/local-test/messages", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: "post your created draft in the cover letter section", workspaceDraft, history: [{ role: "assistant", content: "Proposed revision", draft }] }),
    });
    const response = await POST(request, { params: Promise.resolve({ id: "local-test" }) });
    const body = await response.json();
    expect(body.workspaceRevision).toEqual({ title: "Project", funder: "", baseText: workspaceDraft.text, sectionIndex: 0, heading: "Cover letter", revisedText: "Updated letter" });
    expect(body.draft).toBeUndefined();
    expect(planAssistantAction).not.toHaveBeenCalled();
    expect(studio).not.toHaveBeenCalled();
  });

  it("does not offer a section transfer without workspace permission", async () => {
    const workspaceDraft = { text: "Cover letter\n\nOriginal", section: "Full proposal", opportunity: "Project", funder: "", package: { checklist: [], questions: [], sections: [{ heading: "Cover letter", text: "Original" }] } };
    const request = new NextRequest("http://localhost/api/ai/conversations/local-test/messages", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: "post your created draft in the cover letter section", workspaceDraft }),
    });
    const response = await POST(request, { params: Promise.resolve({ id: "local-test" }) });
    const body = await response.json();
    expect(body.message.content).toContain("Access turned off");
    expect(body.workspaceRevision).toBeUndefined();
  });

  it("retrieves a previous section suggestion from the owned conversation", async () => {
    const user: SessionUser = { id: "test-user", email: "", name: "", role: "user", organizationId: "test-org", organizationName: "", impersonatedBy: null, permissions: { ai_assistant: true, grant_search: true, grant_studio: true, profile_edit: true, pipeline: true } };
    vi.mocked(authorize).mockResolvedValueOnce({ user }).mockResolvedValueOnce({ user });
    const workspaceDraft = { text: "Cover letter\n\nOriginal", section: "Full proposal", opportunity: "Project", funder: "", package: { checklist: [], questions: [], sections: [{ heading: "Cover letter", text: "Original" }] } };
    const revision = { title: "Project", funder: "", baseText: workspaceDraft.text, sectionIndex: 0, heading: "Cover letter", revisedText: "Previous revision" };
    db.clientQuery.mockImplementationOnce(async () => ({ rows: [{ id: "stored-id" }] }));
    db.clientQuery.mockImplementationOnce(async () => ({ rows: [{ role: "assistant", content: "Proposed letter", metadata: { workspaceRevision: revision } }] }));
    const request = new NextRequest("http://localhost/api/ai/conversations/stored-id/messages", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: "post your created draft in the cover letter section", workspaceDraft }),
    });
    const response = await POST(request, { params: Promise.resolve({ id: "stored-id" }) });
    const body = await response.json();
    expect(body.workspaceRevision).toEqual(revision);
    expect(studio).not.toHaveBeenCalled();
  });

  it("stores the suggested section revision in conversation metadata", async () => {
    vi.mocked(studio).mockResolvedValueOnce(NextResponse.json({ result: { revised: "Updated letter", changes: [] } }));
    const workspaceDraft = { text: "Cover letter\n\nOriginal", section: "Full proposal", opportunity: "Project", funder: "", package: { checklist: [], questions: [], sections: [{ heading: "Cover letter", text: "Original" }] } };
    const request = new NextRequest("http://localhost/api/ai/conversations/stored-id/messages", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: "Change the cover letter", profile: {}, workspaceDraft }),
    });
    const response = await POST(request, { params: Promise.resolve({ id: "stored-id" }) });
    expect(response.status).toBe(201);
    const stored = JSON.parse(String(vi.mocked(db.poolQuery).mock.calls[0][1]?.[3]));
    expect(stored.workspaceRevision).toEqual(expect.objectContaining({ heading: "Cover letter", revisedText: "Updated letter", baseText: workspaceDraft.text }));
  });

  it("does not offer an apply action when studio access is denied", async () => {
    vi.mocked(studio).mockResolvedValueOnce(NextResponse.json({ error: "Access turned off" }, { status: 403 }));
    const workspaceDraft = { text: "Cover letter\n\nOriginal", section: "Full proposal", opportunity: "Project", funder: "", package: { checklist: [], questions: [], sections: [{ heading: "Cover letter", text: "Original" }] } };
    const request = new NextRequest("http://localhost/api/ai/conversations/local-test/messages", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: "Change the cover letter", profile: {}, workspaceDraft }),
    });
    const response = await POST(request, { params: Promise.resolve({ id: "local-test" }) });
    const body = await response.json();
    expect(body.message.content).toContain("Access turned off");
    expect(body.workspaceRevision).toBeUndefined();
  });
});
