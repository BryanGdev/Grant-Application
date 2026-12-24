import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { copyToClipboard, officialListingUrl, SearchTermsSummary } from "./LiveSearch";
import { SavedSearchSchema } from "@/lib/saved-search";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("official listing embed URLs", () => {
  it("allows an official Grants.gov opportunity URL", () => {
    expect(officialListingUrl("https://www.grants.gov/search-results-detail/360364")).toBe("https://www.grants.gov/search-results-detail/360364");
  });

  it.each([
    "https://www.grants.gov.attacker.example/search-results-detail/360364",
    "https://www.grants.gov@attacker.example/search-results-detail/360364",
    "http://www.grants.gov/search-results-detail/360364",
    "https://www.grants.gov/other",
    "https://www.grants.gov/search-results-detail/360364?redirect=https://attacker.example",
    "javascript:alert(1)",
  ])("rejects unsafe or non-listing URL %s", (url) => {
    expect(officialListingUrl(url)).toBeUndefined();
  });
});

describe("search query visibility", () => {
  const criteria = { categories: ["mental health", "rural communities"], geography: "Kentucky", fundingMin: null, fundingMax: null, deadlineDays: null };
  const sources = { grants: true, funders: false, web: true };

  it("shows each actual federal query, failed terms, planner suggestions, and the community query", () => {
    const html = renderToStaticMarkup(createElement(SearchTermsSummary, {
      phrase: "youth mentoring", criteria, sources, searchTerms: ["youth mentoring", "mentor", "mental health"],
      failedSearchTerms: ["mentor"], communityQuery: "youth mentoring (focus: mental health; location: Kentucky)", loading: false,
    }));
    expect(html).toContain("youth mentoring");
    expect(html).toContain("mentor<strong> — request failed");
    expect(html).toContain("rural communities");
    expect(html).toContain("location: Kentucky");
    expect(html).toContain("AI web research query");
  });

  it("does not invent federal queries for older saved snapshots", () => {
    const html = renderToStaticMarkup(createElement(SearchTermsSummary, {
      phrase: "youth mentoring", criteria, sources, searchTerms: undefined, failedSearchTerms: [], communityQuery: "youth mentoring", loading: false,
    }));
    expect(html).toContain("not recorded in this saved snapshot");
    const snapshot = { keyword: "youth mentoring", communityQuery: "youth mentoring", criteria, sources, community: null, errors: [], analyses: {}, grants: {
      qualified: [], needsVerification: [], excluded: { count: 0, reasons: {} }, profileGaps: [], searched: 0, notice: null, provenance: { retrievedAt: "2026-01-01" },
    } };
    expect(SavedSearchSchema.safeParse(snapshot).success).toBe(true);
    expect(SavedSearchSchema.parse({ ...snapshot, grants: { ...snapshot.grants, provenance: { retrievedAt: "2026-01-01", searchTerms: ["youth mentoring", "mentor"], failedSearchTerms: ["mentor"] } } }).grants?.provenance.searchTerms).toEqual(["youth mentoring", "mentor"]);
  });
});

describe("copying proposal text", () => {
  it("uses the clipboard API when it is available", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    await copyToClipboard("Edited proposal");
    expect(writeText).toHaveBeenCalledWith("Edited proposal");
  });

  it("uses browser copy when the clipboard API is unavailable", async () => {
    const field = { value: "", style: { position: "", left: "" }, setAttribute: vi.fn(), select: vi.fn(), remove: vi.fn() };
    const execCommand = vi.fn().mockReturnValue(true);
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("document", { createElement: vi.fn().mockReturnValue(field), body: { appendChild: vi.fn() }, execCommand });
    await copyToClipboard("Full proposal");
    expect(field.value).toBe("Full proposal");
    expect(field.select).toHaveBeenCalled();
    expect(execCommand).toHaveBeenCalledWith("copy");
    expect(field.remove).toHaveBeenCalled();
  });

  it("reports failure when clipboard access and browser copy are both blocked", async () => {
    const field = { value: "", style: { position: "", left: "" }, setAttribute: vi.fn(), select: vi.fn(), remove: vi.fn() };
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });
    vi.stubGlobal("document", { createElement: vi.fn().mockReturnValue(field), body: { appendChild: vi.fn() }, execCommand: vi.fn().mockReturnValue(false) });
    await expect(copyToClipboard("Full proposal")).rejects.toThrow("Browser copy was not permitted.");
    expect(field.remove).toHaveBeenCalled();
  });
});
