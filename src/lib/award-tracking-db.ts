import { withWorkspace } from "./proposal-workspace-db";
import type { AwardInput, ExpenseInput, AwardRecord, ExpenseRecord } from "./award-tracking";

export async function listAwards(tenantId: string): Promise<{ awards: AwardRecord[]; expenses: ExpenseRecord[] }> {
  return withWorkspace(tenantId, async (client) => {
    const awards = await client.query<AwardRecord>(`select id, title, funder, amount_cents::float8 as "amountCents", award_date::text as "awardDate", evidence, created_at::text as "createdAt" from acct_awards where tenant_id = $1 order by created_at desc`, [tenantId]);
    const expenses = await client.query<ExpenseRecord>(`select id, award_id as "awardId", expense_date::text as "expenseDate", description, category, amount_cents::float8 as "amountCents", receipt_reference as "receiptReference", void_reason as "voidReason", created_at::text as "createdAt" from acct_award_expenses where tenant_id = $1 order by created_at desc`, [tenantId]);
    return { awards: awards.rows, expenses: expenses.rows };
  });
}

export async function addAward(tenantId: string, userId: string, actorId: string, award: AwardInput): Promise<void> {
  await withWorkspace(tenantId, async (client) => {
    await client.query("insert into acct_awards (tenant_id, title, funder, amount_cents, award_date, evidence, recorded_by, actor_id) values ($1,$2,$3,$4,$5,$6,$7,$8)",
      [tenantId, award.title, award.funder, award.amountCents, award.awardDate, award.evidence, userId, actorId]);
  });
}

export async function addExpense(tenantId: string, userId: string, actorId: string, expense: ExpenseInput): Promise<boolean> {
  return withWorkspace(tenantId, async (client) => {
    const result = await client.query(`insert into acct_award_expenses (tenant_id, award_id, expense_date, description, category, amount_cents, receipt_reference, recorded_by, actor_id)
      select $1, id, $3, $4, $5, $6, $7, $8, $9 from acct_awards where tenant_id = $1 and id = $2 returning id`,
    [tenantId, expense.awardId, expense.expenseDate, expense.description, expense.category, expense.amountCents, expense.receiptReference, userId, actorId]);
    return Boolean(result.rowCount);
  });
}

export async function voidExpense(tenantId: string, userId: string, actorId: string, id: string, reason: string): Promise<boolean> {
  return withWorkspace(tenantId, async (client) => {
    const result = await client.query("update acct_award_expenses set void_reason = $3, voided_by = $4, voided_actor_id = $5, voided_at = now() where tenant_id = $1 and id = $2 and void_reason is null returning id", [tenantId, id, reason, userId, actorId]);
    return Boolean(result.rowCount);
  });
}
