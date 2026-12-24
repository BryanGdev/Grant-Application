import { describe, expect, it } from "vitest";
import { OrganizationContextSchema, isBusinessProfile, organizationContextLines } from "./ai-assist";
import { researchBusinessFunding } from "./business-funding";
import { analyzeWebsite, WebsiteSuggestionsSchema } from "./business-profile";
import { qualify } from "./criteria";
import type { LlmProvider, WebSearchProvider } from "./llm";
import type { PageFetcher } from "./safe-fetch";

const business = OrganizationContextSchema.parse({
  legalName: "Bluegrass Pay LLC", operatingName: "Bluegrass Pay", entityKind: "business",
  organizationType: "Startup / early-stage company", industry: "Fintech payments software", businessStage: "Seed",
  mission: "Payment software for rural small businesses", programs: "Mobile invoicing and payments app", populations: "Rural small businesses",
  geography: "Kentucky", states: ["Kentucky"], localAreas: "Lexington", serviceScope: "state", annualRevenue: "250000",
  founded: "2022", fundingRange: "$100,000 – $250,000", fundingNeeds: ["Product development"],
});
const nonprofit = OrganizationContextSchema.parse({ organizationType: "501(c)(3) nonprofit", taxStatus: "Verified", states: ["Kentucky"], populationGroups: ["youth"] });

describe("business profiles and eligibility", () => {
  it("classifies business profiles from the kind field or the organization type", () => {
    expect(isBusinessProfile(business)).toBe(true);
    expect(isBusinessProfile(nonprofit)).toBe(false);
    expect(isBusinessProfile({ entityKind: "", organizationType: "Small business" })).toBe(true);
  });

  it("sends business context to AI without contact details", () => {
    const lines = organizationContextLines(business).join("\n");
    expect(lines).toContain("Industry or sector (user-provided): Fintech payments software");
    expect(lines).toContain("Business stage (user-provided): Seed");
    expect(OrganizationContextSchema.safeParse({ industry: "Fintech", contactEmail: "a@b.com" }).success).toBe(false);
  });

  it("lets a business qualify for for-profit grants and excludes it from nonprofit-only grants", () => {
    const forProfit = qualify(business, { title: "Small Business Innovation Grant", funder: "State", eligibilityText: "Small businesses and for-profit companies may apply.", summary: "" });
    expect(forProfit.status).toBe("qualified");
    const nonprofitOnly = qualify(business, { title: "Youth Grant", funder: "Foundation", eligibilityText: "Nonprofit organizations with 501(c)(3) status may apply.", summary: "" });
    expect(nonprofitOnly.status).toBe("excluded");
    expect(nonprofitOnly.checks.find((check) => check.kind === "applicant")?.requirement).toContain("Nonprofit organizations");
  });

  it("keeps nonprofit eligibility rules working for nonprofits", () => {
    expect(qualify(nonprofit, { title: "Youth Grant", funder: "Foundation", eligibilityText: "Nonprofit organizations with 501(c)(3) status may apply.", summary: "" }).status).toBe("qualified");
    expect(qualify(nonprofit, { title: "Small Business Grant", funder: "State", eligibilityText: "Small businesses and for-profit companies only", summary: "" }).status).toBe("excluded");
  });

  it("treats a mixed nonprofit and business listing as open to both kinds", () => {
    const source = { title: "Community Grant", funder: "Foundation", eligibilityText: "Nonprofits and small businesses in Kentucky may apply.", summary: "" };
    expect(qualify(business, source).status).toBe("qualified");
    expect(qualify(nonprofit, source).status).toBe("qualified");
  });

  it("uses annual revenue for business budget limits", () => {
    const result = qualify(business, { title: "Revenue-limited Grant", funder: "Foundation", eligibilityText: "Applicants must have an annual revenue under $100,000.", summary: "" });
    expect(result.status).toBe("excluded");
  });
});

describe("analyzeWebsite", () => {
  const provider: LlmProvider = {
    id: "fake", label: "Fake",
    async complete() {
      return { text: JSON.stringify({ legalName: "Bluegrass Pay LLC", operatingName: "Bluegrass Pay", industry: "Fintech", businessStage: "Seed", mission: "Payments for rural shops", founded: 2022, employees: "12", annualRevenue: "", uncertainties: ["Confirm revenue"] }), usage: { inputTokens: 10, outputTokens: 10 } };
    },
  };
  const fetchPage: PageFetcher = async (url) => url === "https://bluegrasspay.example" ? { finalUrl: url, text: "Bluegrass Pay builds payment software for rural small businesses in Kentucky.", title: "Bluegrass Pay" } : null;

  it("extracts profile suggestions from an opened page", async () => {
    const result = await analyzeWebsite("https://bluegrasspay.example", provider, { fetchPage });
    expect(result.suggestions.operatingName).toBe("Bluegrass Pay");
    expect(result.suggestions.founded).toBe("2022");
    expect(result.suggestions.uncertainties).toEqual(["Confirm revenue"]);
    expect(result.sourceUrl).toBe("https://bluegrasspay.example");
  });

  it("refuses private or non-https URLs and unopened pages", async () => {
    await expect(analyzeWebsite("http://bluegrasspay.example", provider, { fetchPage })).rejects.toThrow("public HTTPS");
    await expect(analyzeWebsite("https://127.0.0.1", provider, { fetchPage })).rejects.toThrow("public HTTPS");
    await expect(analyzeWebsite("https://missing.example", provider, { fetchPage })).rejects.toThrow("could not be opened");
  });

  it("bounds untrusted model output", () => {
    const parsed = WebsiteSuggestionsSchema.parse({ mission: { bad: true }, employees: 50, uncertainties: ["ok", 4] });
    expect(parsed.mission).toBe("");
    expect(parsed.employees).toBe("50");
    expect(parsed.uncertainties).toEqual(["ok"]);
  });
});

