import { NextResponse } from "next/server";
import { z } from "zod";
import { analyzeWebsite } from "@/lib/business-profile";
import { demoGuard } from "@/lib/demo-guard";
import { LlmError, configuredProviders } from "@/lib/llm";
import { fetchPageText } from "@/lib/safe-fetch";

const Body = z.object({ url: z.string().trim().min(4).max(600) }).strict();

export async function POST(request: Request) {
  const blocked = await demoGuard(request, { scope: "business-website", permission: "grant_search", limit: 8, ai: true });
  if (blocked) return blocked;

  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Enter the business website URL." }, { status: 400 });

  const provider = configuredProviders()[0];
  if (!provider) return NextResponse.json({ error: "AI provider is not configured. Set up Amazon Bedrock credentials or an OpenAI-compatible provider on the server." }, { status: 503 });

  try {
    const result = await analyzeWebsite(body.data.url, provider, { fetchPage: (url) => fetchPageText(url) });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof LlmError) {
      if (error.httpStatus === 429 || error.httpStatus === 402) return NextResponse.json({ error: "The AI provider usage quota has been reached. Check provider billing, then try again." }, { status: 503 });
      if (error.httpStatus === 401 || error.httpStatus === 403) return NextResponse.json({ error: "The AI provider rejected its server credential. Check the server AI provider settings (Bedrock credentials or AI_API_KEY)." }, { status: 503 });
      if (error.httpStatus === 404) return NextResponse.json({ error: "The configured AI model or endpoint was not found. Check BEDROCK_MODEL_ID (or AI_MODEL and AI_API_URL)." }, { status: 503 });
      if (error.kind === "invalid_output") return NextResponse.json({ error: "The AI provider returned output that did not match the required format." }, { status: 502 });
      console.error("Website profile provider error", { status: error.httpStatus });
      return NextResponse.json({ error: "The AI provider is unavailable. Nothing was changed." }, { status: 502 });
    }
    if (error instanceof Error && (error.message.startsWith("Enter a public HTTPS") || error.message.startsWith("The website could not be opened"))) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Website analysis failed", error);
    return NextResponse.json({ error: "The website could not be analyzed. Nothing was changed." }, { status: 502 });
  }
}
