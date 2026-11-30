import { z } from "zod";

export type ChatMessage = { role: "system" | "user"; content: string };
export type LlmUsage = { inputTokens: number; outputTokens: number };
export type LlmRequest = { messages: ChatMessage[]; json: boolean; temperature?: number };
export type LlmResponse = { text: string; usage?: LlmUsage };

export interface LlmProvider {
  readonly id: string;
  readonly label: string;
  complete(request: LlmRequest): Promise<LlmResponse>;
}

export class LlmError extends Error {
  constructor(message: string, readonly kind: "provider" | "invalid_output", readonly httpStatus?: number) {
    super(message);
    this.name = "LlmError";
  }
}

export class UsageTracker {
  calls = 0;
  inputTokens = 0;
  outputTokens = 0;
  readonly providers = new Set<string>();

  add(providerId: string, usage?: LlmUsage) {
    this.calls += 1;
    this.providers.add(providerId);
    this.inputTokens += usage?.inputTokens ?? 0;
    this.outputTokens += usage?.outputTokens ?? 0;
  }

  summary() {
    return { calls: this.calls, inputTokens: this.inputTokens, outputTokens: this.outputTokens, providers: [...this.providers] };
  }
}

const OpenAiCompatibleResponse = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })).min(1),
  usage: z.object({ prompt_tokens: z.number().optional(), completion_tokens: z.number().optional() }).optional(),
});

export function openAiCompatibleProvider(
  config: { id: string; label: string; apiKey: string; url: string; model: string },
  fetchImpl: typeof fetch = fetch,
): LlmProvider {
  return {
    id: config.id,
    label: config.label,
    async complete(request) {
      let response: Response;
      try {
        response = await fetchImpl(config.url, {
          method: "POST",
          headers: { authorization: `Bearer ${config.apiKey}`, "content-type": "application/json" },
          body: JSON.stringify({
            model: config.model,
            temperature: request.temperature ?? 0.2,
            ...(request.json ? { response_format: { type: "json_object" } } : {}),
            messages: request.messages,
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(60_000),
        });
      } catch {
        throw new LlmError(`${config.label} is unreachable`, "provider");
      }
      if (!response.ok) throw new LlmError(`${config.label} request failed`, "provider", response.status);
      const parsed = OpenAiCompatibleResponse.safeParse(await response.json().catch(() => null));
      const text = parsed.success ? parsed.data.choices[0].message.content : null;
      if (!parsed.success || !text) throw new LlmError(`${config.label} returned an unsupported response`, "provider", 502);
      return { text, usage: { inputTokens: parsed.data.usage?.prompt_tokens ?? 0, outputTokens: parsed.data.usage?.completion_tokens ?? 0 } };
    },
  };
}

// Providers are discovered from the environment; other vendors register here with their own adapter.
export function configuredProviders(env: Record<string, string | undefined> = process.env): LlmProvider[] {
  const providers: LlmProvider[] = [];
  if (env.AI_API_KEY) {
    providers.push(openAiCompatibleProvider({
      id: "openai",
      label: "OpenAI",
      apiKey: env.AI_API_KEY,
      url: env.AI_API_URL ?? "https://api.openai.com/v1/chat/completions",
      model: env.AI_MODEL ?? "gpt-4o-mini",
    }));
  }
  return providers;
}

export type WebCitation = { url: string; title: string };
export type WebSearchResult = { text: string; citations: WebCitation[]; usage?: LlmUsage };

// A provider that can browse the web and cite sources; other vendors add their own implementation.
export interface WebSearchProvider {
  readonly id: string;
  readonly label: string;
  search(instructions: string, prompt: string): Promise<WebSearchResult>;
}

const ResponsesApi = z.object({
  output: z.array(z.object({
    type: z.string(),
    content: z.array(z.object({
      type: z.string(),
      text: z.string().optional(),
      annotations: z.array(z.object({ type: z.string(), url: z.string().optional(), title: z.string().optional() }).passthrough()).optional(),
    }).passthrough()).optional(),
  }).passthrough()),
  usage: z.object({ input_tokens: z.number().optional(), output_tokens: z.number().optional() }).optional(),
}).passthrough();

export function openAiWebSearch(
  config: { id: string; label: string; apiKey: string; url: string; model: string; tool: string },
  fetchImpl: typeof fetch = fetch,
): WebSearchProvider {
  return {
    id: config.id,
    label: config.label,
    async search(instructions, prompt) {
      let response: Response;
      try {
        response = await fetchImpl(config.url, {
          method: "POST",
          headers: { authorization: `Bearer ${config.apiKey}`, "content-type": "application/json" },
          body: JSON.stringify({ model: config.model, tools: [{ type: config.tool }], instructions, input: prompt }),
          cache: "no-store",
          signal: AbortSignal.timeout(90_000),
        });
      } catch {
        throw new LlmError(`${config.label} is unreachable`, "provider");
      }
      if (!response.ok) throw new LlmError(`${config.label} web search failed`, "provider", response.status);
      const parsed = ResponsesApi.safeParse(await response.json().catch(() => null));
      if (!parsed.success) throw new LlmError(`${config.label} returned an unsupported response`, "provider", 502);
      const parts = parsed.data.output.filter((item) => item.type === "message").flatMap((item) => item.content ?? []);
      const text = parts.filter((part) => part.type === "output_text").map((part) => part.text ?? "").join("\n");
      const citations = parts.flatMap((part) => part.annotations ?? []).flatMap((note) => (note.type === "url_citation" && note.url ? [{ url: note.url, title: note.title ?? "" }] : []));
      if (!text) throw new LlmError(`${config.label} returned no text`, "invalid_output");
      return { text, citations, usage: { inputTokens: parsed.data.usage?.input_tokens ?? 0, outputTokens: parsed.data.usage?.output_tokens ?? 0 } };
    },
  };
}

export function configuredWebSearch(env: Record<string, string | undefined> = process.env): WebSearchProvider[] {
  if (!env.AI_API_KEY || env.AI_WEB_SEARCH === "false") return [];
  return [openAiWebSearch({
    id: "openai",
    label: "OpenAI",
    apiKey: env.AI_API_KEY,
    url: env.AI_RESPONSES_URL ?? "https://api.openai.com/v1/responses",
    model: env.AI_WEB_MODEL ?? env.AI_MODEL ?? "gpt-4o-mini",
    tool: env.AI_WEB_SEARCH_TOOL ?? "web_search",
  })];
}

export function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return undefined;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return undefined; }
}

function parseJsonLoose(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { return JSON.parse(trimmed); } catch { return undefined; }
}

export async function completeJson<T>(
  provider: LlmProvider,
  messages: ChatMessage[],
  schema: z.ZodType<T>,
  tracker?: UsageTracker,
): Promise<T> {
  let attempt = messages;
  for (let tries = 0; tries < 2; tries += 1) {
    const response = await provider.complete({ messages: attempt, json: true });
    tracker?.add(provider.id, response.usage);
    const value = parseJsonLoose(response.text);
    const checked = value === undefined ? null : schema.safeParse(value);
    if (checked?.success) return checked.data;
    attempt = [...messages, { role: "user", content: "Your previous reply was not valid JSON for the required schema. Reply again with only the valid JSON object." }];
  }
  throw new LlmError("The model returned output that did not match the required format.", "invalid_output");
}
