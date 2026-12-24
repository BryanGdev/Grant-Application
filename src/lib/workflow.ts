export type ProposalStatus =
  | "draft"
  | "internal_review"
  | "revisions_requested"
  | "approved_for_submission"
  | "submission_prepared"
  | "submitted"
  | "submission_confirmed"
  | "awarded"
  | "declined";

export type WorkflowAction = "submit_for_review" | "request_revisions" | "approve" | "prepare_submission" | "record_submission" | "confirm_submission" | "record_award" | "record_decline";

const transitions: Record<WorkflowAction, { from: ProposalStatus[]; to: ProposalStatus; requiresEvidence?: boolean }> = {
  submit_for_review: { from: ["draft", "revisions_requested"], to: "internal_review" },
  request_revisions: { from: ["internal_review"], to: "revisions_requested" },
  approve: { from: ["internal_review"], to: "approved_for_submission" },
  prepare_submission: { from: ["approved_for_submission"], to: "submission_prepared" },
  record_submission: { from: ["submission_prepared"], to: "submitted", requiresEvidence: true },
  confirm_submission: { from: ["submitted"], to: "submission_confirmed", requiresEvidence: true },
  record_award: { from: ["submission_confirmed"], to: "awarded", requiresEvidence: true },
  record_decline: { from: ["submission_confirmed"], to: "declined", requiresEvidence: true },
};

export function transitionProposal(status: ProposalStatus, action: WorkflowAction, evidence?: string): ProposalStatus {
  const transition = transitions[action];
  if (!transition.from.includes(status)) throw new Error(`Action ${action} is not valid from ${status}`);
  if (transition.requiresEvidence && !evidence?.trim()) throw new Error(`Evidence is required to ${action.replaceAll("_", " ")}`);
  return transition.to;
}

export function canPerformProposalAction(role: string, action: WorkflowAction): boolean {
  if (["approve", "record_submission", "confirm_submission", "record_award", "record_decline"].includes(action)) {
    return ["owner", "admin", "executive_director"].includes(role);
  }
  if (["prepare_submission"].includes(action)) {
    return ["owner", "admin", "executive_director", "grant_manager"].includes(role);
  }
  return ["owner", "admin", "executive_director", "grant_manager", "grant_writer"].includes(role);
}