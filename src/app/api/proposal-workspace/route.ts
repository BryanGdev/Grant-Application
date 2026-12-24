import { NextResponse } from "next/server";
import { z } from "zod";
import { authorize } from "@/lib/accounts";
import { ProposalWorkspaceDraftSchema } from "@/lib/proposal-workspace";
import { loadProposalWorkspace, saveProposalWorkspace } from "@/lib/proposal-workspace-db";

const SaveRequest = z.object({
  draft: ProposalWorkspaceDraftSchema,
  version: z.number().int().min(0).max(2147483646),
}).strict();

export async function GET(request: Request) {
  const auth = await authorize(request, { permission: "grant_studio" });
  if (auth.response) return auth.response;
  if (!auth.user.organizationId) return NextResponse.json({ error: "This account has no organization." }, { status: 400 });
  try {
    const saved = await loadProposalWorkspace(auth.user.organizationId);
    if (!saved) return NextResponse.json({ draft: null, version: 0 });
    const draft = ProposalWorkspaceDraftSchema.parse(saved.draft);
    return NextResponse.json({ draft, version: saved.version });
  } catch (error) {
    console.error("Proposal workspace load failed:", error);
    return NextResponse.json({ error: "Could not load the saved proposal. Please try again." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  const auth = await authorize(request, { permission: "grant_studio" });
  if (auth.response) return auth.response;
  if (!auth.user.organizationId) return NextResponse.json({ error: "This account has no organization." }, { status: 400 });
  const input = SaveRequest.safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "The proposal is invalid or exceeds 30,000 characters." }, { status: 400 });
  try {
    const version = await saveProposalWorkspace(auth.user.organizationId, input.data.draft, input.data.version);
    if (version === null) return NextResponse.json({ error: "Another member changed this proposal. Your edits have not been saved; copy them before loading the latest version." }, { status: 409 });
    return NextResponse.json({ version });
  } catch (error) {
    console.error("Proposal workspace save failed:", error);
    return NextResponse.json({ error: "Could not save the proposal. Your changes remain in this page; try again." }, { status: 503 });
  }
}
