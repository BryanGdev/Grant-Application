import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

vi.mock("@/lib/accounts", () => ({ authorize: vi.fn() }));
vi.mock("@/lib/proposal-workspace-db", () => ({ createSavedSearch: vi.fn(), listSavedSearches: vi.fn(), loadSavedSearch: vi.fn() }));
import { authorize, type SessionUser } from "@/lib/accounts";
import { createSavedSearch, loadSavedSearch } from "@/lib/proposal-workspace-db";
import type { SavedSearch } from "@/lib/saved-search";
import { GET, POST } from "./route";

const user: SessionUser = { id: "u", organizationId: "org", email: "", name: "", role: "user", organizationName: "", impersonatedBy: null, permissions: { ai_assistant: true, grant_search: true, grant_studio: true, profile_edit: true, pipeline: true } };
const search = {
  keyword: "youth grants", communityQuery: "youth grants", criteria: null,
  sources: { grants: true, funders: false, web: false },
  grants: { qualified: [], needsVerification: [], excluded: { count: 0, reasons: {} }, profileGaps: [], searched: 0, notice: null, provenance: { retrievedAt: "2026-01-01" } },
  community: null, errors: [], analyses: {},
};

describe("saved search API", () => {
  beforeEach(() => { vi.resetAllMocks(); vi.mocked(authorize).mockResolvedValue({ user }); });
  it("saves a search snapshot under the authenticated organization", async () => {
    vi.mocked(createSavedSearch).mockResolvedValue({ id: "id", created_at: new Date() });
    const request = new Request("http://localhost/api/saved-searches", { method: "POST", body: JSON.stringify(search) });
    expect((await POST(request)).status).toBe(201);
    expect(createSavedSearch).toHaveBeenCalledWith("org", search);
  });
  it("does not allow a browser to select another tenant", async () => {
    const request = new Request("http://localhost/api/saved-searches", { method: "POST", body: JSON.stringify({ ...search, tenantId: "other" }) });
    expect((await POST(request)).status).toBe(400);
    expect(createSavedSearch).not.toHaveBeenCalled();
  });
  it("only loads results scoped to the current tenant", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    vi.mocked(loadSavedSearch).mockResolvedValue(null);
    expect((await GET(new Request(`http://localhost/api/saved-searches?id=${id}`))).status).toBe(404);
    expect(loadSavedSearch).toHaveBeenCalledWith("org", id);
    vi.mocked(authorize).mockResolvedValueOnce({ response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });
    expect((await GET(new Request("http://localhost/api/saved-searches"))).status).toBe(403);
  });
  it("round-trips representative grant, web and funder research snapshots", async () => {
    const qualification = { status: "needs_verification" as const, checks: [{ kind: "tax" as const, status: "unknown" as const, requirement: "Nonprofit", detail: "Confirm status", quote: "", needs: "profile" as const }] };
    const snapshot: SavedSearch = {
      ...search,
      sources: { grants: true, funders: true, web: true },
      grants: { ...search.grants, needsVerification: [{ detail: {
        id: "123", number: "ABC", title: "Youth program", funder: "Agency", deadline: null, openDate: null, status: "posted", assistanceListings: [], sourceUrl: "https://grants.gov", source: "Grants.gov", summary: "Synopsis", eligibilityText: "", applicantTypes: [], fundingInstruments: [], categories: [], awardFloor: null, awardCeiling: 10000, numberOfAwards: null, costSharing: null, contactEmail: null, guidelinesUrl: null,
      }, fit: { score: 60, eligibility: "needs_verification", eligibilityReasons: [], disqualifiers: [], missing: ["Tax status"], evidence: [], components: [], daysToDeadline: null, qualification, relevance: "strong" } }] },
      community: {
        funders: { prospects: [{ ein: "12", name: "Foundation", city: "", state: "KY", kind: "foundation", ntee: null, scope: "state", matchedOn: [], assets: null, revenue: null, taxYear: null, sourceUrl: "https://example.org", filingUrl: null }], hidden: 0, statesSearched: ["KY"] },
        web: { qualified: [], needsVerification: [{ name: "Grant", funder: "Foundation", type: "grant", url: "https://example.org/grant", pageTitle: "Grant", aiSummary: "Review", reportedDeadline: null, qualification, evidence: qualification.checks, relevance: "strong", fetchedAt: "2026-01-01" }], excluded: { count: 0, reasons: {} }, rejected: { count: 0, reasons: {} }, candidatesFound: 1, providers: ["test"] },
        errors: {}, retrievedAt: "2026-01-01",
      },
      analyses: { "12": { status: "error", message: "Research was still running. Retry." } },
    };
    vi.mocked(createSavedSearch).mockResolvedValue({ id: "id", created_at: new Date() });
    expect((await POST(new Request("http://localhost/api/saved-searches", { method: "POST", body: JSON.stringify(snapshot) }))).status).toBe(201);
    expect(createSavedSearch).toHaveBeenCalledWith("org", snapshot);
    vi.mocked(loadSavedSearch).mockResolvedValue(snapshot);
    const response = await GET(new Request("http://localhost/api/saved-searches?id=11111111-1111-4111-8111-111111111111"));
    expect(await response.json()).toEqual({ search: snapshot });
  });
});