const PAGES: Record<string, string> = {
  "https://kybizgrants.example/apply": "Kentucky Cabinet small business innovation grants. Small businesses and for-profit companies in Kentucky may apply for fintech product development grants.",
  "https://nonprofit-only.example/apply": "Youth Foundation grant. Nonprofit organizations with 501(c)(3) status serving youth may apply for mentoring grants.",
  "https://bluegrassangels.example": "Bluegrass Angels invest in Kentucky fintech and payments startups at pre-seed and seed stage. We write checks from $25k to $100k.",
  "https://notmentioning.example": "A gardening page about soil and seeds.",
  "https://peers.example/article": "InvoiceWorks, a Kentucky fintech startup building payment software for small businesses, raised a $2M seed round led by Bluegrass Angels after graduating from an accelerator.",
};

const cited = [
  "https://kybizgrants.example/apply", "https://nonprofit-only.example/apply", "https://bluegrassangels.example", "https://notmentioning.example", "https://peers.example/article",
];
const provider: WebSearchProvider = {
  id: "fake", label: "Fake",
  async search(instructions) {
    if (instructions.includes("Find grants")) {
      return {
        text: JSON.stringify({ grants: [
          { name: "Kentucky Small Business Innovation Grant", funder: "Kentucky Cabinet", url: "https://kybizgrants.example/apply", type: "business_grant", summary: "Fintech grants", deadline: "2027-03-01", amount: "$50,000" },
          { name: "Youth Foundation Grant", funder: "Youth Foundation", url: "https://nonprofit-only.example/apply", type: "grant", summary: "Mentoring", deadline: null, amount: null },
          { name: "Uncited Grant", funder: "Ghost", url: "https://ghost.example/apply", type: "grant", summary: "", deadline: null, amount: null },
        ] }),
        citations: cited.map((url) => ({ url, title: "" })),
      };
    }
    if (instructions.includes("Find investors")) {
      return {
        text: JSON.stringify({ investors: [
          { name: "Bluegrass Angels", firm: "Bluegrass Angels", url: "https://bluegrassangels.example", type: "angel_group", focus: "Fintech payments", stage: "Seed", checkSize: "$25k-$100k", location: "Kentucky", portfolioFit: "Matches fintech", summary: "Angel group" },
          { name: "Tomato Fund", firm: "Tomato Fund", url: "https://notmentioning.example", type: "other", focus: "", stage: "", checkSize: "", location: "", portfolioFit: "", summary: "" },
        ] }),
        citations: cited.map((url) => ({ url, title: "" })),
      };
    }
    return {
      text: JSON.stringify({ companies: [
        { name: "InvoiceWorks", url: "https://peers.example/article", industry: "Fintech", stage: "Seed", amountRaised: "$2M", roundType: "Seed", announced: "2026-05", investors: ["Bluegrass Angels"], summary: "Similar payments startup" },
      ] }),
      citations: cited.map((url) => ({ url, title: "" })),
    };
  },
};
const fetchPage: PageFetcher = async (url) => PAGES[url] ? { finalUrl: url, text: PAGES[url], title: url } : null;

describe("researchBusinessFunding", () => {
  it("verifies grants from page text, hides nonprofit-only grants, and reports counts", async () => {
    const result = await researchBusinessFunding([provider], business, "seed funding", { fetchPage, now: () => new Date("2026-12-24") });
    expect(result.grants.qualified.map((item) => item.name)).toEqual(["Kentucky Small Business Innovation Grant"]);
    expect(JSON.stringify([result.grants.qualified, result.grants.needsVerification])).not.toContain("Youth Foundation");
    expect(result.grants.excluded.count).toBeGreaterThanOrEqual(1);
    expect(result.grants.rejected.reasons).toMatchObject({ "source was not cited by the search": 1 });
  });

  it("returns verified investors and similar funded companies with page excerpts", async () => {
    const result = await researchBusinessFunding([provider], business, "seed funding", { fetchPage });
    expect(result.investors.matched.map((item) => item.name)).toEqual(["Bluegrass Angels"]);
    expect(result.investors.matched[0].pageQuote).toContain("Bluegrass Angels");
    expect(result.investors.rejected.reasons).toMatchObject({ "page does not mention the investor": 1 });
    expect(result.similarCompanies.matched.map((item) => item.name)).toEqual(["InvoiceWorks"]);
    expect(result.similarCompanies.matched[0].investors).toEqual(["Bluegrass Angels"]);
  });

  it("runs only the requested sections and never invents results when providers fail", async () => {
    const result = await researchBusinessFunding([provider], business, "", { fetchPage, sections: ["grants"] });
    expect(result.sections).toEqual(["grants"]);
    expect(result.investors.candidatesFound).toBe(0);
    expect(result.similarCompanies.matched).toEqual([]);
    const mute: WebSearchProvider = { id: "m", label: "Mute", async search() { return { text: "No results.", citations: [] }; } };
    const empty = await researchBusinessFunding([mute], business, "", { fetchPage });
    expect(empty.grants.qualified).toEqual([]);
    expect(empty.investors.matched).toEqual([]);
  });
});
