import { describe, expect, it } from "vitest";
import { scoreOpportunity } from "./matching";

describe("scoreOpportunity", () => {
  it("keeps eligibility separate from a strong match score", () => {
    const result = scoreOpportunity({ eligibility: "ineligible", missionFit: 100, geographyFit: 100, fundingFit: 100, populationFit: 100, deadlineFit: 100, readiness: 100 });
    expect(result.score).toBe(75);
    expect(result.eligibility).toBe("ineligible");
  });

  it("scores confirmed and uncertain eligibility differently", () => {
    const result = scoreOpportunity({ eligibility: "eligible", missionFit: 80, geographyFit: 80, fundingFit: 80, populationFit: 80, deadlineFit: 80, readiness: 80 });
    expect(result.score).toBe(85);
    expect(scoreOpportunity({ eligibility: "needs_verification", missionFit: 80, geographyFit: 80, fundingFit: 80, populationFit: 80, deadlineFit: 80, readiness: 80 }).score).toBe(60);
  });
});