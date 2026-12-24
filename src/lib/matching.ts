export interface ScoringInput {
  eligibility: "eligible" | "ineligible" | "needs_verification";
  missionFit: number;
  geographyFit: number;
  fundingFit: number;
  populationFit: number;
  deadlineFit: number;
  readiness: number;
}

export interface ScoringOutput {
  score: number;
  eligibility: string;
}

export function scoreOpportunity(input: ScoringInput): ScoringOutput {
  const baseScore =
    (input.missionFit +
      input.geographyFit +
      input.fundingFit +
      input.populationFit +
      input.deadlineFit +
      input.readiness) /
    6;

  return {
    score: Math.round(baseScore),
    eligibility: input.eligibility,
  };
}