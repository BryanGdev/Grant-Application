import { z } from "zod";

const check = z.object({
  kind: z.enum(["applicant", "geography", "population", "budget", "age", "tax"]),
  status: z.enum(["met", "unmet", "unknown"]), requirement: z.string(), detail: z.string(), quote: z.string(),
  needs: z.enum(["profile", "listing"]).optional(),
});
const qualification = z.object({ status: z.enum(["qualified", "needs_verification", "excluded"]), checks: z.array(check) });
const counts = z.object({ count: z.number(), reasons: z.record(z.string(), z.number()) });
export const GrantDetailSchema = z.object({
  id: z.string(), number: z.string(), title: z.string(), funder: z.string(), deadline: z.string().nullable(),
  openDate: z.string().nullable(), status: z.string(), assistanceListings: z.array(z.string()), sourceUrl: z.string(),
  source: z.literal("Grants.gov"), summary: z.string(), eligibilityText: z.string(), applicantTypes: z.array(z.string()),
  fundingInstruments: z.array(z.string()), categories: z.array(z.string()), awardFloor: z.number().nullable(),
  awardCeiling: z.number().nullable(), numberOfAwards: z.number().nullable(), costSharing: z.boolean().nullable(),
  contactEmail: z.string().nullable(), guidelinesUrl: z.string().nullable(),
});
const fit = z.object({
  score: z.number(), eligibility: z.enum(["eligible", "potentially_eligible", "needs_verification", "ineligible"]),
  eligibilityReasons: z.array(z.string()), disqualifiers: z.array(z.string()), missing: z.array(z.string()),
  evidence: z.array(z.string()), components: z.array(z.object({ key: z.string(), label: z.string(), weight: z.number(), score: z.number(), note: z.string() })),
  daysToDeadline: z.number().nullable(), qualification, relevance: z.enum(["strong", "weak", "unknown"]),
});
const grant = z.object({ detail: GrantDetailSchema, fit });
const prospect = z.object({
  ein: z.string(), name: z.string(), city: z.string(), state: z.string(),
  kind: z.enum(["community_foundation", "united_way", "foundation", "corporate"]),
  ntee: z.string().nullable(), scope: z.enum(["local", "state", "national"]), matchedOn: z.array(z.string()),
  assets: z.number().nullable(), revenue: z.number().nullable(), taxYear: z.number().nullable(), sourceUrl: z.string(),
  filingUrl: z.string().nullable(), website: z.string().nullable().optional(), why: z.string().optional(),
});
const opportunity = z.object({
  name: z.string(), funder: z.string(), type: z.enum(["grant", "community_fund", "donor_program", "corporate_giving", "scholarship", "other"]),
  url: z.string(), pageTitle: z.string(), aiSummary: z.string(), reportedDeadline: z.string().nullable(),
  qualification, evidence: z.array(check), relevance: z.enum(["strong", "weak", "unknown"]), fetchedAt: z.string(),
});
const analysis = z.object({
  ein: z.string(), likelihood: z.enum(["high", "medium", "low", "unknown"]), score: z.number(),
  reasoning: z.string(), granteeAlignment: z.string(), approach: z.string(), concerns: z.array(z.string()),
  checks: z.array(z.object({ label: z.string(), status: z.enum(["met", "unmet", "unknown"]), note: z.string() })),
  acceptsUnsolicited: z.enum(["yes", "no", "invite_only", "unknown"]), applicationProcess: z.string().nullable(),
  focusAreas: z.array(z.string()), typicalGrant: z.string().nullable(), nextDeadline: z.string().nullable(),
  website: z.string().nullable(), guidelinesUrl: z.string().nullable(), contactUrl: z.string().nullable(),
  grantees: z.array(z.object({ name: z.string(), purpose: z.string().nullable(), sourceUrl: z.string().nullable() })),
  contacts: z.array(z.object({ name: z.string(), title: z.string().nullable(), email: z.string().nullable(), phone: z.string().nullable(), sourceUrl: z.string().nullable(), verified: z.boolean() })),
  pagesChecked: z.number(), analyzedAt: z.string(),
});

export const SavedSearchSchema = z.object({
  keyword: z.string().min(3).max(200), communityQuery: z.string().max(300),
  criteria: z.object({ categories: z.array(z.string()), geography: z.string().nullable(), fundingMin: z.number().nullable(), fundingMax: z.number().nullable(), deadlineDays: z.number().nullable() }).nullable(),
  sources: z.object({ grants: z.boolean(), funders: z.boolean(), web: z.boolean() }),
  grants: z.object({ qualified: z.array(grant), needsVerification: z.array(grant), excluded: counts, profileGaps: z.array(z.string()), searched: z.number(), notice: z.string().nullable(), provenance: z.object({ retrievedAt: z.string(), searchTerms: z.array(z.string()).max(8).optional(), failedSearchTerms: z.array(z.string()).max(8).optional() }) }).nullable(),
  community: z.object({
    funders: z.object({ prospects: z.array(prospect), hidden: z.number(), statesSearched: z.array(z.string()) }).optional(),
    web: z.object({ qualified: z.array(opportunity), needsVerification: z.array(opportunity), excluded: counts, rejected: counts, candidatesFound: z.number(), providers: z.array(z.string()) }).optional(),
    errors: z.object({ funders: z.string().optional(), web: z.string().optional() }), retrievedAt: z.string(),
  }).nullable(),
  errors: z.array(z.string()),
  analyses: z.record(z.string(), z.discriminatedUnion("status", [
    z.object({ status: z.literal("done"), analysis }),
    z.object({ status: z.literal("error"), message: z.string() }),
  ])),
}).strict();
export type SavedSearch = z.infer<typeof SavedSearchSchema>;
