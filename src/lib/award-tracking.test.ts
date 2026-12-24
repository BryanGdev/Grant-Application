import { describe, expect, it } from "vitest";
import { AwardInputSchema, ExpenseInputSchema, awardTotals, type AwardRecord, type ExpenseRecord } from "./award-tracking";

const award: AwardRecord = { id: "1", title: "Grant", funder: "Foundation", amountCents: 50000, awardDate: "2026-01-01", evidence: "Notice", createdAt: "" };
const expense = (overrides: Partial<ExpenseRecord>): ExpenseRecord => ({
  id: "x", awardId: "1", expenseDate: "2026-02-01", description: "Supplies", category: "Materials",
  amountCents: 10000, receiptReference: "", voidReason: null, createdAt: "", ...overrides,
});

describe("award records", () => {
  it("requires a real notice reference and a positive integer amount", () => {
    const input = { title: award.title, funder: award.funder, amountCents: award.amountCents, awardDate: award.awardDate, evidence: award.evidence };
    expect(AwardInputSchema.safeParse({ ...input, evidence: " " }).success).toBe(false);
    expect(AwardInputSchema.safeParse({ ...input, amountCents: -1 }).success).toBe(false);
    expect(AwardInputSchema.safeParse(input).success).toBe(true);
  });

  it("calculates recorded spending without counting other awards or voided entries", () => {
    expect(awardTotals(award, [expense({ amountCents: 60000 }), expense({ awardId: "other", amountCents: 10000 }), expense({ voidReason: "Duplicate", amountCents: 5000 })]))
      .toEqual({ awardedCents: 50000, spentCents: 60000, remainingCents: -10000, expenseCount: 1 });
    expect(ExpenseInputSchema.safeParse({ awardId: "not-an-id" }).success).toBe(false);
  });
});
