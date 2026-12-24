export const STAGES = ["prospect", "evaluating", "drafting", "in_review", "submitted", "awarded", "declined"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
  prospect: "Prospect", evaluating: "Evaluating", drafting: "Drafting", in_review: "Internal review",
  submitted: "Submitted", awarded: "Awarded", declined: "Declined",
};

const date = z.iso.date();
export const SubmissionDetailsSchema = z.object({
  method: z.enum(["unknown", "portal", "email", "other"]),
  destination: z.string().trim().max(2048),
  notes: z.string().max(3000),
  documents: z.array(z.object({ name: z.string().trim().min(1).max(200), ready: z.boolean(), sent: z.boolean().optional() }).strict()).max(40),
}).strict().superRefine((details, ctx) => {
  if (!details.destination) return;
  if (details.method === "portal" && !z.url({ protocol: /^https?$/ }).safeParse(details.destination).success) ctx.addIssue({ code: "custom", path: ["destination"], message: "Enter a valid http or https portal URL." });
  if (details.method === "email" && !z.email().safeParse(details.destination).success) ctx.addIssue({ code: "custom", path: ["destination"], message: "Enter a valid email address." });
});
export type SubmissionDetails = z.infer<typeof SubmissionDetailsSchema>;
export const emptySubmissionDetails: SubmissionDetails = { method: "unknown", destination: "", notes: "", documents: [] };
const SubmissionRecordSchema = z.object({ evidence: z.string().trim().min(1).max(300), submittedOn: date.nullable() }).strict();
export const PipelineItemSchema = z.object({
  id: z.string().min(1).max(500), title: z.string().min(1).max(1000), funder: z.string().max(500),
  source: z.string().min(1).max(100), sourceUrl: z.url({ protocol: /^https?$/ }).max(2048).nullable(),
  deadline: date.nullable(), stage: z.enum(STAGES),
  requestedAmount: z.number().finite().nonnegative().nullable(), awardedAmount: z.number().finite().positive().nullable(),
  evidence: z.string().max(300), fitScore: z.number().min(0).max(100).nullable(), addedAt: date,
  grantDetail: GrantDetailSchema.optional(),
  submission: SubmissionDetailsSchema.optional(),
  submissionRecord: SubmissionRecordSchema.optional(),
}).strict().superRefine((item, ctx) => {
  if ((item.stage === "submitted" || item.stage === "awarded") && !item.evidence.trim()) ctx.addIssue({ code: "custom", message: "Submission or award evidence is required." });
  if (item.stage === "awarded" && item.awardedAmount === null) ctx.addIssue({ code: "custom", message: "Award amount is required." });
  if (item.stage !== "awarded" && item.awardedAmount !== null) ctx.addIssue({ code: "custom", message: "Only awarded items may have an awarded amount." });
  if (item.grantDetail && (item.source !== "Grants.gov" || item.grantDetail.id !== item.id)) ctx.addIssue({ code: "custom", message: "Grant details do not match the opportunity." });
});
export const PipelineSchema = z.array(PipelineItemSchema).max(1000).refine((items) => new Set(items.map((item) => item.id)).size === items.length, "Duplicate opportunity IDs.");
export type PipelineItem = z.infer<typeof PipelineItemSchema>;

// Moving forward is explicit; "submitted", "awarded" and "declined" must be backed by recorded evidence.
const ALLOWED: Record<Stage, Stage[]> = {
  prospect: ["evaluating", "submitted", "declined"],
  evaluating: ["prospect", "drafting", "submitted", "declined"],
  drafting: ["evaluating", "in_review", "submitted", "declined"],
  in_review: ["drafting", "submitted", "declined"],
  submitted: ["awarded", "declined"],
  awarded: [],
  declined: ["prospect"],
};
const NEEDS_EVIDENCE: Stage[] = ["submitted", "awarded", "declined"];

export function nextStages(stage: Stage): Stage[] {
  return ALLOWED[stage];
}

export function moveStage(item: PipelineItem, to: Stage, evidence = "", awardedAmount: number | null = null, submittedOn: string | null = null): PipelineItem {
  if (!ALLOWED[item.stage].includes(to)) throw new Error(`Cannot move from ${STAGE_LABELS[item.stage]} to ${STAGE_LABELS[to]}.`);
  const supplied = evidence.trim();
  const needsEvidence = NEEDS_EVIDENCE.includes(to) && !(to === "declined" && ["prospect", "evaluating", "drafting"].includes(item.stage));
  if (needsEvidence && !supplied) throw new Error(`Record evidence (such as a confirmation or notice) to mark this ${STAGE_LABELS[to].toLowerCase()}.`);
  if (to === "awarded" && (awardedAmount === null || awardedAmount <= 0)) throw new Error("Enter the awarded amount from the award notice.");
  if (to === "submitted" && submittedOn !== null && !date.safeParse(submittedOn).success) throw new Error("Enter a valid submission date.");
  return { ...item, stage: to, evidence: supplied || item.evidence, awardedAmount: to === "awarded" ? awardedAmount : item.awardedAmount, ...(to === "submitted" ? { submissionRecord: { evidence: supplied, submittedOn } } : {}) };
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
import { z } from "zod";
import { GrantDetailSchema } from "./saved-search";

