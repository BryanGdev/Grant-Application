import { z } from "zod";

export const ProposalChecklistSchema = z.object({
  checklist: z.array(z.object({
    item: z.string().min(1).max(200),
    status: z.enum(["have", "need", "confirm"]),
    note: z.string().max(300),
  })).max(20),
  questions: z.array(z.string().max(240)).max(12),
  sections: z.array(z.object({
    heading: z.string().min(1).max(120),
    text: z.string().max(30000),
  }).strict()).min(1).max(10).refine((sections) => formatProposalSections(sections).length <= 30000, "Proposal sections exceed 30,000 characters.").optional(),
}).strict();

export function formatProposalSections(sections: { heading: string; text: string }[]) {
  return sections.map((section) => `${section.heading}\n\n${section.text}`).join("\n\n");
}

export const ProposalWorkspaceDraftSchema = z.object({
  text: z.string().max(30000),
  title: z.string().min(1).max(300),
  funder: z.string().max(300),
  section: z.string().min(1).max(160),
  opportunityId: z.string().min(1).max(500).optional(),
  package: ProposalChecklistSchema.optional(),
}).strict();

export type ProposalWorkspaceDraft = z.infer<typeof ProposalWorkspaceDraftSchema>;

export const emptyProposalWorkspace: ProposalWorkspaceDraft = {
  text: "", title: "Untitled proposal", funder: "", section: "Project narrative",
};
