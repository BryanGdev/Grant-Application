import { z } from "zod";

const items = z.array(z.string().trim().min(1).max(400)).max(8);

export const OpportunityAnalysisSchema = z.object({
  summary: z.string().trim().min(1).max(1500),
  alignment: items,
  eligibilityConsiderations: items,
  risks: items,
  missingInformation: items,
  nextSteps: items,
}).strict();

export type OpportunityAnalysis = z.infer<typeof OpportunityAnalysisSchema>;
