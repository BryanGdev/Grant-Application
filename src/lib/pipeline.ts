export const STAGES = ["prospect", "evaluating", "drafting", "in_review", "submitted", "awarded", "declined"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
  prospect: "Prospect", evaluating: "Evaluating", drafting: "Drafting", in_review: "Internal review",
  submitted: "Submitted", awarded: "Awarded", declined: "Declined",
};

export type PipelineItem = {
  id: string;
  title: string;
  funder: string;
  source: string;
  sourceUrl: string | null;
  deadline: string | null;
  stage: Stage;
  requestedAmount: number | null;
  awardedAmount: number | null;
  evidence: string;
  fitScore: number | null;
  addedAt: string;
};

// Moving forward is explicit; "submitted", "awarded" and "declined" must be backed by recorded evidence.
const ALLOWED: Record<Stage, Stage[]> = {
  prospect: ["evaluating", "declined"],
  evaluating: ["prospect", "drafting", "declined"],
  drafting: ["evaluating", "in_review", "declined"],
  in_review: ["drafting", "submitted", "declined"],
  submitted: ["awarded", "declined"],
  awarded: [],
  declined: ["prospect"],
};
const NEEDS_EVIDENCE: Stage[] = ["submitted", "awarded", "declined"];

export function nextStages(stage: Stage): Stage[] {
  return ALLOWED[stage];
}

export function moveStage(item: PipelineItem, to: Stage, evidence = "", awardedAmount: number | null = null): PipelineItem {
  if (!ALLOWED[item.stage].includes(to)) throw new Error(`Cannot move from ${STAGE_LABELS[item.stage]} to ${STAGE_LABELS[to]}.`);
  const supplied = evidence.trim();
  const needsEvidence = NEEDS_EVIDENCE.includes(to) && !(to === "declined" && ["prospect", "evaluating", "drafting"].includes(item.stage));
  if (needsEvidence && !supplied) throw new Error(`Record evidence (such as a confirmation or notice) to mark this ${STAGE_LABELS[to].toLowerCase()}.`);
  if (to === "awarded" && (awardedAmount === null || awardedAmount <= 0)) throw new Error("Enter the awarded amount from the award notice.");
  return { ...item, stage: to, evidence: supplied || item.evidence, awardedAmount: to === "awarded" ? awardedAmount : item.awardedAmount };
}

export function pipelineStats(items: PipelineItem[]) {
  const count = (stage: Stage) => items.filter((item) => item.stage === stage).length;
  const awarded = items.filter((item) => item.stage === "awarded");
  const submittedEver = items.filter((item) => ["submitted", "awarded"].includes(item.stage) || (item.stage === "declined" && item.evidence.trim() && item.requestedAmount !== null)).length;
  const decided = count("awarded") + items.filter((item) => item.stage === "declined" && item.evidence.trim()).length;
  const sum = (values: (number | null)[]) => values.reduce<number>((total, value) => total + (value ?? 0), 0);
  return {
    byStage: Object.fromEntries(STAGES.map((stage) => [stage, count(stage)])) as Record<Stage, number>,
    totalActive: items.filter((item) => !["awarded", "declined"].includes(item.stage)).length,
    requestedFunding: sum(items.filter((item) => ["submitted", "awarded"].includes(item.stage)).map((item) => item.requestedAmount)),
    awardedFunding: sum(awarded.map((item) => item.awardedAmount)),
    winRate: { won: count("awarded"), decided, percent: decided ? Math.round((count("awarded") / decided) * 100) : null },
    submittedEver,
  };
}

export function upcomingDeadlines(items: PipelineItem[], today: Date, days = 60) {
  return items
    .filter((item) => item.deadline && !["awarded", "declined", "submitted"].includes(item.stage))
    .map((item) => ({ item, days: Math.ceil((Date.parse(`${item.deadline}T23:59:59`) - today.getTime()) / 86_400_000) }))
    .filter(({ days: remaining }) => remaining >= 0 && remaining <= days)
    .sort((a, b) => a.days - b.days);
}
