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
}).strict();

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

export const SearchAssistResultSchema = z.object({
  searchQuery: z.string().min(2).max(300),
  geography: z.string().max(200),
  fundingMin: z.number().nonnegative().nullable(),
  fundingMax: z.number().nonnegative().nullable(),
  deadlineDays: z.number().int().min(1).max(730).nullable(),
  categories: z.array(z.string().max(100)).max(12),
  funderTypes: z.array(z.enum(["federal", "state_local", "foundation", "corporate", "other"])).max(8),
  rationale: z.string().max(1200),
  uncertainties: z.array(z.string().max(300)).max(8),
}).strict();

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
    return { status: 503, error: "The AI provider rejected its server credential. Check AI_API_KEY in the local environment." };
  }
  if (status === 429) {
    return { status: 503, error: "The AI provider rate limit or usage quota has been reached. Check provider usage and billing, then try again later." };
  }
  if (status === 404) {
    return { status: 503, error: "The configured AI model or endpoint was not found. Check AI_MODEL and AI_API_URL." };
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
  ];
  return entries.filter(([, value]) => value.trim()).map(([label, value]) => `${label}: ${value}`);
}