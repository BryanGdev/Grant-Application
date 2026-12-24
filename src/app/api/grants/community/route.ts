import { NextResponse } from "next/server";
import { z } from "zod";
import { OrganizationContextSchema } from "@/lib/ai-assist";
import { demoGuard } from "@/lib/demo-guard";
import { findFunderProspects } from "@/lib/funders";
import { LlmError, configuredWebSearch } from "@/lib/llm";
import { researchOpportunities } from "@/lib/research";
import { fetchPageText } from "@/lib/safe-fetch";

const Body = z.object({
  query: z.string().trim().min(3).max(300),
  profile: OrganizationContextSchema,
  sources: z.array(z.enum(["funders", "web"])).min(1).max(2),
}).strict();

export async function POST(request: Request) {
  const wantsWeb = (await request.clone().json().catch(() => null))?.sources?.includes?.("web") === true;
  const blocked = demoGuard(request, { scope: "community-search", limit: wantsWeb ? 6 : 20, ai: wantsWeb });
  if (blocked) return blocked;

  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Describe what you are looking for in a few words." }, { status: 400 });
  const { query, profile, sources } = body.data;

  const response: Record<string, unknown> = { retrievedAt: new Date().toISOString(), errors: {} as Record<string, string> };
  const errors = response.errors as Record<string, string>;

  const tasks: Promise<void>[] = [];

  if (sources.includes("funders")) {
    tasks.push(findFunderProspects(profile).then((result) => { response.funders = result; }).catch((error) => {
      console.error("Funder prospect search failed", error instanceof Error ? error.message : error);
      errors.funders = "Community funder data could not be reached. No results were assumed.";
    }));
  }

  if (sources.includes("web")) {
    const providers = configuredWebSearch();
    if (!providers.length) errors.web = "AI web research needs an AI provider. Set AI_API_KEY on the server.";
    else {
      tasks.push(researchOpportunities(providers, profile, query, { fetchPage: (url) => fetchPageText(url) }).then((result) => { response.web = result; }).catch((error) => {
        if (error instanceof LlmError && (error.httpStatus === 429 || error.httpStatus === 402)) errors.web = "The AI provider usage quota has been reached. Check provider billing, then try again.";
        else if (error instanceof LlmError && (error.httpStatus === 401 || error.httpStatus === 403)) errors.web = "The AI provider rejected its server credential. Check AI_API_KEY.";
        else if (error instanceof LlmError && error.httpStatus === 404) errors.web = "The configured AI model or web search tool was not found. Check AI_WEB_MODEL and AI_WEB_SEARCH_TOOL.";
        else errors.web = "AI web research could not be completed. Nothing was assumed.";
        console.error("AI research failed", { status: error instanceof LlmError ? error.httpStatus : undefined });
      }));
    }
  }

  await Promise.all(tasks);
  return NextResponse.json(response);
}
