import { describe, expect, it } from "vitest";
import { OrganizationContextSchema } from "./ai-assist";
import type { WebSearchProvider } from "./llm";
import { eligibilitySentences, normalizeUrl, pageMentionsFunder, researchOpportunities } from "./research";
import { isPrivateAddress, parsePublicHttpsUrl } from "./safe-fetch";

const profile = OrganizationContextSchema.parse({
  organizationType: "501(c)(3) nonprofit", taxStatus: "Verified", serviceScope: "county", states: ["Kentucky"], localAreas: "Harlan County",
  geography: "Harlan County, Kentucky", populationGroups: ["youth", "low_income"], mission: "Youth mentoring and community resilience", programs: "Mentoring programs for at-risk youth",
});

const PAGES: Record<string, string> = {
  "https://harlancf.example.org/grants": "Harlan County Community Foundation grants. Nonprofit organizations serving Harlan County youth may apply. Our mentoring and youth development grants support local programs.",
  "https://ohiofund.example.org/apply": "Ohio Youth Fund. Applicants must be nonprofits located in Ohio serving youth mentoring programs.",
  "https://womensfund.example.org/apply": "Women's Fund. Nonprofits serving women and girls may apply for mentoring and youth leadership grants.",
  "https://vague.example.org/about": "Vague Fund is a family foundation that supports youth mentoring in many ways across communities.",
  "https://fishy.example.org/page": "A page about gardening that never mentions the funder at all and talks about tomatoes and soil.",
  "https://offtopic.example.org/apply": "Kentucky Science Fund. Nonprofits in Kentucky may apply for laboratory instrumentation and physics research equipment.",
};

const candidates = [
  { name: "Harlan Youth Grants", funder: "Harlan County Community Foundation", url: "https://harlancf.example.org/grants", type: "community_fund", summary: "Local youth grants", deadline: null },
  { name: "Ohio Youth Fund", funder: "Ohio Youth Fund", url: "https://ohiofund.example.org/apply", type: "grant", summary: "", deadline: null },
  { name: "Women's Leadership", funder: "Women's Fund", url: "https://womensfund.example.org/apply", type: "grant", summary: "", deadline: null },
  { name: "Vague Fund Mentoring", funder: "Vague Fund", url: "https://vague.example.org/about", type: "donor_program", summary: "", deadline: null },
  { name: "Fishy Grant", funder: "Fishy Foundation", url: "https://fishy.example.org/page", type: "grant", summary: "", deadline: null },
  { name: "Invented Fund", funder: "Invented Fund", url: "https://invented.example.org/nowhere", type: "grant", summary: "", deadline: null },
  { name: "Kentucky Science", funder: "Kentucky Science Fund", url: "https://offtopic.example.org/apply", type: "grant", summary: "", deadline: null },
  { name: "Uncited", funder: "Uncited Fund", url: "https://uncited.example.org/x", type: "grant", summary: "", deadline: null },
];

const provider: WebSearchProvider = {
  id: "fake", label: "Fake",
  async search() {
    const cited = candidates.filter((item) => item.funder !== "Uncited Fund").map((item) => ({ url: item.url, title: item.name }));
    return { text: `Here you go:\n${JSON.stringify({ candidates })}`, citations: cited };
  },
};

const fetchPage = async (url: string) => (PAGES[url] ? { finalUrl: url, text: PAGES[url], title: "Funding information" } : null);

describe("researchOpportunities", () => {
  it("only trusts pages it verified itself and sorts results by what the pages actually say", async () => {
    const result = await researchOpportunities([provider], profile, "youth mentoring", { fetchPage, now: () => new Date("2026-10-28") });
    expect(result.qualified.map((item) => item.funder)).toEqual(["Harlan County Community Foundation"]);
    expect(result.qualified[0].evidence.length).toBeGreaterThan(0);
    expect(result.needsVerification.map((item) => item.funder)).toEqual(["Vague Fund"]);
  });

  it("hides opportunities for other places and other groups, and counts them without naming them", async () => {
    const result = await researchOpportunities([provider], profile, "youth mentoring", { fetchPage });
    const everything = JSON.stringify([result.qualified, result.needsVerification]);
    expect(everything).not.toContain("Ohio Youth Fund");
    expect(everything).not.toContain("Women's Fund");
    expect(everything).not.toContain("Kentucky Science Fund");
    expect(result.excluded.reasons).toMatchObject({ geography: 1, population: 1, relevance: 1 });
  });

  it("rejects invented, uncited, and mismatched sources", async () => {
    const result = await researchOpportunities([provider], profile, "youth mentoring", { fetchPage });
    expect(result.rejected.reasons).toMatchObject({ "page could not be opened": 1, "page does not mention the funder": 1, "source was not cited by the search": 1 });
    expect(result.candidatesFound).toBe(8);
  });

  it("returns nothing when a provider answers without usable JSON", async () => {
    const mute: WebSearchProvider = { id: "m", label: "Mute", async search() { return { text: "I could not find anything.", citations: [] }; } };
    const result = await researchOpportunities([mute], profile, "anything", { fetchPage });
    expect(result.qualified).toHaveLength(0);
    expect(result.candidatesFound).toBe(0);
  });
});

describe("verification helpers", () => {
  it("normalises URLs and extracts only eligibility-style sentences", () => {
    expect(normalizeUrl("https://www.Example.org/a/b/#x")).toBe("example.org/a/b");
    expect(normalizeUrl("not a url")).toBeNull();
    const text = eligibilitySentences("Welcome to our site. Nonprofit organizations serving Harlan County may apply. Click here for tomatoes and soil recipes today.");
    expect(text).toContain("Harlan County");
    expect(text).not.toContain("tomatoes");
  });

  it("matches funders by distinctive name words", () => {
    expect(pageMentionsFunder({ text: "Welcome to the Harlan foundation", title: "" }, "Harlan County Community Foundation")).toBe(true);
    expect(pageMentionsFunder({ text: "tomatoes", title: "" }, "Harlan County Community Foundation")).toBe(false);
  });
});

describe("safe fetching", () => {
  it("blocks private, loopback, link-local, and non-https destinations", () => {
    for (const address of ["127.0.0.1", "10.0.0.5", "172.16.1.1", "192.168.1.1", "169.254.169.254", "::1", "fd00::1", "::ffff:127.0.0.1", "0.0.0.0"]) expect(isPrivateAddress(address)).toBe(true);
    for (const address of ["8.8.8.8", "93.184.216.34"]) expect(isPrivateAddress(address)).toBe(false);
    expect(parsePublicHttpsUrl("http://example.org")).toBeNull();
    expect(parsePublicHttpsUrl("https://localhost/x")).toBeNull();
    expect(parsePublicHttpsUrl("https://169.254.169.254/latest")).toBeNull();
    expect(parsePublicHttpsUrl("https://user:pass@example.org")).toBeNull();
    expect(parsePublicHttpsUrl("https://example.org:8443/")).toBeNull();
    expect(parsePublicHttpsUrl("https://intranet/")).toBeNull();
    expect(parsePublicHttpsUrl("https://example.org/page")?.hostname).toBe("example.org");
  });
});
