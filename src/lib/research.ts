import { z } from "zod";
import { organizationContextLines, type OrganizationContext } from "./ai-assist";
import { qualify, type Check, type Qualification } from "./criteria";
import { keyTerms } from "./fit";
import type { WebSearchProvider } from "./llm";
import { extractJson } from "./llm";
import type { PageFetcher } from "./safe-fetch";

export const CandidateSchema = z.object({
  name: z.string().trim().min(2).max(200),
  funder: z.string().trim().min(2).max(200),
  url: z.string().trim().max(600),
  type: z.enum(["grant", "community_fund", "donor_program", "corporate_giving", "scholarship", "other"]).catch("other"),
  summary: z.string().trim().max(500).default(""),
  deadline: z.string().trim().max(60).nullable().default(null),
});
const CandidatesSchema = z.object({ candidates: z.array(CandidateSchema).max(20) });

export type Candidate = z.infer<typeof CandidateSchema>;
export type VerifiedOpportunity = {
  name: string;
  funder: string;
  type: Candidate["type"];
  url: string;
  pageTitle: string;
  aiSummary: string;
  reportedDeadline: string | null;
  qualification: Qualification;
  evidence: Check[];
  relevance: "strong" | "weak" | "unknown";
  fetchedAt: string;
};
export type ResearchResult = {
  qualified: VerifiedOpportunity[];
  needsVerification: VerifiedOpportunity[];
  excluded: { count: number; reasons: Record<string, number> };
  rejected: { count: number; reasons: Record<string, number> };
  candidatesFound: number;
  providers: string[];
};

const GENERIC = new Set("foundation fund trust grant grants program programs community county charitable inc the of and for association organization".split(" "));
const CUES = /\b(eligib\w*|apply|applicants?|open to|must|only|limited to|restricted to|serv(?:e|es|ing)|located|based in|headquartered|residents?|nonprofit|non-profit|501\(c\)\(3\)|organizations? (?:that|which|located|serving)|annual (?:budget|revenue)|in operation)\b/i;

export function normalizeUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    return `${url.hostname.replace(/^www\./, "").toLowerCase()}${url.pathname.replace(/\/+$/, "")}`;
  } catch { return null; }
}

export function eligibilitySentences(pageText: string, limit = 3500): string {
  const picked: string[] = [];
  let size = 0;
  for (const sentence of pageText.split(/(?<=[.!?])\s+|\n+/)) {
    const clean = sentence.replace(/\s+/g, " ").trim();
    if (clean.length < 20 || clean.length > 400 || !CUES.test(clean)) continue;
    picked.push(clean);
    size += clean.length;
    if (size >= limit) break;
  }
  return picked.join("\n");
}

export function pageMentionsFunder(page: { text: string; title: string }, funder: string): boolean {
  const haystack = `${page.title} ${page.text}`.toLowerCase();
  if (haystack.includes(funder.toLowerCase())) return true;
  const tokens = funder.toLowerCase().match(/[a-z]{4,}/g)?.filter((word) => !GENERIC.has(word)) ?? [];
  return tokens.length > 0 && tokens.filter((token) => haystack.includes(token)).length / tokens.length >= 0.6;
}

export function isPastDeadline(text: string | null, now: Date): boolean {
  if (!text) return false;
  const parsed = Date.parse(text);
  if (!Number.isNaN(parsed)) return parsed < now.getTime() - 86_400_000;
  const years = [...text.matchAll(/\b(19|20)\d{2}\b/g)].map((match) => Number(match[0]));
  return years.length > 0 && Math.max(...years) < now.getFullYear();
}

function buildPrompt(profile: OrganizationContext, query: string, today: string) {
  const facts = organizationContextLines(profile).join("\n") || "No profile facts provided.";
  return {
    instructions: [
      `Today's date is ${today}. You research funding for a nonprofit that wants to RECEIVE money. Search the web for real funding sources that are open now or recur every year.`,
      "Never include a grant, program or deadline that has already passed or whose page is about a past year's cycle; if the current cycle is closed and the next one is not announced, skip it.",
      "Prioritize funding close to the organization: community foundations, local and regional foundations, united ways, giving circles, corporate giving programs with a local presence, and state or local grants. Also include national and federal programs that fit the stated focus.",
      "Only include a source if you found it on a real web page and can give the exact URL of the page that describes who may apply. Never guess a URL.",
      "Do not include sources that clearly restrict applicants by geography, population, organization type, or size in a way the organization does not meet.",
      "Reply with only one JSON object: {\"candidates\":[{\"name\":string,\"funder\":string,\"url\":string,\"type\":\"grant|community_fund|donor_program|corporate_giving|scholarship|other\",\"summary\":string,\"deadline\":string|null}]} with up to 15 candidates, using the exact deadline text from the page or null if rolling or unknown.",
    ].join(" "),
    prompt: `Organization facts:\n${facts}\n\nWhat the team is looking for: ${query}\n\nFind as many funding sources as you can that this organization could realistically apply to now.`,
  };
}

