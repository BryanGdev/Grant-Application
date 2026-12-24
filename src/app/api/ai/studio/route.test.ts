import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

vi.mock("@/lib/accounts", () => ({ authorize: vi.fn() }));
vi.mock("@/lib/demo-guard", () => ({ demoGuard: vi.fn() }));
vi.mock("@/lib/llm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/llm")>();
  return { ...actual, configuredProviders: vi.fn() };
});

import { authorize } from "@/lib/accounts";
import { demoGuard } from "@/lib/demo-guard";
import { configuredProviders } from "@/lib/llm";
import { POST } from "./route";

const request = () => new Request("http://localhost/api/ai/studio", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ action: "analyze-opportunity", title: "Opportunity", funder: "", text: "A funding opportunity for community programs.", profile: {} }),
});

describe("uploaded opportunity analysis access", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(demoGuard).mockResolvedValue(null);
  });

  describe("draft follow-up validation", () => {
    const draft = {
      action: "draft", requirement: { id: "r1", title: "Project", description: "Describe the project", kind: "section", required: true, limit: null },
      funder: "Funder", opportunity: "Opportunity", answers: [], existingDraft: "Existing draft", profile: {},
    };
    const send = (body: unknown) => POST(new Request("http://localhost/api/ai/studio", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));

    beforeEach(() => {
      vi.resetAllMocks();
      vi.mocked(demoGuard).mockResolvedValue(null);
      vi.mocked(configuredProviders).mockReturnValue([{ id: "test", label: "Test", complete: async () => ({ text: JSON.stringify({ draft: "Updated", factReferences: [], openQuestions: [], notes: [] }) }) }]);
    });

    describe("review finding information", () => {
      const body = { action: "revise", proposal: "Original proposal", findings: [{ issue: "Missing outcome", fix: "Add outcome", information: "Serves 20 people" }], profile: {} };
      const send = (payload: unknown) => POST(new Request("http://localhost/api/ai/studio", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }));
      beforeEach(() => {
        vi.resetAllMocks();
        vi.mocked(demoGuard).mockResolvedValue(null);
        vi.mocked(configuredProviders).mockReturnValue([{ id: "test", label: "Test", complete: async () => ({ text: JSON.stringify({ revised: "Updated proposal", changes: [] }) }) }]);
      });
      it("accepts finding details and existing clients without details", async () => {
        expect((await send(body)).status).toBe(200);
        expect((await send({ ...body, findings: [{ issue: "Missing outcome", fix: "Add outcome" }] })).status).toBe(200);
      });
      it("rejects oversized supplied information", async () => {
        expect((await send({ ...body, findings: [{ ...body.findings[0], information: "a".repeat(2001) }] })).status).toBe(400);
        expect(configuredProviders).not.toHaveBeenCalled();
      });
    });

    it("accepts valid follow-ups and preserves backwards-compatible requests", async () => {
      expect((await send({ ...draft, followUpAnswers: [{ question: "How many?", answer: "Twenty" }] })).status).toBe(200);
      expect((await send(draft)).status).toBe(200);
    });

    it("rejects empty answers and too many follow-ups before calling a provider", async () => {
      expect((await send({ ...draft, followUpAnswers: [{ question: "How many?", answer: " " }] })).status).toBe(400);
      expect((await send({ ...draft, followUpAnswers: Array.from({ length: 13 }, () => ({ question: "Q?", answer: "A" })) })).status).toBe(400);
      expect(configuredProviders).not.toHaveBeenCalled();
    });
  });

  it("requires Grant Studio access before processing", async () => {
    vi.mocked(demoGuard).mockResolvedValue(NextResponse.json({ error: "Forbidden" }, { status: 403 }));
    expect((await POST(request())).status).toBe(403);
    expect(authorize).not.toHaveBeenCalled();
    expect(configuredProviders).not.toHaveBeenCalled();
  });

  it("also requires grant discovery permission before invoking the provider", async () => {
    vi.mocked(authorize).mockResolvedValue({ response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });
    expect((await POST(request())).status).toBe(403);
    expect(authorize).toHaveBeenCalledWith(expect.any(Request), { permission: "grant_search" });
    expect(configuredProviders).not.toHaveBeenCalled();
  });

  it("returns a structured review when both permissions are granted", async () => {
    vi.mocked(authorize).mockResolvedValue({ user: {
      id: "test", email: "", name: "", role: "user", organizationId: "org", organizationName: "",
      impersonatedBy: null, permissions: { ai_assistant: false, grant_search: true, grant_studio: true, profile_edit: false, pipeline: false },
    } });
    vi.mocked(configuredProviders).mockReturnValue([{
      id: "test", label: "Test", complete: async () => ({ text: JSON.stringify({
        summary: "Review the announcement.", alignment: [], eligibilityConsiderations: ["Confirm eligibility."],
        risks: [], missingInformation: ["Confirm the deadline."], nextSteps: ["Review funder guidance."],
      }) }),
    }]);
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect((await response.json()).result.missingInformation).toEqual(["Confirm the deadline."]);
  });
});
