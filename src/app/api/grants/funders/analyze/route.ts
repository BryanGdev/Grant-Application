import { NextResponse } from "next/server";
import { z } from "zod";
import { OrganizationContextSchema } from "@/lib/ai-assist";
import { demoGuard } from "@/lib/demo-guard";
import { ProspectInputSchema, analyzeFunder } from "@/lib/funder-intel";
import { configuredProviders, configuredWebSearch } from "@/lib/llm";
import { fetchPageText } from "@/lib/safe-fetch";

const Body = z.object({
  profile: OrganizationContextSchema,
  prospect: ProspectInputSchema,
  query: z.string().trim().max(300).default(""),
}).strict();

export async function POST(request: Request) {
  const blocked = await demoGuard(request, { scope: "funder-analyze", permission: "grant_search", limit: 40, ai: true });
  if (blocked) return blocked;

  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Funder details are invalid." }, { status: 400 });

  const web = configuredWebSearch();
  const llm = configuredProviders()[0];
  if (!web.length || !llm) return NextResponse.json({ error: "AI research is not configured on this server." }, { status: 503 });

  try {
    const analysis = await analyzeFunder(web, llm, body.data.profile, body.data.prospect, body.data.query, { fetchPage: (url) => fetchPageText(url) });
    return NextResponse.json({ analysis });
  } catch (error) {
    console.error("Funder analysis failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "This funder could not be analyzed right now. Nothing was assumed." }, { status: 502 });
  }
}
