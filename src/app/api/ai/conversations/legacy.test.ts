import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

vi.mock("@/lib/accounts", () => ({ authorize: vi.fn() }));
vi.mock("@/lib/db", () => ({ getPool: vi.fn() }));

import { authorize } from "@/lib/accounts";
import { getPool } from "@/lib/db";
import { POST as uploadDocument } from "./[id]/documents/route";
import { PATCH as updateRecommendation } from "./[id]/recommendations/route";

const user = {
  id: "user", email: "", name: "", role: "user" as const, organizationId: "org", organizationName: "",
  impersonatedBy: null, permissions: { ai_assistant: true, grant_search: true, grant_studio: true, profile_edit: true, pipeline: true },
};

describe("legacy assistant safeguards", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(authorize).mockResolvedValue({ user });
  });

  it("does not claim to upload a file or create a record", async () => {
    const response = await uploadDocument(new NextRequest("http://localhost/api/ai/conversations/1/documents", { method: "POST" }));
    expect(response.status).toBe(503);
    expect((await response.json()).message).toContain("No file was stored");
    expect(getPool).not.toHaveBeenCalled();
  });

  it("still requires assistant permission for document uploads", async () => {
    vi.mocked(authorize).mockResolvedValue({ response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });
    const response = await uploadDocument(new NextRequest("http://localhost/api/ai/conversations/1/documents", { method: "POST" }));
    expect(response.status).toBe(403);
  });

  it.each(["applied", "awarded"])("rejects unsupported %s status without evidence", async (status) => {
    const response = await updateRecommendation(new NextRequest("http://localhost/api/ai/conversations/1/recommendations?recommendationId=2", {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }),
    }), { params: Promise.resolve({ id: "1" }) });
    expect(response.status).toBe(400);
    expect((await response.json()).message).toContain("supporting evidence");
    expect(getPool).not.toHaveBeenCalled();
  });
});
