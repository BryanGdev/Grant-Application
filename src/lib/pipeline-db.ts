import { moveStage, PipelineSchema, type PipelineItem } from "./pipeline";
import { withWorkspace } from "./proposal-workspace-db";

export class PipelineValidationError extends Error {}

export function validatePipelineChanges(previous: PipelineItem[], next: PipelineItem[]) {
  const prior = new Map(previous.map((item) => [item.id, item]));
  for (const item of next) {
    const old = prior.get(item.id);
    if (!old) {
      if (item.stage !== "prospect" || item.evidence || item.awardedAmount !== null || item.submissionRecord) throw new PipelineValidationError("New opportunities must start as prospects.");
      continue;
    }
    const { stage, evidence, awardedAmount, requestedAmount, submission, submissionRecord, ...immutable } = item;
    const { stage: oldStage, evidence: oldEvidence, awardedAmount: oldAward, requestedAmount: oldRequested, submission: oldSubmission, submissionRecord: oldRecord, ...oldImmutable } = old;
    void requestedAmount; void oldRequested;
    void submission; void oldSubmission;
    if (old.source === "Manual entry") {
      immutable.title = oldImmutable.title;
      immutable.funder = oldImmutable.funder;
      immutable.deadline = oldImmutable.deadline;
    }
    if (JSON.stringify(immutable) !== JSON.stringify(oldImmutable)) throw new PipelineValidationError("Opportunity details cannot be changed through the pipeline.");
    if (stage === oldStage) {
      if (evidence !== oldEvidence || awardedAmount !== oldAward || JSON.stringify(submissionRecord) !== JSON.stringify(oldRecord)) throw new PipelineValidationError("Evidence and award amounts cannot be changed without a stage transition.");
      continue;
    }
    try {
      const moved = moveStage(old, stage, evidence, awardedAmount, submissionRecord?.submittedOn ?? null);
      if (moved.evidence !== evidence || moved.awardedAmount !== awardedAmount || JSON.stringify(moved.submissionRecord) !== JSON.stringify(submissionRecord)) throw new Error("Evidence or award amount does not match the transition.");
    } catch (error) {
      throw new PipelineValidationError(error instanceof Error ? error.message : "Invalid stage transition.");
    }
  }
}

export async function loadPipeline(tenantId: string): Promise<{ items: PipelineItem[]; version: number }> {
  return withWorkspace(tenantId, async (client) => {
    const result = await client.query<{ items: unknown; version: number }>("select items, version from acct_opportunity_pipelines where tenant_id = $1", [tenantId]);
    return result.rows[0] ? { items: PipelineSchema.parse(result.rows[0].items), version: result.rows[0].version } : { items: [], version: 0 };
  });
}

export async function savePipeline(tenantId: string, items: PipelineItem[], expectedVersion: number): Promise<number | null> {
  return withWorkspace(tenantId, async (client) => {
    const current = await client.query<{ items: unknown; version: number }>("select items, version from acct_opportunity_pipelines where tenant_id = $1 for update", [tenantId]);
    const existing = current.rows[0];
    if ((existing?.version ?? 0) !== expectedVersion) return null;
    validatePipelineChanges(existing ? PipelineSchema.parse(existing.items) : [], items);
    const result = existing
      ? await client.query<{ version: number }>("update acct_opportunity_pipelines set items = $2, version = version + 1, updated_at = now() where tenant_id = $1 and version = $3 returning version", [tenantId, JSON.stringify(items), expectedVersion])
      : await client.query<{ version: number }>("insert into acct_opportunity_pipelines (tenant_id, items, version) values ($1, $2, 1) on conflict (tenant_id) do nothing returning version", [tenantId, JSON.stringify(items)]);
    return result.rows[0]?.version ?? null;
  });
}
