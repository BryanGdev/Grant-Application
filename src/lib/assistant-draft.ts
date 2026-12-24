import { z } from "zod";
import { formatProposalSections, ProposalChecklistSchema, type ProposalWorkspaceDraft } from "./proposal-workspace";

export const AssistantDraftSchema = z.object({
  text: z.string().min(1).max(30000),
  section: z.string().min(1).max(160),
  funder: z.string().max(300),
  opportunity: z.string().max(300),
  package: ProposalChecklistSchema.optional(),
});
export type AssistantDraft = z.infer<typeof AssistantDraftSchema>;

export function isSectionTransferRequest(content: string): boolean {
  return /\b(place|put|move|send|add|copy|transfer|paste|insert|post|apply)\b/i.test(content)
    && !/\b(?:change|update|edit|revise|rewrite|modify|improve|expand|shorten)\b/i.test(content)
    && !/\b(?:do not|don't|never)\s+(?:place|put|move|send|add|copy|transfer|paste|insert|post|apply)\b/i.test(content);
}

export function requestedWorkspaceSections(content: string, draft: AssistantDraft): number[] {
  const revise = /\b(change|update|edit|revise|rewrite|modify|improve|expand|shorten)\b/i.test(content)
    && !/\b(?:do not|don't|never)\s+(?:change|update|edit|revise|rewrite|modify|improve|expand|shorten)\b/i.test(content);
  if (!revise && !isSectionTransferRequest(content)) return [];
  return (draft.package?.sections ?? []).flatMap((section, index) => {
    const heading = section.heading.trim().split(/\s+/).map((part) =>
      /^organi[sz]ation(?:al)?$/i.test(part) ? "organi[sz]ation(?:al|'s|\\u2019s)?" : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    ).join("\\s+");
    return new RegExp(`(^|[^\\p{L}\\p{N}])${heading}(?=$|[^\\p{L}\\p{N}])`, "iu").test(content) ? [index] : [];
  });
}

export const WorkspaceRevisionSchema = z.object({
  title: z.string().min(1).max(300),
  funder: z.string().max(300),
  baseText: z.string().min(1).max(30000),
  sectionIndex: z.number().int().min(0).max(9),
  heading: z.string().min(1).max(120),
  revisedText: z.string().min(1).max(30000),
}).strict();
export type WorkspaceRevision = z.infer<typeof WorkspaceRevisionSchema>;

export function applyWorkspaceRevision(draft: ProposalWorkspaceDraft, revision: WorkspaceRevision): { draft: ProposalWorkspaceDraft } | { error: string } {
  const pkg = draft.package;
  const sections = pkg?.sections;
  if (draft.title !== revision.title || draft.funder !== revision.funder || draft.text !== revision.baseText ||
      !pkg || !sections || formatProposalSections(sections) !== draft.text || sections[revision.sectionIndex]?.heading !== revision.heading) {
    return { error: "The workspace changed since this suggestion was prepared. Ask the assistant to revise the current proposal again." };
  }
  const updated = sections.map((section, index) => index === revision.sectionIndex ? { ...section, text: revision.revisedText } : section);
  const text = formatProposalSections(updated);
  if (text.length > 30000) return { error: "The revised proposal exceeds 30,000 characters. Shorten it before applying this suggestion." };
  return { draft: { ...draft, text, package: { ...pkg, sections: updated } } };
}

export type DraftTransfer = AssistantDraft & { userId: string; target: "studio" | "proposal" };
export const ASSISTANT_DRAFT_EVENT = "goodgrant:assistant-draft";
export const ASSISTANT_DRAFT_KEY = "goodgrant.assistantDraft";
export const ASSISTANT_WORKSPACE_REQUEST_EVENT = "goodgrant:assistant-workspace-request";
export const ASSISTANT_WORKSPACE_REVISION_EVENT = "goodgrant:assistant-workspace-revision";
export type WorkspaceRequest = { content: string; receive: (draft: AssistantDraft) => void };
export type WorkspaceRevisionRequest = { revision: WorkspaceRevision; receive: (result: { ok: true } | { error: string }) => void };
