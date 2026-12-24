import { z } from "zod";

const OptionalText = z.string().trim().max(4000).optional().default("");

export const OrganizationContextSchema = z.object({
  legalName: OptionalText,
  operatingName: OptionalText,
  organizationType: OptionalText,
  taxStatus: OptionalText,
  mission: OptionalText,
  vision: OptionalText,
  programs: OptionalText,
  populations: OptionalText,
  geography: OptionalText,
  annualBudget: z.string().trim().max(40).optional().default(""),
  founded: z.string().trim().max(4).optional().default(""),
  employees: z.string().trim().max(40).optional().default(""),
  volunteers: z.string().trim().max(40).optional().default(""),
  fundingRange: OptionalText,
  fundingNeeds: z.array(z.string().trim().max(100)).max(20).optional().default([]),
  states: z.array(z.string().trim().max(40)).max(60).optional().default([]),
  localAreas: OptionalText,
  serviceScope: z.string().trim().max(20).optional().default(""),
  populationGroups: z.array(z.string().trim().max(30)).max(30).optional().default([]),
  faithBased: z.enum(["yes", "no", ""]).optional().default(""),
  entityKind: z.enum(["nonprofit", "business", ""]).optional().default(""),
  website: OptionalText,
  industry: OptionalText,
  businessStage: z.string().trim().max(40).optional().default(""),
  businessModel: OptionalText,
  annualRevenue: z.string().trim().max(40).optional().default(""),
  fundingTypes: z.array(z.string().trim().max(40)).max(12).optional().default([]),
  checkSize: OptionalText,
  ownership: z.array(z.string().trim().max(40)).max(10).optional().default([]),
}).strict();

export type EntityKindProfile = Pick<OrganizationContext, "entityKind" | "organizationType">;

// Profiles created before the entity-kind field existed are classified from their organization type.
export function isBusinessProfile(profile: EntityKindProfile): boolean {
  if (profile.entityKind === "business") return true;
  if (profile.entityKind === "nonprofit") return false;
  return /for[- ]profit|startup|start-up|small business|\bllc\b|corporation|\binc\b|company|social enterprise/i.test(profile.organizationType);
}

export const SearchAssistRequestSchema = z.object({
  action: z.literal("search"),
  query: z.string().trim().min(3).max(1000),
  profile: OrganizationContextSchema,
}).strict();

export const ProposalAssistRequestSchema = z.object({
  action: z.literal("proposal"),
  mode: z.enum(["draft", "revise"]),
  section: z.string().trim().min(2).max(120),
  currentDraft: z.string().max(12000).optional().default(""),
  instruction: z.string().trim().max(2000).optional().default(""),
  profile: OrganizationContextSchema,
}).strict();

export const AiAssistRequestSchema = z.discriminatedUnion("action", [SearchAssistRequestSchema, ProposalAssistRequestSchema]);

const clampNumber = (min: number, max: number) => (value: unknown) => {
  const n = typeof value === "string" ? Number(value.replace(/[$,\s]/g, "")) : value;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
};
const FUNDER_TYPES = ["federal", "state_local", "foundation", "corporate", "other"] as const;

// Models often return slightly off values (strings for numbers, extra fields, an unknown funder type); normalize instead of rejecting the plan.
export const SearchAssistResultSchema = z.object({
  searchQuery: z.string().trim().min(3).max(200),
  geography: z.preprocess((value) => (typeof value === "string" ? value.slice(0, 200) : ""), z.string()),
  fundingMin: z.preprocess(clampNumber(0, 1e10), z.number().nullable()),
  fundingMax: z.preprocess(clampNumber(0, 1e10), z.number().nullable()),
  deadlineDays: z.preprocess((value) => { const n = clampNumber(1, 730)(value); return n === null ? null : Math.round(n); }, z.number().int().nullable()),
  categories: z.preprocess((value) => (Array.isArray(value) ? value : []), z.array(z.string().trim().min(2).max(80)).max(12)),
  funderTypes: z.preprocess((value) => (Array.isArray(value) ? value.filter((v) => (FUNDER_TYPES as readonly unknown[]).includes(v)).slice(0, 8) : []), z.array(z.enum(FUNDER_TYPES))),
  rationale: z.preprocess((value) => (typeof value === "string" ? value.slice(0, 1200) : ""), z.string()),
  uncertainties: z.preprocess((value) => (Array.isArray(value) ? value.filter((v) => typeof v === "string").map((v: string) => v.slice(0, 300)).slice(0, 8) : []), z.array(z.string())),
});

export const ProposalAssistResultSchema = z.object({
  draft: z.string().min(1).max(12000),
  factReferences: z.array(z.string().max(120)).max(20),
  questions: z.array(z.string().max(300)).max(12),
  notes: z.array(z.string().max(300)).max(8),
}).strict();

export type OrganizationContext = z.infer<typeof OrganizationContextSchema>;
export type SearchAssistResult = z.infer<typeof SearchAssistResultSchema>;
export type ProposalAssistResult = z.infer<typeof ProposalAssistResultSchema>;

export function providerFailure(status: number): { status: number; error: string } {
  if (status === 401 || status === 403) {
    return { status: 503, error: "The AI provider rejected its server credential. Check AWS credentials/IAM and model access for Bedrock." };
  }
  if (status === 429) {
    return { status: 503, error: "The AI provider rate limit or usage quota has been reached. Check provider usage and billing, then try again later." };
  }
  if (status === 404) {
    return { status: 503, error: "The configured AI model or endpoint was not found. Check BEDROCK_MODEL_ID and model access in Bedrock." };
  }
  return { status: 502, error: "AI provider is temporarily unavailable. Your existing text has not been changed." };
}

export function organizationContextLines(profile: OrganizationContext): string[] {
  const entries: [string, string][] = [
    ["Legal name", profile.legalName],
    ["Operating name", profile.operatingName],
    ["Organization type (user-provided)", profile.organizationType],
    ["Tax status (user-provided, not verified)", profile.taxStatus],
    ["Mission (user-provided)", profile.mission],
    ["Vision (user-provided)", profile.vision],
    ["Programs/services (user-provided)", profile.programs],
    ["Populations served (user-provided)", profile.populations],
    ["Geography served (user-provided)", profile.geography],
    ["States served (user-provided)", profile.states.join(", ")],
    ["Counties, cities, or neighborhoods served (user-provided)", profile.localAreas],
    ["Service area scope (user-provided)", profile.serviceScope],
    ["Population groups served (user-provided)", profile.populationGroups.join(", ")],
    ["Faith-based organization (user-provided)", profile.faithBased],
    ["Year established (user-provided)", profile.founded],
    ["Annual operating budget (user-provided)", profile.annualBudget],
    ["Employees (user-provided)", profile.employees],
    ["Volunteers (user-provided)", profile.volunteers],
    ["Preferred funding range (user-provided)", profile.fundingRange],
    ["Funding needs (user-provided)", profile.fundingNeeds.join(", ")],
    ["Organization kind (user-provided)", profile.entityKind],
    ["Website (user-provided)", profile.website],
    ["Industry or sector (user-provided)", profile.industry],
    ["Business stage (user-provided)", profile.businessStage],
    ["Business model (user-provided)", profile.businessModel],
    ["Annual revenue (user-provided)", profile.annualRevenue],
    ["Funding types sought (user-provided)", profile.fundingTypes.join(", ")],
    ["Target check or grant size (user-provided)", profile.checkSize],
    ["Ownership or certification (user-provided)", profile.ownership.join(", ")],
  ];
  return entries.filter(([, value]) => value.trim()).map(([label, value]) => `${label}: ${value}`);
}