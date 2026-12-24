import { describe, expect, it } from "vitest";
import { fundingRangeBounds, keyTerms, scoreFit } from "./fit";
import { OrganizationContextSchema } from "./ai-assist";
import { parseDetailDate, parseUsDate, stripHtml, type GrantDetail } from "./grants-gov";

const profile = OrganizationContextSchema.parse({
  legalName: "Riverbend Youth", organizationType: "501(c)(3) nonprofit", taxStatus: "Verified", serviceScope: "county", states: ["Kentucky"], populationGroups: ["youth", "low_income"],
  mission: "Youth mentoring and community resilience", programs: "Mentoring programs for at-risk youth",
  populations: "Low-income youth", geography: "Kentucky", annualBudget: "400000", fundingRange: "$25,000 – $250,000",
});

const base: GrantDetail = {
  id: "1", number: "X-1", title: "Youth Mentoring Program", funder: "DOJ", deadline: "2026-12-30", openDate: null, status: "posted",
  assistanceListings: [], sourceUrl: "https://example.test", source: "Grants.gov", summary: "Supports mentoring for at-risk youth in low-income communities.",
  eligibilityText: "Nonprofit organizations may apply.", applicantTypes: ["Nonprofits having a 501(c)(3) status with the IRS, other than institutions of higher education"],
  fundingInstruments: [], categories: ["Youth development"], awardFloor: 50000, awardCeiling: 200000, numberOfAwards: 5, costSharing: false, contactEmail: null, guidelinesUrl: null,
};
const today = new Date("2026-10-28T12:00:00");

describe("scoreFit", () => {
  it("rates a well-matched grant as eligible with explained components", () => {
    const fit = scoreFit(profile, base, today);
    expect(fit.eligibility).toBe("eligible");
    expect(fit.score).toBeGreaterThanOrEqual(80);
    expect(fit.components.reduce((sum, item) => sum + item.weight, 0)).toBe(100);
    expect(fit.evidence.length).toBeGreaterThan(0);
  });

  it("never lets a high score hide a disqualifier", () => {
    const fit = scoreFit(profile, { ...base, eligibilityText: "", applicantTypes: ["State governments", "County governments"] }, today);
    expect(fit.eligibility).toBe("ineligible");
    expect(fit.disqualifiers.length).toBeGreaterThan(0);
  });

  it("lets specific eligibility text override a broad applicant-type list", () => {
    const fit = scoreFit(profile, { ...base, eligibilityText: "Organizations having statewide reach that provide mentoring services" }, today);
    expect(fit.eligibility).toBe("ineligible");
    expect(fit.qualification.status).toBe("excluded");
  });

  it("downgrades unverified tax status and flags missing profile facts instead of guessing", () => {
    const sparse = OrganizationContextSchema.parse({ mission: "Youth mentoring" });
    const fit = scoreFit(sparse, base, today);
    expect(fit.eligibility).toBe("needs_verification");
    expect(fit.missing.length).toBeGreaterThan(2);
  });

  it("does not let an off-topic listing score highly on eligibility and logistics alone", () => {
    const offTopic = { ...base, title: "Diabetes Research Centers", summary: "Supports laboratory research on insulin and glucose, including mentoring of early-career scientists.", categories: ["Health"] };
    const fit = scoreFit(profile, offTopic, today);
    expect(fit.eligibility).toBe("eligible");
    expect(fit.score).toBeLessThanOrEqual(50);
    expect(fit.evidence.join(" ")).toContain("capped");
  });

  it("treats an expired deadline as zero feasibility", () => {
    const fit = scoreFit(profile, { ...base, deadline: "2026-01-01" }, today);
    expect(fit.components.find((item) => item.key === "deadline")?.score).toBe(0);
  });

  it("flags a state restriction outside the profile geography", () => {
    const fit = scoreFit(profile, { ...base, eligibilityText: "Nonprofits located in Oregon may apply." }, today);
    expect(fit.components.find((item) => item.key === "geography")?.score).toBe(0);
    expect(fit.eligibility).toBe("ineligible");
  });
});

describe("helpers", () => {
  it("parses funding ranges and dates", () => {
    expect(fundingRangeBounds("Under $25,000")).toEqual({ min: 0, max: 25000 });
    expect(fundingRangeBounds("$100,000 – $250,000")).toEqual({ min: 100000, max: 250000 });
    expect(fundingRangeBounds("Over $500,000")?.min).toBe(500000);
    expect(fundingRangeBounds("Varies by project")).toBeNull();
    expect(parseUsDate("11/16/2026")).toBe("2026-11-16");
    expect(parseUsDate("not a date")).toBeNull();
    expect(parseDetailDate("2026-11-16-00-00-00", null)).toBe("2026-11-16");
    expect(parseDetailDate(null, "Nov 16, 2026 12:00:00 AM EST")).toBe("2026-11-16");
    expect(parseDetailDate(null, null)).toBeNull();
  });

  it("strips html and extracts key terms", () => {
    expect(stripHtml("<p>Hello&nbsp;<b>world</b> &amp; more</p>")).toBe("Hello world & more");
    expect(keyTerms("mentoring mentoring youth youth youth the and").slice(0, 2)).toEqual(["youth", "mentor"]);
  });
});
