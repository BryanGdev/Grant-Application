import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/demo-guard", () => ({ demoGuard: vi.fn() }));
vi.mock("@/lib/grants-gov", () => ({ searchGrantsGov: vi.fn(), fetchGrantDetail: vi.fn() }));

import { demoGuard } from "@/lib/demo-guard";
import { searchGrantsGov } from "@/lib/grants-gov";
import { POST } from "./route";

describe("federal search provenance", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(demoGuard).mockResolvedValue(null);
  });

  it("returns the exact requested queries and identifies failed queries", async () => {
    vi.mocked(searchGrantsGov).mockImplementation(async (term) => {
      if (term === "mentor") throw new Error("unavailable");
      return [];
    });
    const response = await POST(new Request("http://localhost/api/grants/live", { method: "POST", body: JSON.stringify({
      keyword: "youth mentoring", profile: {}, criteria: { categories: ["mental health", "rural communities"] },
    }) }));
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.provenance.searchTerms).toEqual(vi.mocked(searchGrantsGov).mock.calls.map(([term]) => term));
    expect(data.provenance.searchTerms).toContain("mental health");
    expect(data.provenance.failedSearchTerms).toEqual(["mentor"]);
    expect(data.notice).toContain("results may be incomplete");
  });
});
