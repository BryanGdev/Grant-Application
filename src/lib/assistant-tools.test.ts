import { describe, expect, it, vi } from "vitest";
import { OrganizationContextSchema } from "./ai-assist";
import { findConversationDraft, isProposalTransferRequest, prepareConversationSectionTransfer, runAssistantAction, type AssistantPlan } from "./assistant-tools";
import { applyWorkspaceRevision, requestedWorkspaceSections } from "./assistant-draft";
import { formatProposalSections } from "./proposal-workspace";

const profile = OrganizationContextSchema.parse({ mission: "Youth mentoring" });
const plan = (action: AssistantPlan["action"], overrides: Partial<AssistantPlan> = {}): AssistantPlan => ({
  action, query: "youth mentoring", section: "Project narrative", funder: "", opportunity: "", fullProposal: false, useWorkspaceDraft: false, target: null, profileUpdate: {}, ...overrides,
});

describe("assistant actions", () => {
  it("returns live results with eligibility, sources, and partial search failures", async () => {
    const call = vi.fn(async (path: "live" | "community" | "studio") => path === "live"
      ? { ok: true, data: { qualified: [], needsVerification: [{ detail: { title: "Mentoring grant", funder: "Agency", deadline: null, sourceUrl: "https://example.org/grant" }, fit: { score: 75, eligibility: "needs_verification", missing: ["Confirm tax status"], eligibilityReasons: [] } }], searched: 1, notice: null } }
      : { ok: true, data: { funders: { prospects: [{ name: "Local Foundation", sourceUrl: "https://example.org", matchedOn: [] }] }, errors: { web: "Web research unavailable" } } });
    const result = await runAssistantAction(plan("search"), "Find grants", profile, call);
    expect(call.mock.calls.map(([path]) => path)).toEqual(["live", "community"]);
    expect(result.text).toContain("[Mentoring grant](https://example.org/grant)");
    expect(result.text).toContain("needs verification");
    expect(result.text).toContain("not confirmed open opportunities");
    expect(result.text).toContain("Web research unavailable");
  });

  it("reports denied permissions without inventing results", async () => {
    const call = vi.fn(async () => ({ ok: false, data: { error: "Access turned off" } }));
    const result = await runAssistantAction(plan("search"), "Find grants", profile, call);
    expect(result.text).toContain("Access turned off");
    expect(result.text).not.toContain("No matching listings were returned");
  });

  it("uses Grant Studio to generate all proposal sections for review", async () => {
    const call = vi.fn(async (_path: "live" | "community" | "studio", body: object) => {
      const input = body as { requirement: { title: string }; profile: typeof profile };
      return { ok: true, data: { result: { draft: `Draft: ${input.requirement.title}`, openQuestions: ["Confirm budget"], factReferences: [], notes: [] } } };
    });
    const result = await runAssistantAction(plan("draft", { fullProposal: true }), "Write a full proposal", profile, call);
    expect(call).toHaveBeenCalledTimes(6);
    expect(result.draft?.text).toContain("Draft: Budget narrative");
    expect(result.draft?.text).toContain("Draft: Sustainability");
    expect(result.text).toContain("Confirm budget");
    expect(result.text).toContain("not saved or submitted");
  });

  it("does not offer a partial draft when a studio section fails", async () => {
    const call = vi.fn(async () => ({ ok: false, data: { error: "Access turned off" } }));
    const result = await runAssistantAction(plan("draft"), "Write a section", profile, call);
    expect(result.text).toContain("Access turned off");
    expect(result.draft).toBeUndefined();
  });

  it("only proposes profile changes and never invokes an update", async () => {
    const call = vi.fn();
    const result = await runAssistantAction(plan("profile", { profileUpdate: { mission: "Help youth", contactName: "Taylor" } }), "Update the profile", profile, call);
    expect(result.profileUpdate).toEqual({ mission: "Help youth", contactName: "Taylor" });
    expect(result.text).toContain("Nothing will be saved");
    expect(call).not.toHaveBeenCalled();
  });

  it("recognizes an instruction to place an existing draft in the proposal workspace", () => {
    expect(isProposalTransferRequest("Place the Draft you created in to my Proposal workspace")).toBe(true);
    expect(isProposalTransferRequest("Place in Proposal Workspace not Grant Studio")).toBe(true);
    expect(isProposalTransferRequest("Don't place the draft in the Proposal workspace")).toBe(false);
    expect(isProposalTransferRequest("Write a proposal for a youth program")).toBe(false);
  });

  it("finds the existing draft even after a later studio error", () => {
    const draft = { text: "The complete existing draft.", section: "Full proposal", funder: "Funder", opportunity: "Opportunity" };
    const history = [
      { role: "user" as const, content: "Write a proposal" },
      { role: "assistant" as const, content: "Draft", draft },
      { role: "user" as const, content: "Put it in the workspace" },
      { role: "assistant" as const, content: "Grant Studio could not complete the draft. Nothing was changed." },
    ];
    expect(findConversationDraft(history)).toEqual(draft);
  });

  it("can recover a legacy proposal from conversation text without using a later error", () => {
    const legacy = `Grant proposal\n\n${"Our program will support the community through a project with measurable outcomes. ".repeat(4)}`;
    expect(findConversationDraft([
      { role: "user", content: "Write a grant proposal" },
      { role: "assistant", content: legacy },
      { role: "user", content: "Try again" },
      { role: "assistant", content: "Grant Studio could not complete the draft. Nothing was changed." },
    ])?.text).toBe(legacy);
    expect(findConversationDraft([{ role: "assistant", content: "There is no draft." }])).toBeNull();
  });

  it("revises the actual workspace text and returns a reviewable suggestion", async () => {
    const workspace = { text: "A current proposal written by the user. It explains the program and expected outcomes.", section: "Project narrative", funder: "Example", opportunity: "Program" };
    const call = vi.fn(async () => ({ ok: true, data: { result: { revised: "Revised proposal text", changes: ["Confirm the budget"] } } }));
    const result = await runAssistantAction(plan("draft", { useWorkspaceDraft: true }), "Improve the proposal", profile, call, workspace);
    expect(call).toHaveBeenCalledWith("studio", expect.objectContaining({ action: "revise", proposal: workspace.text }));
    expect(result.draft).toEqual({ ...workspace, text: "Revised proposal text" });
    expect(result.text).toContain("Review this revision");
  });

  it("revises and applies only the requested section while preserving the other sections and checklist", async () => {
    const sections = [{ heading: "Cover letter", text: "Original cover." }, { heading: "Budget narrative", text: "Budget stays intact." }];
    const workspace = { text: formatProposalSections(sections), section: "Full proposal", funder: "Example", opportunity: "Project", package: { sections, checklist: [{ item: "Budget", status: "confirm" as const, note: "Check" }], questions: ["Budget?"] } };
    const call = vi.fn(async () => ({ ok: true, data: { result: { revised: "Updated cover letter", changes: ["Review figures"] } } }));
    expect(requestedWorkspaceSections("Please change the Cover Letter.", workspace)).toEqual([0]);
    const result = await runAssistantAction(plan("draft", { useWorkspaceDraft: true }), "Please change the Cover Letter.", profile, call, workspace);
    expect(call).toHaveBeenCalledWith("studio", expect.objectContaining({ action: "revise", proposal: "Original cover." }));
    expect(result.draft).toBeUndefined();
    expect(result.workspaceRevision).toBeDefined();
    if (!result.workspaceRevision) throw new Error("Missing workspace revision");
    const original = { text: workspace.text, title: workspace.opportunity, funder: workspace.funder, section: workspace.section, package: workspace.package };
    const applied = applyWorkspaceRevision(original, result.workspaceRevision);
    expect(applied).toEqual({ draft: { ...original, text: "Cover letter\n\nUpdated cover letter\n\nBudget narrative\n\nBudget stays intact.", package: { ...original.package, sections: [{ heading: "Cover letter", text: "Updated cover letter" }, sections[1]] } } });
    expect(applyWorkspaceRevision({ ...original, text: "Changed after the request" }, result.workspaceRevision)).toEqual({ error: expect.stringContaining("workspace changed") });
  });

  it("uses the previously revised cover letter from a full proposal without replacing other sections", () => {
    const sections = [{ heading: "Cover letter", text: "Original letter" }, { heading: "Budget narrative", text: "Original budget" }];
    const workspace = { text: formatProposalSections(sections), section: "Full proposal", opportunity: "Project", funder: "Funder", package: { sections, checklist: [], questions: [] } };
    const draft = { ...workspace, text: "## Cover letter\n\nPreviously revised letter.\n\n## Budget narrative\n\nRevised budget." };
    const content = "post your created draft in the cover letter section";
    expect(requestedWorkspaceSections(content, workspace)).toEqual([0]);
    const result = prepareConversationSectionTransfer([{ role: "assistant", content: "Proposed revision", draft }], workspace, 0);
    expect(result.workspaceRevision?.revisedText).toBe("Previously revised letter.");
    if (!result.workspaceRevision) throw new Error("Missing section revision");
    const applied = applyWorkspaceRevision({ ...workspace, title: workspace.opportunity }, result.workspaceRevision);
    expect("draft" in applied && applied.draft.package?.sections).toEqual([{ heading: "Cover letter", text: "Previously revised letter." }, sections[1]]);
  });

  it("refuses ambiguous or stale prior full-document revisions", () => {
    const sections = [{ heading: "Cover letter", text: "Original" }, { heading: "Budget narrative", text: "Budget" }];
    const workspace = { text: formatProposalSections(sections), section: "Full proposal", opportunity: "Project", funder: "", package: { sections, checklist: [], questions: [] } };
    const ambiguous = { ...workspace, text: "This revision contains no recognizable section boundaries." };
    expect(prepareConversationSectionTransfer([{ role: "assistant", content: "Revision", draft: ambiguous }], workspace, 0).text).toContain("could not safely isolate");
    const changed = { ...workspace, text: formatProposalSections([{ ...sections[0], text: "Newer" }, sections[1]]), package: { ...workspace.package, sections: [{ ...sections[0], text: "Newer" }, sections[1]] } };
    expect(prepareConversationSectionTransfer([{ role: "assistant", content: "Revision", draft: ambiguous }], changed, 0).text).toContain("proposal changed");
  });

  it("does not guess between multiple sections or target an explicitly negated request", async () => {
    const sections = [{ heading: "Cover letter", text: "Letter" }, { heading: "Budget narrative", text: "Budget" }];
    const workspace = { text: formatProposalSections(sections), section: "Full proposal", funder: "", opportunity: "Project", package: { sections, checklist: [], questions: [] } };
    const call = vi.fn();
    const result = await runAssistantAction(plan("draft", { useWorkspaceDraft: true }), "Change the cover letter and budget narrative", profile, call, workspace);
    expect(result.text).toContain("one proposal section at a time");
    expect(call).not.toHaveBeenCalled();
    expect(requestedWorkspaceSections("Don't change the cover letter", workspace)).toEqual([]);
  });

  it("recognizes organization and organizational as the same section heading", () => {
    const sections = [{ heading: "Organization background", text: "Original background" }];
    const workspace = { text: formatProposalSections(sections), section: "Full proposal", opportunity: "Project", funder: "", package: { sections, checklist: [], questions: [] } };
    expect(requestedWorkspaceSections("Change the Organizational Background", workspace)).toEqual([0]);
    expect(requestedWorkspaceSections("Change the organization's background", workspace)).toEqual([0]);
  });

  it("does not treat a named section in an unstructured proposal as the whole proposal", async () => {
    const workspace = { text: "Cover letter and other proposal text", section: "Full proposal", funder: "", opportunity: "Project" };
    const call = vi.fn();
    const result = await runAssistantAction(plan("draft", { useWorkspaceDraft: true, section: "Cover letter" }), "Change the cover letter", profile, call, workspace);
    expect(result.text).toContain("could not identify a separate");
    expect(call).not.toHaveBeenCalled();
  });

  it("does not create a new draft when the workspace draft is missing", async () => {
    const call = vi.fn();
    const result = await runAssistantAction(plan("draft", { useWorkspaceDraft: true }), "Edit my proposal", profile, call);
    expect(result.text).toContain("Open the proposal");
    expect(call).not.toHaveBeenCalled();
  });

  it("rejects overly long revision instructions rather than truncating them", async () => {
    const workspace = { text: "A current proposal with enough text to request a revision.", section: "Proposal", funder: "", opportunity: "" };
    const call = vi.fn();
    const result = await runAssistantAction(plan("draft", { useWorkspaceDraft: true }), "x".repeat(501), profile, call, workspace);
    expect(result.text).toContain("500 characters");
    expect(call).not.toHaveBeenCalled();
  });
});
