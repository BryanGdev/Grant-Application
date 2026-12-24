import { NextResponse } from "next/server";
import { z } from "zod";
import { authorize } from "@/lib/accounts";
import { AwardInputSchema, ExpenseInputSchema, VoidExpenseSchema } from "@/lib/award-tracking";
import { addAward, addExpense, listAwards, voidExpense } from "@/lib/award-tracking-db";

const Input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("award"), award: AwardInputSchema }).strict(),
  z.object({ action: z.literal("expense"), expense: ExpenseInputSchema }).strict(),
  z.object({ action: z.literal("void"), expense: VoidExpenseSchema }).strict(),
]);

export async function GET(request: Request) {
  const auth = await authorize(request, { permission: "pipeline" });
  if (auth.response) return auth.response;
  if (!auth.user.organizationId) return NextResponse.json({ error: "This account has no organization." }, { status: 400 });
  try {
    return NextResponse.json(await listAwards(auth.user.organizationId));
  } catch (error) {
    console.error("Award records load failed:", error);
    return NextResponse.json({ error: "Could not load award records." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const auth = await authorize(request, { permission: "pipeline" });
  if (auth.response) return auth.response;
  if (!auth.user.organizationId) return NextResponse.json({ error: "This account has no organization." }, { status: 400 });
  const input = Input.safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "Invalid award or expense. Check the date, amount, and required fields." }, { status: 400 });
  const tenantId = auth.user.organizationId;
  const userId = auth.user.id;
  const actorId = auth.user.impersonatedBy?.id ?? userId;
  try {
    switch (input.data.action) {
      case "award": await addAward(tenantId, userId, actorId, input.data.award); break;
      case "expense":
        if (!await addExpense(tenantId, userId, actorId, input.data.expense)) return NextResponse.json({ error: "Award not found." }, { status: 404 });
        break;
      case "void":
        if (!await voidExpense(tenantId, userId, actorId, input.data.expense.expenseId, input.data.expense.reason)) return NextResponse.json({ error: "Expense not found or already voided." }, { status: 404 });
        break;
    }
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    console.error("Award record save failed:", error);
    return NextResponse.json({ error: "Could not save this record." }, { status: 503 });
  }
}