async function mapLimited<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const index = next++; out[index] = await task(items[index]); }
  }));
  return out;
}

const bump = (counts: Record<string, number>, key: string) => { counts[key] = (counts[key] ?? 0) + 1; };

export async function researchOpportunities(
  providers: WebSearchProvider[],
  profile: OrganizationContext,
  query: string,
  deps: { fetchPage: PageFetcher; now?: () => Date },
): Promise<ResearchResult> {
  const now = deps.now?.() ?? new Date();
  const { instructions, prompt } = buildPrompt(profile, query, now.toISOString().slice(0, 10));
  const cited = new Set<string>();
  // Providers whose citation lists are incomplete (Nova grounding) are still held to page-fetch and funder-name checks.
  const citationOptional = new Set<string>();
  const candidates = new Map<string, Candidate>();

  for (const provider of providers) {
    const result = await provider.search(instructions, prompt);
    for (const citation of result.citations) { const key = normalizeUrl(citation.url); if (key) cited.add(key); }
    const parsed = CandidatesSchema.safeParse(extractJson(result.text));
    if (!parsed.success) continue;
    for (const candidate of parsed.data.candidates) {
      const key = normalizeUrl(candidate.url);
      if (key && !candidates.has(key)) candidates.set(key, candidate);
      if (key && provider.requiresCitation === false) citationOptional.add(key);
    }
  }

  const rejected: Record<string, number> = {};
  const excluded: Record<string, number> = {};
  const qualified: VerifiedOpportunity[] = [];
  const needsVerification: VerifiedOpportunity[] = [];
  const mission = `${profile.mission} ${profile.programs}`.trim();
  const profileTerms = keyTerms(mission, 16);

  const entries = [...candidates.entries()].slice(0, 15);
  const checked = await mapLimited(entries, 4, async ([key, candidate]) => {
    if (isPastDeadline(candidate.deadline, now)) return { reject: "deadline passed" } as const;
    if (!cited.has(key) && !citationOptional.has(key)) return { reject: "source was not cited by the search" } as const;
    const page = await deps.fetchPage(candidate.url);
    if (!page) return { reject: "page could not be opened" } as const;
    if (!pageMentionsFunder(page, candidate.funder)) return { reject: "page does not mention the funder" } as const;
    const eligibilityText = eligibilitySentences(page.text);
    const qualification = qualify(profile, { title: `${candidate.name} ${page.title}`, funder: candidate.funder, eligibilityText, summary: "" }, deps.now?.());
    const haystack = new Set(keyTerms(`${page.title} ${page.text}`, 400));
    const matched = profileTerms.filter((term) => haystack.has(term));
    const relevance: VerifiedOpportunity["relevance"] = !profileTerms.length ? "unknown" : matched.length >= 2 ? "strong" : "weak";
    return { page, qualification, relevance, candidate } as const;
  });

  for (const item of checked) {
    if ("reject" in item) { bump(rejected, item.reject!); continue; }
    const { page, qualification, relevance, candidate } = item;
    if (qualification.status === "excluded") { bump(excluded, qualification.checks.find((check) => check.status === "unmet")?.kind ?? "eligibility"); continue; }
    if (relevance === "weak") { bump(excluded, "relevance"); continue; }
    const evidence = qualification.checks.filter((check) => check.status === "met" && check.quote);
    const entry: VerifiedOpportunity = {
      name: candidate.name, funder: candidate.funder, type: candidate.type, url: page.finalUrl, pageTitle: page.title,
      aiSummary: candidate.summary, reportedDeadline: candidate.deadline, qualification, evidence, relevance,
      fetchedAt: (deps.now?.() ?? new Date()).toISOString(),
    };
    const confirmed = qualification.status === "qualified" && evidence.length > 0 && relevance === "strong";
    (confirmed ? qualified : needsVerification).push(entry);
  }

  const sum = (counts: Record<string, number>) => Object.values(counts).reduce((total, value) => total + value, 0);
  return {
    qualified, needsVerification,
    excluded: { count: sum(excluded), reasons: excluded },
    rejected: { count: sum(rejected), reasons: rejected },
    candidatesFound: candidates.size,
    providers: providers.map((provider) => provider.label),
  };
}
