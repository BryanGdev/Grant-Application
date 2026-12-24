import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

vi.mock("@/lib/accounts", () => ({ authorize: vi.fn() }));
vi.mock("@/lib/award-tracking-db", () => ({ listAwards: vi.fn(), addAward: vi.fn(), addExpense: vi.fn(), voidExpense: vi.fn() }));

import { authorize, type SessionUser } from "@/lib/accounts";
import { addAward, addExpense, listAwards } from "@/lib/award-tracking-db";
import { GET, POST } from "./route";

const user: SessionUser = {
  id: "user", organizationId: "org", email: "", name: "", role: "user", organizationName: "",
  impersonatedBy: { id: "actor", name: "", email: "" },
  permissions: { ai_assistant: true, grant_search: true, grant_studio: true, profile_edit: true, pipeline: true },
};
const award = { title: "Project", funder: "Funder", amountCents: 10000, awardDate: "2026-01-01", evidence: "Award notice" };
const request = (body: object) => new Request("http://localhost/api/awards", { method: "POST", body: JSON.stringify(body) });

describe("award records API", () => {
  beforeEach(() => { vi.resetAllMocks(); vi.mocked(authorize).mockResolvedValue({ user }); });
  it("requires pipeline permission before reading", async () => {
    vi.mocked(authorize).mockResolvedValueOnce({ response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });
    expect((await GET(new Request("http://localhost"))).status).toBe(403);
    expect(listAwards).not.toHaveBeenCalled();
  });
  it("derives organization and audit actor from the session", async () => {
    expect((await POST(request({ action: "award", award }))).status).toBe(201);
    expect(addAward).toHaveBeenCalledWith("org", "user", "actor", award);
    expect((await POST(request({ action: "award", award, tenantId: "another" }))).status).toBe(400);
  });
  it("does not attach expenses to an award outside the tenant", async () => {
    vi.mocked(addExpense).mockResolvedValue(false);
    const expense = { awardId: "11111111-1111-4111-8111-111111111111", expenseDate: "2026-02-01", description: "Supplies", category: "Materials", amountCents: 100, receiptReference: "" };
    expect((await POST(request({ action: "expense", expense }))).status).toBe(404);
    expect(addExpense).toHaveBeenCalledWith("org", "user", "actor", expense);
  });
});
