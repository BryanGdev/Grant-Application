import { NextResponse } from "next/server";
import { z } from "zod";
import { OrganizationContextSchema } from "@/lib/ai-assist";
import { demoGuard } from "@/lib/demo-guard";
import { findFunderProspects } from "@/lib/funders";
import { discoverFunders } from "@/lib/funder-intel";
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
  const blocked = await demoGuard(request, { scope: "community-search", permission: "grant_search", limit: wantsWeb ? 6 : 20, ai: wantsWeb });
  if (blocked) return blocked;

  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Describe what you are looking for in a few words." }, { status: 400 });
  const { query, profile, sources } = body.data;

  const response: Record<string, unknown> = { retrievedAt: new Date().toISOString(), errors: {} as Record<string, string> };
  const errors = response.errors as Record<string, string>;

  const tasks: Promise<void>[] = [];

  if (sources.includes("funders")) tasks.push((async () => {
    const webProviders = configuredWebSearch();
    const [propublica, discovered] = await Promise.allSettled([
      findFunderProspects(profile),
      webProviders.length ? discoverFunders(webProviders, profile, query, { fetchPage: (url) => fetchPageText(url) }) : Promise.resolve([]),
    ]);
    if (propublica.status === "rejected") console.error("Funder prospect search failed", propublica.reason instanceof Error ? propublica.reason.message : propublica.reason);
    if (discovered.status === "rejected") console.error("Funder discovery failed", discovered.reason instanceof Error ? discovered.reason.message : discovered.reason);
    if (propublica.status === "rejected" && discovered.status === "rejected") {
      errors.funders = "Community funder data could not be reached. No results were assumed.";
    } else {
      const base = propublica.status === "fulfilled" ? propublica.value : { prospects: [], hidden: 0, statesSearched: [] };
      const found = discovered.status === "fulfilled" ? discovered.value : [];
      base.prospects = base.prospects.slice(0, found.length ? 8 : 12);
      const norm = (name: string) => name.toLowerCase().replace(/\b(the|inc|foundation|fund|trust)\b|[^a-z0-9]/g, "");
      const known = new Set(base.prospects.map((item) => norm(item.name)));
      const extra = found.filter((item) => !known.has(norm(item.name))).map((item) => ({
        ...item, ntee: null, matchedOn: [] as string[], sourceUrl: item.website ?? "", filingUrl: null,
      }));
      response.funders = { ...base, prospects: [...base.prospects, ...extra].slice(0, 20) };
    }
  })());

  if (sources.includes("web")) {
    const providers = configuredWebSearch();
    if (!providers.length) errors.web = "AI web research is turned off on this server.";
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
