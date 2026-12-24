import { NextResponse } from "next/server";
import { z } from "zod";
import { OrganizationContextSchema } from "@/lib/ai-assist";
import { demoGuard } from "@/lib/demo-guard";
import { profileGaps } from "@/lib/criteria";
import { scoreFit, type FitResult } from "@/lib/fit";
import { fetchGrantDetail, searchGrantsGov, type GrantDetail } from "@/lib/grants-gov";

const Request_ = z.object({
  keyword: z.string().trim().min(2).max(200),
  profile: OrganizationContextSchema,
}).strict();

const DETAIL_LIMIT = 24;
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
  const blocked = demoGuard(request, { scope: "grants-live", limit: 20 });
  if (blocked) return blocked;

  const body = Request_.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Enter a search phrase between 2 and 200 characters." }, { status: 400 });

  try {
    const hits = await searchGrantsGov(body.data.keyword, { rows: DETAIL_LIMIT });
    const settled = await mapLimited(hits, CONCURRENCY, (hit) => fetchGrantDetail(hit.id));
    const details = settled.flatMap((item) => (item.status === "fulfilled" ? [item.value] : []));
    const unavailable = hits.length - details.length;
    const scored = details.map((detail: GrantDetail) => ({ detail, fit: scoreFit(body.data.profile, detail) }));

    const hidden: Record<string, number> = {};
    const visible = scored.filter(({ fit }) => {
      const expired = fit.daysToDeadline !== null && fit.daysToDeadline < 0;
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
      provenance: { source: "Grants.gov", retrievedAt: new Date().toISOString(), query: body.data.keyword, scoring: "Eligibility is checked against the listing's stated requirements and your profile; opportunities you do not qualify for are hidden." },
      notice: unavailable > 0 ? `${unavailable} listing(s) could not be loaded and are not shown. This is not a statement that they do not exist.` : null,
    });
  } catch (error) {
    console.error("Grants.gov live search failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Grants.gov could not be reached. No results were assumed; try again shortly." }, { status: 502 });
  }
}
