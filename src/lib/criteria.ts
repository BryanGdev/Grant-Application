import { isBusinessProfile, type OrganizationContext } from "./ai-assist";
import { POPULATION_GROUPS, scopeRank, statesIn, type PopulationGroupId } from "./profile-options";

export type CheckStatus = "met" | "unmet" | "unknown";
export type CheckKind = "applicant" | "geography" | "population" | "budget" | "age" | "tax";
export type Check = { kind: CheckKind; status: CheckStatus; requirement: string; detail: string; quote: string; needs?: "profile" | "listing" };
export type Qualification = { status: "qualified" | "needs_verification" | "excluded"; checks: Check[] };
export type CriteriaSource = { title: string; funder: string; eligibilityText: string; summary: string; applicantTypes?: string[] };

const DIMENSIONS: Record<string, PopulationGroupId[]> = {
  age: ["children", "youth", "young_adults", "seniors"],
  race: ["black", "hispanic", "native", "aapi", "immigrants"],
  gender: ["women_girls"],
  status: ["low_income", "rural", "homeless", "reentry", "survivors", "disabilities", "veterans", "lgbtq"],
};

const MUST = /\b(must|shall|required|requires?|only|limited to|restricted to|exclusively|eligible)\b/i;
const quote = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 240);
const sentences = (text: string) => text.split(/(?<=[.!?])\s+|\n+/).map((part) => part.trim()).filter(Boolean);
const segments = (text: string) => text.split(/;|\n|•/).map((part) => part.trim()).filter(Boolean);

export function groupsIn(text: string): PopulationGroupId[] {
  return POPULATION_GROUPS.filter((group) => group.pattern.test(text)).map((group) => group.id);
}

function money(raw: string, unit?: string): number | null {
  const value = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(value)) return null;
  const u = unit?.toLowerCase();
  return u === "million" || u === "m" ? value * 1_000_000 : u === "thousand" || u === "k" ? value * 1_000 : value;
}

const WORD_NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

function profileStates(profile: OrganizationContext): string[] {
  return [...new Set([...profile.states, ...statesIn(`${profile.geography} ${profile.localAreas}`)])];
}

const FLAGS: [string, RegExp][] = [
  ["government", /\b(units? of (?:local |general purpose )?government|state governments?|local governments?|county governments?|city or township governments?|municipalit\w+|townships?|public agenc\w+|government (?:agenc|entit)\w*)\b/i],
  ["tribal", /\b(tribes?|tribal|federally recognized)\b/i],
  ["higherEd", /\b(institutions? of higher education|universit\w+|colleges?|higher education)\b/i],
  ["school", /\b(school districts?|local education agenc\w+)\b/i],
  ["national", /\b(national (?:organizations?|nonprofits?|networks?|associations?|scope|reach)|nationwide)\b/i],
  ["statewide", /\bstate[- ]?wide\b/i],
  ["regional", /\b(regional|multi[- ]?state)\b/i],
  ["forProfit", /\b(for[- ]profit|small business\w*|businesses|corporations?|companies)\b/i],
  ["individual", /\bindividuals?\b/i],
  ["nonprofit", /(nonprofit|non-profit|501\(c\)|charitable|community[- ]based|faith[- ]based|civic organizations?)/i],
];

