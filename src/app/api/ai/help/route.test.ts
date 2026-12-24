import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

vi.mock("@/lib/accounts", () => ({ authorize: vi.fn() }));
vi.mock("@/lib/bedrock", () => ({ getReply: vi.fn() }));

import { authorize, type SessionUser } from "@/lib/accounts";
import { getReply } from "@/lib/bedrock";
import { POST } from "./route";

const user: SessionUser = {
  id: "test-user", email: "", name: "", role: "user", organizationId: "test-org",
  organizationName: "", impersonatedBy: null,
  permissions: { ai_assistant: true, grant_search: true, grant_studio: true, profile_edit: true, pipeline: true },
};

function request(body: unknown) {
  return new Request("http://localhost/api/ai/help", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
}

describe("AI Help Center", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(authorize).mockResolvedValue({ user });
    vi.mocked(getReply).mockResolvedValue("Open Submission tracker to add an application.");
  });

  it("uses the support guide and prior conversation without exposing account data", async () => {
    const history = [{ role: "user", content: "How do I track a grant?" }, { role: "assistant", content: "Use Submission tracker." }];
    const response = await POST(request({ content: "What about documents?", history }));
    expect(await response.json()).toEqual({ answer: "Open Submission tracker to add an application." });
    expect(authorize).toHaveBeenCalledWith(expect.any(Request), { permission: "ai_assistant" });
    expect(getReply).toHaveBeenCalledWith("What about documents?", expect.stringContaining("does not upload documents, send email, submit applications"), undefined, history);
  });

  it("does not invoke the provider when AI permission is denied", async () => {
    vi.mocked(authorize).mockResolvedValueOnce({ response: NextResponse.json({ error: "Access turned off" }, { status: 403 }) });
    const response = await POST(request({ content: "Help", history: [] }));
    expect(response.status).toBe(403);
    expect(getReply).not.toHaveBeenCalled();
  });

  it("rejects malformed or out-of-order history", async () => {
    const response = await POST(request({ content: "Help", history: [{ role: "assistant", content: "Hello" }] }));
    expect(response.status).toBe(400);
    expect(getReply).not.toHaveBeenCalled();
  });

  it("reports provider failure without claiming an answer", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getReply).mockRejectedValueOnce(new Error("provider failed"));
    const response = await POST(request({ content: "Help", history: [] }));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "The AI Help Center is unavailable right now. Please try again." });
    log.mockRestore();
  });
});
