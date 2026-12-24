import { z } from "zod";
import type { OrganizationContext } from "./ai-assist";
import { groupsIn } from "./criteria";
import { POPULATION_GROUPS, STATE_ABBREVIATIONS, statesIn } from "./profile-options";

const SEARCH = "https://projects.propublica.org/nonprofits/api/v2/search.json";
const ORG = "https://projects.propublica.org/nonprofits/api/v2/organizations";

const SearchResponse = z.object({
  organizations: z.array(z.object({
    ein: z.union([z.number(), z.string()]),
    name: z.string(),
    city: z.string().nullable().optional(),
    state: z.string().nullable().optional(),
    ntee_code: z.string().nullable().optional(),
  }).passthrough()).optional(),
}).passthrough();

const OrgResponse = z.object({
  organization: z.object({ asset_amount: z.number().nullable().optional(), revenue_amount: z.number().nullable().optional() }).passthrough().optional(),
  filings_with_data: z.array(z.object({ tax_prd_yr: z.number().nullable().optional(), totrevenue: z.number().nullable().optional(), totassetsend: z.number().nullable().optional(), pdf_url: z.string().nullable().optional() }).passthrough()).optional(),
}).passthrough();

export type FunderKind = "community_foundation" | "united_way" | "foundation" | "corporate";

export type FunderProspect = {
  ein: string;
  name: string;
  city: string;
  state: string;
  kind: FunderKind;
  ntee: string | null;
  scope: "local" | "state" | "national";
  matchedOn: string[];
  assets: number | null;
  revenue: number | null;
  taxYear: number | null;
  sourceUrl: string;
  filingUrl: string | null;
  website?: string | null;
  why?: string;
};

const stateCode = (state: string) => Object.entries(STATE_ABBREVIATIONS).find(([, name]) => name === state)?.[0];
const GRANTMAKER_NAME = /(community foundation|area foundation|united way|family foundation|charitable (?:foundation|trust)|community fund)/i;

export function classifyFunder(name: string, ntee: string | null | undefined): FunderKind | null {
  if (/united way/i.test(name)) return "united_way";
  if (/community foundation|area foundation|community fund/i.test(name) || ntee?.startsWith("T31")) return "community_foundation";
  if (ntee?.startsWith("T") || GRANTMAKER_NAME.test(name)) return "foundation";
  return null;
}

export function localTokens(profile: OrganizationContext): string[] {
  const states = new Set([...profile.states, ...statesIn(profile.geography)].map((state) => state.toLowerCase()));
  return [...new Set(`${profile.localAreas};${profile.geography}`.split(/[;,/]|\band\b/i)
    .map((part) => part.replace(/\b(county|counties|parish|city of|the)\b/gi, "").replace(/\(.*?\)/g, "").trim().toLowerCase())
    .filter((part) => part.length >= 4 && !states.has(part)))];
}

export function funderQueries(profile: OrganizationContext): string[] {
  const local = localTokens(profile).slice(0, 3).map((token) => `${token} foundation`);
  return ["community foundation", "united way", ...local];
}

type Cache = { at: number; value: unknown };
const cache = new Map<string, Cache>();
const TTL = 6 * 60 * 60 * 1000;

async function getJson(url: string, fetchImpl: typeof fetch): Promise<unknown> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const response = await fetchImpl(url, { headers: { accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`ProPublica returned HTTP ${response.status}`);
  const value = await response.json();
  cache.set(url, { at: Date.now(), value });
  return value;
}

export function clearFunderCache() {
  cache.clear();
}

export async function findFunderProspects(
  profile: OrganizationContext,
  options: { limit?: number } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<{ prospects: FunderProspect[]; hidden: number; statesSearched: string[] }> {
  const states = (profile.states.length ? profile.states : statesIn(profile.geography)).slice(0, 3);
  if (!states.length) return { prospects: [], hidden: 0, statesSearched: [] };

  const tokens = localTokens(profile);
  const found = new Map<string, FunderProspect>();
  const hiddenEins = new Set<string>();

  const jobs = states.flatMap((state) => {
    const code = stateCode(state);
    return code ? funderQueries(profile).map((query) => ({ state, code, query })) : [];
  });
  const batches = await Promise.allSettled(jobs.map(async ({ state, code, query }) => {
    const url = `${SEARCH}?q=${encodeURIComponent(query)}&state%5Bid%5D=${code}&c_code%5Bid%5D=3`;
    const parsed = SearchResponse.safeParse(await getJson(url, fetchImpl));
    return { state, rows: parsed.success ? parsed.data.organizations ?? [] : [] };
  }));

  const ours = new Set(profile.populationGroups);
  for (const batch of batches) {
    if (batch.status !== "fulfilled") continue;
    for (const row of batch.value.rows) {
      const ein = String(row.ein);
      if (found.has(ein) || hiddenEins.has(ein)) continue;
      const kind = classifyFunder(row.name, row.ntee_code);
      if (!kind) continue;
      const focus = groupsIn(row.name).filter((id) => POPULATION_GROUPS.some((group) => group.id === id));
      if (focus.length && ours.size && !focus.some((id) => ours.has(id))) { hiddenEins.add(ein); continue; }
      const place = `${row.name} ${row.city ?? ""}`.toLowerCase();
      const matchedOn = tokens.filter((token) => place.includes(token));
      found.set(ein, {
        ein, name: row.name, city: row.city ?? "", state: batch.value.state, kind, ntee: row.ntee_code ?? null,
        scope: matchedOn.length ? "local" : "state", matchedOn, assets: null, revenue: null, taxYear: null,
        sourceUrl: `https://projects.propublica.org/nonprofits/organizations/${ein}`, filingUrl: null,
      });
    }
  }

  const rank = (item: FunderProspect) => (item.scope === "local" ? 0 : 2) + (item.kind === "foundation" ? 1 : 0);
  const top = [...found.values()].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)).slice(0, options.limit ?? 12);

  await Promise.allSettled(top.map(async (item) => {
    const parsed = OrgResponse.safeParse(await getJson(`${ORG}/${item.ein}.json`, fetchImpl));
    if (!parsed.success) return;
    const filing = parsed.data.filings_with_data?.[0];
    item.assets = filing?.totassetsend ?? parsed.data.organization?.asset_amount ?? null;
    item.revenue = filing?.totrevenue ?? parsed.data.organization?.revenue_amount ?? null;
    item.taxYear = filing?.tax_prd_yr ?? null;
    item.filingUrl = filing?.pdf_url ?? null;
  }));

  return { prospects: top, hidden: hiddenEins.size, statesSearched: states };
}