function flagStatus(flag: string, segment: string, profile: OrganizationContext, flags: string[]): { status: CheckStatus; why: string } {
  const type = profile.organizationType.toLowerCase();
  const business = isBusinessProfile(profile);
  const rank = scopeRank(profile.serviceScope);
  const needScope = (ok: boolean, label: string) => (!profile.serviceScope ? { status: "unknown" as const, why: `Your service scope is not set, so ${label} cannot be confirmed.` } : ok ? { status: "met" as const, why: `Your service scope satisfies ${label}.` } : { status: "unmet" as const, why: `This requires ${label}, but your service area is narrower.` });
  switch (flag) {
    case "government": return { status: "unmet", why: "Limited to government entities." };
    case "forProfit":
      if (business) return { status: "met", why: "For-profit businesses are eligible." };
      if (flags.includes("nonprofit")) return { status: "met", why: "Both for-profit and nonprofit organizations are listed as eligible." };
      return { status: "unmet", why: "Limited to for-profit businesses." };
    case "individual": return { status: "unmet", why: "Limited to individuals." };
    case "tribal": return !type ? { status: "unknown", why: "Organization type is not set." } : type.includes("tribal") ? { status: "met", why: "You are a tribal organization." } : { status: "unmet", why: "Limited to tribal organizations." };
    case "higherEd":
    case "school": return !type ? { status: "unknown", why: "Organization type is not set." } : type.includes("educational") ? { status: "met", why: "You are an educational institution." } : { status: "unmet", why: "Limited to educational institutions." };
    case "national": return needScope(rank >= 6, "national reach");
    case "statewide": return needScope(rank >= 5, "statewide reach");
    case "regional": return needScope(rank >= 4, "regional reach");
    default: {
      if (business) {
        if (flags.includes("forProfit")) return { status: "met", why: "Both for-profit and nonprofit organizations are listed as eligible." };
        return { status: "unmet", why: "Limited to nonprofit organizations." };
      }
      if (/\b(do|does) not have\b/i.test(segment)) return type ? { status: "met", why: "Nonprofits without 501(c)(3) status are eligible." } : { status: "unknown", why: "Organization type is not set." };
      const needs501 = /501\(c\)\(3\)/i.test(segment);
      if (profile.taxStatus === "Not tax-exempt") return needs501 ? { status: "unmet", why: "Requires 501(c)(3) status, but your profile says you are not tax-exempt." } : { status: "unknown", why: "Tax-exempt status is not confirmed." };
      if (needs501 && profile.taxStatus !== "Verified") return { status: "unknown", why: "Requires 501(c)(3) status; your tax-exempt status is not verified." };
      return { status: "met", why: "Nonprofit organizations are eligible." };
    }
  }
}

function applicantChecks(eligibilityText: string, profile: OrganizationContext): Check[] {
  const checks: Check[] = [];
  const alternatives: { text: string; status: CheckStatus; why: string }[] = [];
  for (const segment of segments(eligibilityText)) {
    const flags = FLAGS.filter(([, pattern]) => pattern.test(segment.replace(/,?\s*(?:other than|excluding|except)\s+[^;]*/gi, ""))).map(([flag]) => flag);
    if (!flags.length) continue;
    const results = flags.map((flag) => flagStatus(flag, segment, profile, flags));
    const status: CheckStatus = results.some((r) => r.status === "unmet") ? "unmet" : results.some((r) => r.status === "unknown") ? "unknown" : "met";
    const why = (results.find((r) => r.status === status) ?? results[0]).why;
    if (/\b(must|shall|required|only|exclusively)\b/i.test(segment)) {
      checks.push({ kind: "applicant", status, requirement: quote(segment), detail: why, quote: quote(segment) });
    } else alternatives.push({ text: segment, status, why });
  }
  if (alternatives.length) {
    const status: CheckStatus = alternatives.some((a) => a.status === "met") ? "met" : alternatives.some((a) => a.status === "unknown") ? "unknown" : "unmet";
    const decisive = alternatives.find((a) => a.status === status) ?? alternatives[0];
    checks.push({
      kind: "applicant", status,
      requirement: `Eligible applicants: ${alternatives.map((a) => a.text).join("; ")}`.slice(0, 280),
      detail: status === "unmet" ? "Your organization does not match any listed applicant category." : decisive.why,
      quote: quote(alternatives.map((a) => a.text).join("; ")),
    });
  }
  return checks;
}

