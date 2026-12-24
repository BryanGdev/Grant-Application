import { z } from "zod";

const SEARCH_URL = "https://api.grants.gov/v1/api/search2";
const DETAIL_URL = "https://api.grants.gov/v1/api/fetchOpportunity";

const SearchResponse = z.object({
  errorcode: z.number().optional(),
  data: z.object({
    hitCount: z.number().optional(),
    oppHits: z.array(z.object({
      id: z.union([z.string(), z.number()]).optional(),
      number: z.string().optional(),
      title: z.string().optional(),
      agency: z.string().optional(),
      agencyCode: z.string().optional(),
      openDate: z.string().optional(),
      closeDate: z.string().optional(),
      oppStatus: z.string().optional(),
      cfdaList: z.array(z.string()).optional(),
    })).optional(),
  }).optional(),
}).passthrough();

const described = z.array(z.object({ description: z.string().optional() }).passthrough()).optional().nullable();

const DetailResponse = z.object({
  errorcode: z.number().optional(),
  data: z.object({
    opportunityNumber: z.string().optional(),
    opportunityTitle: z.string().optional(),
    synopsis: z.object({
      agencyName: z.string().optional().nullable(),
      agencyContactEmail: z.string().optional().nullable(),
      synopsisDesc: z.string().optional().nullable(),
      applicantEligibilityDesc: z.string().optional().nullable(),
      responseDate: z.string().optional().nullable(),
      responseDateStr: z.string().optional().nullable(),
      postingDate: z.string().optional().nullable(),
      postingDateStr: z.string().optional().nullable(),
      costSharing: z.boolean().optional().nullable(),
      numberOfAwards: z.union([z.string(), z.number()]).optional().nullable(),
      awardCeiling: z.union([z.string(), z.number()]).optional().nullable(),
      awardFloor: z.union([z.string(), z.number()]).optional().nullable(),
      fundingDescLinkUrl: z.string().optional().nullable(),
      applicantTypes: described,
      fundingInstruments: described,
      fundingActivityCategories: described,
    }).passthrough().optional().nullable(),
  }).optional(),
}).passthrough();

export type GrantsGovOpportunity = {
  id: string;
  number: string;
  title: string;
  funder: string;
  deadline: string | null;
  openDate: string | null;
  status: string;
  assistanceListings: string[];
  sourceUrl: string;
  source: "Grants.gov";
};

export type GrantDetail = GrantsGovOpportunity & {
  summary: string;
  eligibilityText: string;
  applicantTypes: string[];
  fundingInstruments: string[];
  categories: string[];
  awardFloor: number | null;
  awardCeiling: number | null;
  numberOfAwards: number | null;
  costSharing: boolean | null;
  contactEmail: string | null;
  guidelinesUrl: string | null;
};

export function parseUsDate(value?: string | null): string | null {
  const match = value?.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!match) return null;
  const [, month, day, year] = match;
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// The detail endpoint reports dates as "2026-11-16-00-00-00" or "Nov 16, 2026 12:00:00 AM EST".
export function parseDetailDate(compact?: string | null, long?: string | null): string | null {
  const iso = compact?.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const text = long?.trim().match(/^([A-Za-z]{3})[a-z]*\s+(\d{1,2}),\s*(\d{4})/);
  const month = text ? MONTHS.indexOf(text[1].toLowerCase()) : -1;
  if (!text || month < 0) return parseUsDate(long);
  return `${text[3]}-${String(month + 1).padStart(2, "0")}-${text[2].padStart(2, "0")}`;
}

export function stripHtml(value: string): string {
  return value
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h\d)>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

function numberOrNull(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value.replace(/[$,]/g, "")) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function sourceUrl(id: string) {
  return `https://www.grants.gov/search-results-detail/${encodeURIComponent(id)}`;
}

async function postJson(url: string, body: unknown, fetchImpl: typeof fetch): Promise<unknown> {
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Grants.gov returned HTTP ${response.status}`);
  return response.json();
}

export async function searchGrantsGov(
  keyword: string,
  options: { rows?: number; statuses?: string } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<GrantsGovOpportunity[]> {
  const endpoint = process.env.GRANTS_GOV_API_URL ?? SEARCH_URL;
  const raw = await postJson(endpoint, { keyword, oppStatuses: options.statuses ?? "forecasted|posted", rows: options.rows ?? 25 }, fetchImpl);
  const parsed = SearchResponse.safeParse(raw);
  if (!parsed.success || (parsed.data.errorcode ?? 0) !== 0) throw new Error("Grants.gov returned an unexpected response format");
  return (parsed.data.data?.oppHits ?? []).flatMap((hit) => {
    const id = String(hit.id ?? "");
    if (!id || !hit.title) return [];
    return [{
      id,
      number: hit.number ?? id,
      title: hit.title,
      funder: hit.agency?.trim() || hit.agencyCode || "U.S. Government",
      deadline: parseUsDate(hit.closeDate),
      openDate: parseUsDate(hit.openDate),
      status: hit.oppStatus ?? "unknown",
      assistanceListings: hit.cfdaList ?? [],
      sourceUrl: sourceUrl(id),
      source: "Grants.gov" as const,
    }];
  });
}

export async function fetchGrantDetail(id: string, fetchImpl: typeof fetch = fetch): Promise<GrantDetail> {
  if (!/^\d{1,12}$/.test(id)) throw new Error("Invalid opportunity identifier");
  const raw = await postJson(DETAIL_URL, { opportunityId: Number(id) }, fetchImpl);
  const parsed = DetailResponse.safeParse(raw);
  const data = parsed.success && (parsed.data.errorcode ?? 0) === 0 ? parsed.data.data : undefined;
  if (!data?.opportunityTitle) throw new Error("Grants.gov returned an unexpected response format");
  const synopsis = data.synopsis ?? {};
  const descriptions = (items?: { description?: string }[] | null) => (items ?? []).flatMap((item) => (item.description ? [item.description] : []));
  return {
    id,
    number: data.opportunityNumber ?? id,
    title: data.opportunityTitle,
    funder: synopsis.agencyName?.trim() || "U.S. Government",
    deadline: parseDetailDate(synopsis.responseDateStr, synopsis.responseDate),
    openDate: parseDetailDate(synopsis.postingDateStr, synopsis.postingDate),
    status: "posted",
    assistanceListings: [],
    sourceUrl: sourceUrl(id),
    source: "Grants.gov",
    summary: stripHtml(synopsis.synopsisDesc ?? ""),
    eligibilityText: stripHtml(synopsis.applicantEligibilityDesc ?? ""),
    applicantTypes: descriptions(synopsis.applicantTypes),
    fundingInstruments: descriptions(synopsis.fundingInstruments),
    categories: descriptions(synopsis.fundingActivityCategories),
    awardFloor: numberOrNull(synopsis.awardFloor),
    awardCeiling: numberOrNull(synopsis.awardCeiling),
    numberOfAwards: numberOrNull(synopsis.numberOfAwards),
    costSharing: synopsis.costSharing ?? null,
    contactEmail: synopsis.agencyContactEmail ?? null,
    guidelinesUrl: synopsis.fundingDescLinkUrl ?? null,
  };
}