import { NextResponse } from "next/server";
import { authorize } from "@/lib/accounts";
import { ProposalWorkspaceDraftSchema } from "@/lib/proposal-workspace";
import { createSavedProposal, listSavedProposals, ProposalOpportunityError } from "@/lib/proposal-workspace-db";
import { z } from "zod";

export async function GET(request: Request) {
  const auth = await authorize(request, { permission: "grant_studio" });
  if (auth.response) return auth.response;
  if (!auth.user.organizationId) return NextResponse.json({ error: "This account has no organization." }, { status: 400 });
  const opportunityId = new URL(request.url).searchParams.get("opportunityId");
  if (opportunityId !== null && !z.string().min(1).max(500).safeParse(opportunityId).success) return NextResponse.json({ error: "Invalid opportunity." }, { status: 400 });
  if (opportunityId && !auth.user.permissions.pipeline) return NextResponse.json({ error: "Pipeline access is required to view opportunity proposals." }, { status: 403 });
  try {
    const records = opportunityId ? await listSavedProposals(auth.user.organizationId, opportunityId) : await listSavedProposals(auth.user.organizationId);
    return NextResponse.json({ proposals: records.map((record) => ({ ...record, draft: ProposalWorkspaceDraftSchema.parse(record.draft) })) });
  } catch (error) {
    console.error("Saved proposal load failed:", error);
    return NextResponse.json({ error: "Could not load saved proposals." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const auth = await authorize(request, { permission: "grant_studio" });
  if (auth.response) return auth.response;
  if (!auth.user.organizationId) return NextResponse.json({ error: "This account has no organization." }, { status: 400 });
  const parsed = ProposalWorkspaceDraftSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !parsed.data.text.trim()) return NextResponse.json({ error: "Enter a valid proposal before saving." }, { status: 400 });
  if (parsed.data.opportunityId && !auth.user.permissions.pipeline) return NextResponse.json({ error: "Pipeline access is required to link an opportunity." }, { status: 403 });
  try {
    const record = await createSavedProposal(auth.user.organizationId, parsed.data);
    return NextResponse.json({ proposal: { ...record, draft: parsed.data } }, { status: 201 });
  } catch (error) {
    if (error instanceof ProposalOpportunityError) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("Saved proposal creation failed:", error);
    return NextResponse.json({ error: "Could not save this proposal." }, { status: 503 });
  }
}
