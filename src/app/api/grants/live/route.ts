import { NextResponse } from "next/server";
import { z } from "zod";
import { OrganizationContextSchema } from "@/lib/ai-assist";
import { demoGuard } from "@/lib/demo-guard";
import { profileGaps } from "@/lib/criteria";
import { scoreFit, keyTerms, type FitResult } from "@/lib/fit";
import { fetchGrantDetail, searchGrantsGov, type GrantDetail } from "@/lib/grants-gov";

const Request_ = z.object({
  keyword: z.string().trim().min(2).max(200),
  profile: OrganizationContextSchema,
  criteria: z.object({
    categories: z.array(z.string().trim().min(2).max(80)).max(15).default([]),
    fundingMin: z.number().nonnegative().nullable().default(null),
    fundingMax: z.number().nonnegative().nullable().default(null),
    deadlineDays: z.number().int().positive().max(3650).nullable().default(null),
  }).optional(),
}).strict();

const DETAIL_LIMIT = 45;
const PER_QUERY = 25;
const CONCURRENCY = 6;

async function mapLimited<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index]).then((value) => ({ status: "fulfilled" as const, value }), (reason) => ({ status: "rejected" as const, reason }));
    }
  }));
  return results;
}

function excludedReason(fit: FitResult): string {
  if (fit.daysToDeadline !== null && fit.daysToDeadline < 0) return "deadline passed";
  if (fit.eligibility !== "ineligible" && fit.relevance === "weak") return "not relevant to your programs";
  const unmet = fit.qualification.checks.find((check) => check.status === "unmet");
  return unmet ? ({ applicant: "applicant type or reach", geography: "location", population: "population focus", budget: "budget limits", age: "years in operation", tax: "tax status" } as const)[unmet.kind] : "eligibility";
}

export async function POST(request: Request) {
  const blocked = await demoGuard(request, { scope: "grants-live", permission: "grant_search", limit: 20 });
  if (blocked) return blocked;

  const body = Request_.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Enter a search phrase between 2 and 200 characters." }, { status: 400 });

  try {
    const criteria = body.data.criteria;
    const terms = [...new Set([body.data.keyword, ...keyTerms(body.data.keyword, 4), ...(criteria?.categories ?? []).slice(0, 4)])].slice(0, 8);
    const searches = await Promise.allSettled(terms.map((term) => searchGrantsGov(term, { rows: PER_QUERY })));
    const failedSearchTerms = terms.filter((_, index) => searches[index].status === "rejected");
    const seen = new Set<string>();
    const hits = searches.flatMap((search) => (search.status === "fulfilled" ? search.value : [])).filter((hit) => {
      if (seen.has(hit.id)) return false;
      seen.add(hit.id);
      return true;
    }).slice(0, DETAIL_LIMIT);
    if (!hits.length && searches.every((search) => search.status === "rejected")) throw new Error("all Grants.gov searches failed");
    const settled = await mapLimited(hits, CONCURRENCY, (hit) => fetchGrantDetail(hit.id));
    const details = settled.flatMap((item) => (item.status === "fulfilled" ? [item.value] : []));
    const unavailable = hits.length - details.length;
    const scored = details.map((detail: GrantDetail) => ({ detail, fit: scoreFit(body.data.profile, detail) }));

    const hidden: Record<string, number> = {};
    const visible = scored.filter(({ fit, detail }) => {
      const expired = fit.daysToDeadline !== null && fit.daysToDeadline < 0;
      const outsideWindow = criteria?.deadlineDays != null && fit.daysToDeadline !== null && fit.daysToDeadline > criteria.deadlineDays;
      const { awardCeiling, awardFloor } = detail;
      const outsideFunding = (criteria?.fundingMin != null && awardCeiling !== null && awardCeiling > 0 && awardCeiling < criteria.fundingMin)
        || (criteria?.fundingMax != null && awardFloor !== null && awardFloor > criteria.fundingMax);
      if (outsideWindow || outsideFunding) {
        const reason = outsideWindow ? "outside your deadline window" : "outside your funding range";
        hidden[reason] = (hidden[reason] ?? 0) + 1;
        return false;
      }
      if (!expired && fit.eligibility !== "ineligible" && fit.relevance !== "weak") return true;
      const reason = excludedReason(fit);
      hidden[reason] = (hidden[reason] ?? 0) + 1;
      return false;
    }).sort((a, b) => b.fit.score - a.fit.score);

    const qualified = visible.filter(({ fit }) => fit.eligibility === "eligible" && fit.relevance === "strong");
    const needsVerification = visible.filter(({ fit }) => !(fit.eligibility === "eligible" && fit.relevance === "strong"));
    return NextResponse.json({
      qualified,
      needsVerification,
      excluded: { count: scored.length - visible.length, reasons: hidden },
      profileGaps: profileGaps(needsVerification.map(({ fit }) => fit.qualification)),
      searched: hits.length,
      provenance: { source: "Grants.gov", retrievedAt: new Date().toISOString(), query: body.data.keyword, searchTerms: terms, failedSearchTerms, scoring: "Eligibility is checked against the listing's stated requirements and your profile; opportunities you do not qualify for are hidden." },
      notice: [
        failedSearchTerms.length ? `${failedSearchTerms.length} Grants.gov keyword search(es) failed; results may be incomplete.` : "",
        unavailable > 0 ? `${unavailable} listing(s) could not be loaded and are not shown. This is not a statement that they do not exist.` : "",
      ].filter(Boolean).join(" ") || null,
    });
  } catch (error) {
    console.error("Grants.gov live search failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Grants.gov could not be reached. No results were assumed; try again shortly." }, { status: 502 });
  }
}
