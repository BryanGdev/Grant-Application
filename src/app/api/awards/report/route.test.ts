import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

vi.mock("@/lib/accounts", () => ({ authorize: vi.fn() }));
vi.mock("@/lib/demo-guard", () => ({ demoGuard: vi.fn() }));
vi.mock("@/lib/award-tracking-db", () => ({ listAwards: vi.fn() }));
vi.mock("@/lib/llm", () => ({ configuredProviders: vi.fn(), completeJson: vi.fn() }));

import { authorize, type SessionUser } from "@/lib/accounts";
import { demoGuard } from "@/lib/demo-guard";
import { listAwards } from "@/lib/award-tracking-db";
import { completeJson, configuredProviders, type LlmProvider } from "@/lib/llm";
import { POST } from "./route";

const user: SessionUser = { id: "u", organizationId: "org", email: "", name: "", role: "user", organizationName: "", impersonatedBy: null, permissions: { ai_assistant: true, grant_search: true, grant_studio: true, profile_edit: true, pipeline: true } };
const id = "11111111-1111-4111-8111-111111111111";
const request = () => new Request("http://localhost/api/awards/report", { method: "POST", body: JSON.stringify({ awardId: id }) });

describe("award reporting", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(authorize).mockResolvedValue({ user });
    vi.mocked(demoGuard).mockResolvedValue(null);
  });
  it("uses tenant-owned data and excludes voided expenses", async () => {
    vi.mocked(listAwards).mockResolvedValue({
      awards: [{ id, title: "Grant", funder: "F", amountCents: 50000, awardDate: "2026-01-01", evidence: "notice", createdAt: "" }],
      expenses: [
        { id: "e", awardId: id, amountCents: 12500, expenseDate: "2026-02-01", description: "Supplies", category: "Materials", receiptReference: "", voidReason: null, createdAt: "" },
        { id: "x", awardId: id, amountCents: 999, expenseDate: "2026-02-01", description: "Duplicate", category: "Other", receiptReference: "", voidReason: "duplicate", createdAt: "" },
      ],
    });
    vi.mocked(configuredProviders).mockReturnValue([{ id: "test", label: "Test", complete: vi.fn() } as LlmProvider]);
    vi.mocked(completeJson).mockResolvedValue({ summary: "Review records.", reviewItems: [] });
    const response = await POST(request());
    const body = await response.json();
    expect(body.totals).toEqual({ awardedCents: 50000, spentCents: 12500, remainingCents: 37500, expenseCount: 1 });
    expect(listAwards).toHaveBeenCalledWith("org");
    expect(JSON.stringify(vi.mocked(completeJson).mock.calls)).toContain("Materials");
  });
  it("requires both assistant and pipeline permissions", async () => {
    vi.mocked(demoGuard).mockResolvedValue(NextResponse.json({ error: "Forbidden" }, { status: 403 }));
    expect((await POST(request())).status).toBe(403);
    expect(listAwards).not.toHaveBeenCalled();
  });
});
