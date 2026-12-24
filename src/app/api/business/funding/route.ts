import { NextResponse } from "next/server";
import { z } from "zod";
import { OrganizationContextSchema } from "@/lib/ai-assist";
import { BUSINESS_SECTIONS, researchBusinessFunding } from "@/lib/business-funding";
import { demoGuard } from "@/lib/demo-guard";
import { LlmError, configuredWebSearch } from "@/lib/llm";
import { fetchPageText } from "@/lib/safe-fetch";

const Body = z.object({
  profile: OrganizationContextSchema,
  query: z.string().trim().max(1000).optional().default(""),
  sections: z.array(z.enum(BUSINESS_SECTIONS)).min(1).max(3).optional().default([...BUSINESS_SECTIONS]),
}).strict();

export async function POST(request: Request) {
  const blocked = await demoGuard(request, { scope: "business-funding", permission: "grant_search", limit: 4, ai: true });
  if (blocked) return blocked;

  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Add a business profile and choose at least one search area." }, { status: 400 });

  const providers = configuredWebSearch();
  if (!providers.length) {
    return NextResponse.json({ error: "AI web research needs an AI provider. Configure Amazon Bedrock or set AI_API_KEY on the server." }, { status: 503 });
  }

  try {
    const result = await researchBusinessFunding(providers, body.data.profile, body.data.query, {
      sections: body.data.sections,
      fetchPage: (url) => fetchPageText(url),
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof LlmError && (error.httpStatus === 429 || error.httpStatus === 402)) {
      return NextResponse.json({ error: "The AI provider usage quota has been reached. Check provider billing, then try again." }, { status: 503 });
    }
    if (error instanceof LlmError && (error.httpStatus === 401 || error.httpStatus === 403)) {
      return NextResponse.json({ error: "The AI provider rejected its server credential. Check the server AI provider settings (Bedrock credentials or AI_API_KEY)." }, { status: 503 });
    }
    if (error instanceof LlmError && error.httpStatus === 404) {
      return NextResponse.json({ error: "The configured AI model or web search tool was not found. Check BEDROCK_MODEL_ID, BEDROCK_WEB_MODEL_ID, AI_WEB_MODEL and AI_WEB_SEARCH_TOOL." }, { status: 503 });
    }
    console.error("Business funding research failed", { status: error instanceof LlmError ? error.httpStatus : undefined });
    return NextResponse.json({ error: "AI funding research could not be completed. Nothing was assumed." }, { status: 502 });
  }
}
