import { NextResponse } from "next/server";
import { z } from "zod";
import { OrganizationContextSchema, providerFailure } from "@/lib/ai-assist";
import { LOI_TONES, RequirementSchema, analyzeRfp, coachQuestions, draftSection, reviewBoard, reviseProposal, writeLoi } from "@/lib/ai-studio";
import { demoGuard } from "@/lib/demo-guard";
import { LlmError, UsageTracker, configuredProviders } from "@/lib/llm";

const Requirements = z.array(RequirementSchema).max(30);

const StudioRequest = z.discriminatedUnion("action", [
  z.object({ action: z.literal("analyze"), title: z.string().trim().min(2).max(300), funder: z.string().trim().max(300), text: z.string().trim().min(20).max(30000) }).strict(),
  z.object({ action: z.literal("coach"), requirements: Requirements, profile: OrganizationContextSchema }).strict(),
  z.object({ action: z.literal("draft"), requirement: RequirementSchema, funder: z.string().max(300), opportunity: z.string().max(300), answers: z.array(z.string().max(2000)).max(10), existingDraft: z.string().max(12000).default(""), profile: OrganizationContextSchema }).strict(),
  z.object({ action: z.literal("loi"), funder: z.string().trim().min(2).max(300), opportunity: z.string().max(300).default(""), tone: z.enum(LOI_TONES), ask: z.string().max(600).default(""), notes: z.string().max(3000).default(""), profile: OrganizationContextSchema }).strict(),
  z.object({ action: z.literal("review"), proposal: z.string().trim().min(40).max(30000), opportunity: z.string().max(300), funder: z.string().max(300), source: z.string().max(80), requirements: Requirements, profile: OrganizationContextSchema }).strict(),
  z.object({ action: z.literal("revise"), proposal: z.string().trim().min(40).max(30000), findings: z.array(z.object({ issue: z.string().max(400), fix: z.string().max(500) })).min(1).max(15), profile: OrganizationContextSchema }).strict(),
]);

export async function POST(request: Request) {
  const blocked = demoGuard(request, { scope: "ai-studio", limit: 15, ai: true });
  if (blocked) return blocked;

  const body = StudioRequest.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "The request is invalid or too large." }, { status: 400 });

  const providers = configuredProviders();
  if (!providers.length) return NextResponse.json({ error: "No AI provider is configured. Set AI_API_KEY on the server." }, { status: 503 });

  const tracker = new UsageTracker();
  const input = body.data;
  try {
    let result: unknown;
    switch (input.action) {
      case "analyze": result = await analyzeRfp(providers, input, tracker); break;
      case "coach": result = { questions: await coachQuestions(providers, input, tracker) }; break;
      case "draft": result = await draftSection(providers, input, tracker); break;
      case "loi": result = await writeLoi(providers, input, tracker); break;
      case "review": result = await reviewBoard(providers, input, tracker); break;
      case "revise": result = await reviseProposal(providers, input, tracker); break;
    }
    return NextResponse.json({ result, usage: tracker.summary() });
  } catch (error) {
    if (error instanceof LlmError && error.kind === "invalid_output") {
      return NextResponse.json({ error: "The AI returned output we could not verify. Nothing was changed; please try again." }, { status: 502 });
    }
    if (error instanceof LlmError) {
      const failure = providerFailure(error.httpStatus ?? 502);
      console.error("AI studio provider failure", { status: error.httpStatus });
      return NextResponse.json({ error: failure.error }, { status: failure.status });
    }
    console.error("AI studio failure", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "The AI request could not be completed. Nothing was changed." }, { status: 500 });
  }
}