// Specific eligibility text outranks the generic applicant-type checkboxes, which are often broader than the real rule.
function applicantRequirement(source: CriteriaSource, profile: OrganizationContext): Check[] {
  const specific = applicantChecks(source.eligibilityText, profile);
  if (specific.length) return specific;
  const listed = applicantChecks((source.applicantTypes ?? []).join("; "), profile);
  if (listed.length) return listed;
  return [{ kind: "applicant", status: "unknown", needs: "listing", requirement: "Applicant eligibility", detail: "The listing does not clearly state who may apply. Read the official guidelines.", quote: quote(source.eligibilityText || (source.applicantTypes ?? []).join("; ")) }];
}

function geographyChecks(source: CriteriaSource, profile: OrganizationContext): Check[] {
  const zones: { text: string; origin: string }[] = [
    { text: source.title, origin: "title" },
    { text: source.funder, origin: "funder" },
    ...sentences(source.eligibilityText).map((text) => ({ text, origin: "eligibility" })),
    ...sentences(source.summary).filter((text) => MUST.test(text) && /\b(located|based|headquartered|serv\w+|residents?|resid\w+|within|in the state|incorporated|operat\w+)\b/i.test(text)).map((text) => ({ text, origin: "summary" })),
  ];
  const required = new Map<string, string>();
  const counties = new Map<string, string>();
  for (const zone of zones) {
    for (const state of statesIn(zone.text)) if (!required.has(state)) required.set(state, zone.text);
    for (const match of zone.text.matchAll(/\b([A-Z][a-z]+(?: [A-Z][a-z]+)?) (?:County|Parish)\b/g)) counties.set(match[1], zone.text);
  }
  const checks: Check[] = [];
  const ours = profileStates(profile);
  if (required.size) {
    const names = [...required.keys()];
    const overlap = names.filter((state) => ours.includes(state));
    const status: CheckStatus = !ours.length ? "unknown" : overlap.length ? "met" : "unmet";
    checks.push({
      kind: "geography", status, requirement: `Limited to ${names.join(", ")}`,
      detail: status === "unknown" ? "Select the states you serve to confirm geographic eligibility." : status === "met" ? `You serve ${overlap.join(", ")}.` : `You do not serve ${names.join(" or ")}.`,
      quote: quote([...required.values()][0]),
    });
  }
  if (counties.size) {
    const areas = `${profile.localAreas} ${profile.geography}`.toLowerCase();
    const names = [...counties.keys()];
    const hit = names.filter((name) => areas.includes(name.toLowerCase()));
    const status: CheckStatus = hit.length ? "met" : profile.localAreas.trim() ? "unmet" : "unknown";
    checks.push({ kind: "geography", status, requirement: `Limited to ${names.map((name) => `${name} County`).join(", ")}`, detail: status === "met" ? "Your service area includes this county." : status === "unmet" ? "None of your listed counties or areas match." : "List the counties you serve to confirm.", quote: quote([...counties.values()][0]) });
  }
  return checks;
}

function populationChecks(source: CriteriaSource, profile: OrganizationContext): Check[] {
  const zones = [source.title, source.funder, ...segments(source.eligibilityText)].filter(Boolean);
  const checks: Check[] = [];
  const ours = new Set(profile.populationGroups);
  for (const zone of zones) {
    const found = groupsIn(zone);
    if (!found.length) continue;
    const dimensions = Object.entries(DIMENSIONS).map(([name, ids]) => ({ name, groups: found.filter((id) => ids.includes(id)) })).filter((entry) => entry.groups.length);
    for (const dimension of dimensions) {
      const labels = dimension.groups.map((id) => POPULATION_GROUPS.find((group) => group.id === id)?.label ?? id);
      const matched = dimension.groups.some((id) => ours.has(id));
      const status: CheckStatus = matched ? "met" : ours.size ? "unmet" : "unknown";
      checks.push({
        kind: "population", status, requirement: `Focused on: ${labels.join(" / ")}`,
        detail: status === "met" ? "You serve this group." : status === "unmet" ? "You have not selected this group as one you serve." : "Select the groups you serve to confirm.",
        quote: quote(zone),
      });
    }
  }
  const seen = new Set<string>();
  return checks.filter((check) => (seen.has(check.requirement) ? false : (seen.add(check.requirement), true)));
}

