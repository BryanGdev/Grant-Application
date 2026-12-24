import { describe, expect, it } from "vitest";
import { canPerformProposalAction, transitionProposal } from "./workflow";

describe("proposal workflow", () => {
  it("requires human approval before preparing a submission", () => {
    expect(() => transitionProposal("draft", "prepare_submission")).toThrow();
    expect(transitionProposal("internal_review", "approve")).toBe("approved_for_submission");
  });

  it("requires evidence for submission, confirmation, and award outcomes", () => {
    expect(() => transitionProposal("submission_prepared", "record_submission")).toThrow(/Evidence/);
    expect(transitionProposal("submission_prepared", "record_submission", "human portal receipt")).toBe("submitted");
    expect(() => transitionProposal("submission_confirmed", "record_award")).toThrow(/Evidence/);
    expect(transitionProposal("submission_confirmed", "record_award", "award notice document")).toBe("awarded");
  });

  it("does not give proposal writers final approval authority", () => {
    expect(canPerformProposalAction("grant_writer", "submit_for_review")).toBe(true);
    expect(canPerformProposalAction("grant_writer", "approve")).toBe(false);
    expect(canPerformProposalAction("executive_director", "approve")).toBe(true);
  });
});