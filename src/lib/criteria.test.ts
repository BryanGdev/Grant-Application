import { describe, expect, it } from "vitest";
import { OrganizationContextSchema } from "./ai-assist";
import { groupsIn, profileGaps, qualify, type CriteriaSource } from "./criteria";

const org = (over: Record<string, unknown> = {}) => OrganizationContextSchema.parse({
  organizationType: "501(c)(3) nonprofit", taxStatus: "Verified", serviceScope: "county", states: ["Kentucky"], localAreas: "Harlan County",
  populationGroups: ["youth", "low_income"], annualBudget: "400000", founded: "2012", mission: "Youth mentoring", ...over,
});
const source = (over: Partial<CriteriaSource> = {}): CriteriaSource => ({ title: "Youth Grant", funder: "Foundation", eligibilityText: "Nonprofit organizations with 501(c)(3) status may apply.", summary: "", ...over });
const kinds = (text: ReturnType<typeof qualify>) => text.checks.map((check) => `${check.kind}:${check.status}`);

describe("applicant eligibility", () => {
  it("excludes a county nonprofit from the real OJJDP rule that required statewide or national reach", () => {
    const result = qualify(org(), source({ eligibilityText: "Units of local government; National organizations; Organizations having statewide reach that provide mentoring services", applicantTypes: ["Nonprofits having a 501(c)(3) status with the IRS, other than institutions of higher education"] }));
    expect(result.status).toBe("excluded");
    expect(result.checks[0].status).toBe("unmet");
  });

  it("qualifies the same organization once it truly operates statewide", () => {
    const result = qualify(org({ serviceScope: "state" }), source({ eligibilityText: "Organizations having statewide reach that provide mentoring services" }));
    expect(result.status).toBe("qualified");
  });

  it("excludes government-only and for-profit-only listings", () => {
    expect(qualify(org(), source({ eligibilityText: "State governments; County governments; City or township governments" })).status).toBe("excluded");
    expect(qualify(org(), source({ eligibilityText: "Small businesses and for-profit companies only" })).status).toBe("excluded");
  });

  it("uses the applicant list only when the specific text is silent, and never marks missing info as qualified", () => {
    expect(qualify(org(), source({ eligibilityText: "", applicantTypes: ["Nonprofits having a 501(c)(3) status with the IRS, other than institutions of higher education"] })).status).toBe("qualified");
    expect(qualify(org(), source({ eligibilityText: "", applicantTypes: [] })).status).toBe("needs_verification");
  });

  it("requires verified 501(c)(3) status rather than assuming it", () => {
    expect(qualify(org({ taxStatus: "" }), source()).status).toBe("needs_verification");
    expect(qualify(org({ taxStatus: "Not tax-exempt" }), source()).status).toBe("excluded");
  });
});

describe("geography", () => {
  it("excludes listings limited to states or counties the organization does not serve", () => {
    expect(qualify(org(), source({ title: "Oregon Community Fund", eligibilityText: "Nonprofits located in Oregon may apply." })).status).toBe("excluded");
    expect(qualify(org(), source({ eligibilityText: "Organizations serving Pike County residents." })).status).toBe("excluded");
  });

  it("qualifies a matching state or county and asks for the area when it is unknown", () => {
    expect(kinds(qualify(org(), source({ title: "Kentucky Youth Fund", eligibilityText: "Nonprofits serving Kentucky." })))).toContain("geography:met");
    expect(kinds(qualify(org(), source({ eligibilityText: "Nonprofits serving Harlan County." })))).toContain("geography:met");
    expect(qualify(org({ states: [], localAreas: "" }), source({ eligibilityText: "Nonprofits located in Ohio." })).status).toBe("needs_verification");
  });
});

describe("demographics", () => {
  it("excludes listings aimed at a group the organization does not serve", () => {
    const result = qualify(org(), source({ title: "Veterans Support Grant", eligibilityText: "Programs serving veterans and military families." }));
    expect(result.status).toBe("excluded");
    expect(result.checks.find((check) => check.kind === "population")?.status).toBe("unmet");
  });

  it("accepts a group the organization serves and needs profile data to decide otherwise", () => {
    expect(qualify(org(), source({ eligibilityText: "Nonprofits serving youth in low-income communities." })).status).toBe("qualified");
    expect(qualify(org({ populationGroups: [] }), source({ eligibilityText: "Nonprofits serving women and girls." })).status).toBe("needs_verification");
  });

  it("applies one rule per dimension, so serving youth does not satisfy a race-specific grant", () => {
    const result = qualify(org(), source({ eligibilityText: "Programs serving Black youth." }));
    expect(kinds(result)).toEqual(expect.arrayContaining(["population:met", "population:unmet"]));
    expect(result.status).toBe("excluded");
  });

  it("detects groups in text", () => {
    expect(groupsIn("Latino immigrant families and seniors")).toEqual(expect.arrayContaining(["hispanic", "immigrants", "seniors"]));
  });
});

describe("budget and organizational age", () => {
  it("enforces stated budget and age requirements", () => {
    expect(qualify(org({ annualBudget: "90000" }), source({ eligibilityText: "Applicants must have an annual operating budget of at least $250,000." })).status).toBe("excluded");
    expect(qualify(org({ annualBudget: "900000" }), source({ eligibilityText: "Organizations with an annual budget under $500,000." })).status).toBe("excluded");
    expect(qualify(org({ founded: "2024" }), source({ eligibilityText: "Nonprofit applicants must have been in operation at least three years." })).status).toBe("excluded");
    expect(qualify(org(), source({ eligibilityText: "Nonprofit applicants must have been in operation at least three years." })).status).toBe("qualified");
    expect(qualify(org({ founded: "" }), source({ eligibilityText: "Nonprofit applicants must have been in operation at least three years." })).status).toBe("needs_verification");
  });
});

describe("profile gaps", () => {
  it("reports exactly which profile details would settle unknown checks", () => {
    const result = qualify(org({ states: [], localAreas: "", populationGroups: [] }), source({ eligibilityText: "Nonprofits in Ohio serving women and girls." }));
    expect(profileGaps([result])).toEqual(expect.arrayContaining(["states and counties you serve", "groups you serve"]));
  });
});