function budgetChecks(text: string, profile: OrganizationContext): Check[] {
  const checks: Check[] = [];
  const ours = Number((profile.annualBudget || profile.annualRevenue).replace(/[^0-9.]/g, "")) || null;
  for (const sentence of sentences(text)) {
    if (!/\b(annual|operating)\b[^.]{0,30}\b(budget|revenue|expenses?)\b/i.test(sentence)) continue;
    const min = sentence.match(/(?:at least|minimum of|no less than|more than|greater than|exceed\w*|over|above)\s+\$?\s*([\d,.]+)\s*(million|thousand|m|k)?\b/i);
    const max = sentence.match(/(?:less than|under|below|no more than|not exceed\w*|up to)\s+\$?\s*([\d,.]+)\s*(million|thousand|m|k)?\b/i);
    for (const [kind, hit] of [["min", min], ["max", max]] as const) {
      const limit = hit ? money(hit[1], hit[2]) : null;
      if (!limit) continue;
      const ok = ours === null ? null : kind === "min" ? ours >= limit : ours <= limit;
      checks.push({
        kind: "budget", status: ok === null ? "unknown" : ok ? "met" : "unmet",
        requirement: `Annual budget ${kind === "min" ? "at least" : "no more than"} $${limit.toLocaleString("en-US")}`,
        detail: ok === null ? "Enter your annual operating budget to confirm." : ok ? "Your budget is within the stated limit." : `Your budget of $${ours!.toLocaleString("en-US")} is outside the stated limit.`,
        quote: quote(sentence),
      });
    }
  }
  return checks;
}

function ageChecks(text: string, profile: OrganizationContext, today: Date): Check[] {
  const checks: Check[] = [];
  const founded = Number(profile.founded);
  for (const sentence of sentences(text)) {
    const match = sentence.match(/(?:at least|a minimum of|minimum of)\s+(\w+)\s+years?/i);
    if (!match || !/\b(in operation|operating|existence|incorporated|established|operated|history)\b/i.test(sentence)) continue;
    const years = WORD_NUMBERS[match[1].toLowerCase()] ?? Number(match[1]);
    if (!Number.isFinite(years) || years <= 0) continue;
    const ours = Number.isFinite(founded) && founded > 1800 ? today.getFullYear() - founded : null;
    checks.push({
      kind: "age", status: ours === null ? "unknown" : ours >= years ? "met" : "unmet", requirement: `In operation at least ${years} years`,
      detail: ours === null ? "Enter the year you were established to confirm." : ours >= years ? `You have operated about ${ours} years.` : `You have operated about ${ours} years.`,
      quote: quote(sentence),
    });
  }
  return checks;
}

export function qualify(profile: OrganizationContext, source: CriteriaSource, today = new Date()): Qualification {
  const restrictive = sentences(source.summary).filter((sentence) => MUST.test(sentence)).join(" ");
  const scan = `${source.eligibilityText} ${restrictive}`;
  const checks = [
    ...applicantRequirement(source, profile),
    ...geographyChecks(source, profile),
    ...populationChecks(source, profile),
    ...budgetChecks(scan, profile),
    ...ageChecks(scan, profile, today),
  ];
  const status = checks.some((check) => check.status === "unmet") ? "excluded" : checks.some((check) => check.status === "unknown") ? "needs_verification" : "qualified";
  return { status, checks };
}

const GAP_LABELS: Record<CheckKind, string> = { applicant: "organization or business type, service scope, and tax status", geography: "states and counties you serve", population: "groups you serve", budget: "annual budget or revenue", age: "year established", tax: "tax-exempt status or business registration" };

export function profileGaps(qualifications: Qualification[]): string[] {
  const kinds = new Set(qualifications.flatMap((item) => item.checks.filter((check) => check.status === "unknown" && check.needs !== "listing").map((check) => check.kind)));
  return [...kinds].map((kind) => GAP_LABELS[kind]);
}
