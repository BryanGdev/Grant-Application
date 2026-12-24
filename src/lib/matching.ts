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
  let baseScore =
    (input.missionFit +
      input.geographyFit +
      input.fundingFit +
      input.populationFit +
      input.deadlineFit +
      input.readiness) /
    6;

  let eligibilityMultiplier = 1;

  if (input.eligibility === "ineligible") {
    eligibilityMultiplier = 0.75;
  } else if (input.eligibility === "needs_verification") {
    eligibilityMultiplier = 0.75;
  }

  const finalScore = Math.round(baseScore * eligibilityMultiplier);

  return {
    score: finalScore,
    eligibility: input.eligibility,
  };
}