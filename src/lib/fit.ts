import type { OrganizationContext } from "./ai-assist";
import { profileGaps, qualify, type Qualification } from "./criteria";
import type { GrantDetail } from "./grants-gov";

export type EligibilityStatus = "eligible" | "potentially_eligible" | "needs_verification" | "ineligible";

export type FitComponent = { key: string; label: string; weight: number; score: number; note: string };

export type FitResult = {
  score: number;
  eligibility: EligibilityStatus;
  eligibilityReasons: string[];
  disqualifiers: string[];
  missing: string[];
  evidence: string[];
  components: FitComponent[];
  daysToDeadline: number | null;
  qualification: Qualification;
  relevance: "strong" | "weak" | "unknown";
};

const STOPWORDS = new Set("that this with from have will their they them were been your about into more than also which such other over each these those through while between within across support supports program programs provide provides services service organization organizations community communities project projects funding grant grants award awards applicants applicant eligible fiscal year including include includes".split(" "));

export function keyTerms(text: string, limit = 24): string[] {
  const counts = new Map<string, number>();
  for (const word of text.toLowerCase().match(/[a-z][a-z-]{3,}/g) ?? []) {
    if (STOPWORDS.has(word)) continue;
    const stem = word.replace(/(ing|ed|es|s)$/, "");
    counts.set(stem, (counts.get(stem) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([term]) => term);
}

function overlap(profileText: string, opportunityText: string) {
  const profileTerms = keyTerms(profileText, 16);
  if (!profileTerms.length) return { ratio: null as number | null, matched: [] as string[] };
  const haystack = new Set(keyTerms(opportunityText, 400));
  const matched = profileTerms.filter((term) => haystack.has(term));
  return { ratio: matched.length / Math.min(profileTerms.length, 8), matched };
}

export function fundingRangeBounds(range: string): { min: number; max: number } | null {
  const numbers = [...range.replace(/,/g, "").matchAll(/\$?\s*(\d+(?:\.\d+)?)\s*(k|m)?/gi)].map(([, n, unit]) => Number(n) * (unit?.toLowerCase() === "k" ? 1_000 : unit?.toLowerCase() === "m" ? 1_000_000 : 1));
  if (/under|less than|up to/i.test(range) && numbers.length) return { min: 0, max: numbers[0] };
  if (/over|more than|above/i.test(range) && numbers.length) return { min: numbers[0], max: Number.POSITIVE_INFINITY };
  if (numbers.length >= 2) return { min: Math.min(numbers[0], numbers[1]), max: Math.max(numbers[0], numbers[1]) };
  return null;
}

export function daysUntil(isoDate: string | null, today: Date): number | null {
  if (!isoDate) return null;
  const target = Date.parse(`${isoDate}T23:59:59`);
  if (Number.isNaN(target)) return null;
  return Math.ceil((target - today.getTime()) / 86_400_000);
}

function assessEligibility(profile: OrganizationContext, detail: GrantDetail, today: Date) {
  const qualification = qualify(profile, { title: detail.title, funder: detail.funder, eligibilityText: detail.eligibilityText, summary: detail.summary, applicantTypes: detail.applicantTypes }, today);
  const status: EligibilityStatus = qualification.status === "excluded" ? "ineligible" : qualification.status === "qualified" ? "eligible" : "needs_verification";
  const reasons = qualification.checks.filter((check) => check.status === "met").map((check) => check.detail);
  const disqualifiers = qualification.checks.filter((check) => check.status === "unmet").map((check) => `${check.requirement}. ${check.detail}`);
  return { status, reasons, disqualifiers, qualification };
}

export function scoreFit(profile: OrganizationContext, detail: GrantDetail, today = new Date()): FitResult {
  const opportunityText = `${detail.title} ${detail.summary} ${detail.eligibilityText} ${detail.categories.join(" ")}`;
  const missing: string[] = [];
  const evidence: string[] = [];
  const components: FitComponent[] = [];
  const eligibility = assessEligibility(profile, detail, today);
  const eligibilityScore = { eligible: 100, potentially_eligible: 60, needs_verification: 35, ineligible: 0 }[eligibility.status];
  components.push({ key: "eligibility", label: "Applicant eligibility", weight: 25, score: eligibilityScore, note: eligibility.disqualifiers[0] ?? eligibility.reasons[0] ?? "No eligibility rules could be confirmed." });
  for (const gap of profileGaps([eligibility.qualification])) missing.push(`Add your ${gap} to confirm eligibility.`);

  const mission = overlap(`${profile.mission} ${profile.programs}`, opportunityText);
  if (mission.ratio === null) missing.push("Add a mission and programs to the profile to assess program alignment.");
  else if (mission.matched.length) evidence.push(`Program terms found in the listing: ${mission.matched.slice(0, 6).join(", ")}`);
  components.push({ key: "mission", label: "Mission and program alignment", weight: 25, score: mission.ratio === null ? 40 : Math.min(100, Math.round(mission.ratio * 100)), note: mission.ratio === null ? "Profile is missing mission or program details." : mission.matched.length ? `${mission.matched.length} shared themes` : "No shared themes found in the listing text." });

  const geoChecks = eligibility.qualification.checks.filter((check) => check.kind === "geography");
  let geoScore = 80;
  let geoNote = "No location restriction found in the listing text.";
  if (!profile.states.length && !profile.geography.trim()) { geoScore = 50; geoNote = "Add the states you serve to assess location fit."; missing.push("Add the states and counties you serve."); }
  if (geoChecks.length) {
    const worst = geoChecks.find((check) => check.status === "unmet") ?? geoChecks.find((check) => check.status === "unknown") ?? geoChecks[0];
    geoScore = worst.status === "unmet" ? 0 : worst.status === "unknown" ? 50 : 100;
    geoNote = `${worst.requirement}. ${worst.detail}`;
    if (worst.status === "met") evidence.push(`Location requirement met: ${worst.requirement}`);
  }
  components.push({ key: "geography", label: "Geographic fit", weight: 15, score: geoScore, note: geoNote });

  const bounds = fundingRangeBounds(profile.fundingRange);
  const ceiling = detail.awardCeiling && detail.awardCeiling > 0 ? detail.awardCeiling : null;
  const floor = detail.awardFloor ?? 0;
  let fundingScore = 50;
  let fundingNote = "Award range was not published or your preferred range is not set.";
  if (!bounds) missing.push("Choose a preferred funding range.");
  if (!ceiling) missing.push("The listing does not publish an award ceiling.");
  if (bounds && ceiling) {
    const fits = ceiling >= bounds.min && floor <= bounds.max;
    fundingScore = fits ? 100 : 20;
    fundingNote = fits ? "Published award range overlaps your preferred range." : "Published award range does not overlap your preferred range.";
    if (fits) evidence.push(`Award range up to $${ceiling.toLocaleString()} overlaps ${profile.fundingRange}.`);
  }
  components.push({ key: "funding", label: "Funding amount fit", weight: 10, score: fundingScore, note: fundingNote });

  const populationChecks = eligibility.qualification.checks.filter((check) => check.kind === "population");
  const population = overlap(profile.populations, opportunityText);
  if (populationChecks.length) {
    const worst = populationChecks.find((check) => check.status === "unmet") ?? populationChecks.find((check) => check.status === "unknown") ?? populationChecks[0];
    components.push({ key: "population", label: "Population alignment", weight: 10, score: worst.status === "unmet" ? 0 : worst.status === "unknown" ? 50 : 100, note: `${worst.requirement}. ${worst.detail}` });
    if (worst.status === "met") evidence.push(`Population focus matches: ${worst.requirement.replace("Focused on: ", "")}`);
  } else {
    components.push({ key: "population", label: "Population alignment", weight: 10, score: population.ratio === null ? 40 : Math.min(100, Math.round(population.ratio * 100)), note: population.ratio === null ? "Add the populations you serve." : population.matched.length ? `Shared: ${population.matched.slice(0, 4).join(", ")}` : "No shared population terms found." });
    if (population.ratio === null && !profile.populationGroups.length) missing.push("Describe or select the people and communities you serve.");
  }

  const days = daysUntil(detail.deadline, today);
  let deadlineScore = 50;
  let deadlineNote = "No deadline published.";
  if (days !== null) {
    deadlineScore = days < 0 ? 0 : days < 7 ? 25 : days < 21 ? 60 : 100;
    deadlineNote = days < 0 ? "Deadline has passed." : `${days} days remaining.`;
  }
  components.push({ key: "deadline", label: "Deadline feasibility", weight: 10, score: deadlineScore, note: deadlineNote });

  const required = [profile.legalName, profile.organizationType, profile.taxStatus || profile.entityKind, profile.mission, profile.programs, profile.populations, profile.geography, profile.annualBudget || profile.annualRevenue, profile.fundingRange];
  const readiness = Math.round((required.filter((value) => value.trim()).length / required.length) * 100);
  components.push({ key: "readiness", label: "Profile readiness", weight: 5, score: readiness, note: `${readiness}% of core profile fields complete.` });

  const total = Math.round(components.reduce((sum, item) => sum + (item.score * item.weight) / 100, 0));
  // Eligibility, deadline and readiness alone must not make an off-topic listing look like a strong match.
  const weakProgramFit = mission.ratio !== null && mission.matched.length < 2;
  const scoreCap = mission.ratio !== null && mission.matched.length === 0 ? 35 : weakProgramFit ? 50 : 100;
  if (scoreCap < 100 && total > scoreCap) evidence.push("Score capped because the listing shows little overlap with your programs.");
  const relevance: FitResult["relevance"] = mission.ratio === null ? "unknown" : mission.matched.length >= 2 ? "strong" : "weak";
  return { score: Math.min(total, scoreCap), eligibility: eligibility.status, eligibilityReasons: eligibility.reasons, disqualifiers: eligibility.disqualifiers, missing, evidence, components, daysToDeadline: days, qualification: eligibility.qualification, relevance };
}
