import { z } from "zod";

const money = z.number().int().positive().max(1_000_000_000_000);
export const AwardInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  funder: z.string().trim().min(1).max(200),
  amountCents: money,
  awardDate: z.iso.date(),
  evidence: z.string().trim().min(1).max(500),
}).strict();
export const ExpenseInputSchema = z.object({
  awardId: z.string().uuid(),
  expenseDate: z.iso.date(),
  description: z.string().trim().min(1).max(300),
  category: z.string().trim().min(1).max(100),
  amountCents: money,
  receiptReference: z.string().trim().max(500),
}).strict();
export const VoidExpenseSchema = z.object({
  expenseId: z.string().uuid(), reason: z.string().trim().min(1).max(500),
}).strict();

export type AwardInput = z.infer<typeof AwardInputSchema>;
export type ExpenseInput = z.infer<typeof ExpenseInputSchema>;
export type AwardRecord = AwardInput & { id: string; createdAt: string };
export type ExpenseRecord = ExpenseInput & { id: string; voidReason: string | null; createdAt: string };

export function awardTotals(award: AwardRecord, expenses: ExpenseRecord[]) {
  const active = expenses.filter((expense) => expense.awardId === award.id && !expense.voidReason);
  const spentCents = active.reduce((sum, expense) => sum + expense.amountCents, 0);
  return { awardedCents: award.amountCents, spentCents, remainingCents: award.amountCents - spentCents, expenseCount: active.length };
}

export function spendingByCategory(awardId: string, expenses: ExpenseRecord[]) {
  const categories = new Map<string, number>();
  for (const expense of expenses) {
    if (expense.awardId === awardId && !expense.voidReason) categories.set(expense.category, (categories.get(expense.category) ?? 0) + expense.amountCents);
  }
  return [...categories].map(([category, amountCents]) => ({ category, amountCents })).sort((a, b) => b.amountCents - a.amountCents);
}
