import { NextResponse } from "next/server";
import { z } from "zod";
import { authorize } from "@/lib/accounts";
import { loadPipeline, PipelineValidationError, savePipeline } from "@/lib/pipeline-db";
import { PipelineSchema } from "@/lib/pipeline";

const Update = z.object({ items: PipelineSchema, version: z.number().int().min(0) }).strict();

export async function GET(request: Request) {
  const auth = await authorize(request, { permission: "pipeline" });
  if (auth.response) return auth.response;
  if (!auth.user.organizationId) return NextResponse.json({ error: "This account has no organization." }, { status: 400 });
  try {
    return NextResponse.json(await loadPipeline(auth.user.organizationId));
  } catch (error) {
    console.error("Pipeline load failed:", error);
    return NextResponse.json({ error: "Could not load the saved pipeline." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  const auth = await authorize(request, { permission: "pipeline" });
  if (auth.response) return auth.response;
  if (!auth.user.organizationId) return NextResponse.json({ error: "This account has no organization." }, { status: 400 });
  const input = await request.json().catch(() => null);
  const parsed = Update.safeParse(input);
  if (!parsed.success || new TextEncoder().encode(JSON.stringify(input)).byteLength > 1_000_000) return NextResponse.json({ error: "The pipeline is invalid or too large to save." }, { status: 400 });
  try {
    const version = await savePipeline(auth.user.organizationId, parsed.data.items, parsed.data.version);
    return version === null ? NextResponse.json({ error: "The pipeline was changed by another member. Reload the latest version before editing." }, { status: 409 }) : NextResponse.json({ version });
  } catch (error) {
    if (error instanceof PipelineValidationError) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("Pipeline save failed:", error);
    return NextResponse.json({ error: "Could not save the pipeline." }, { status: 503 });
  }
}
