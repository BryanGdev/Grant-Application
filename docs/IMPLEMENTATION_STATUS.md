# Implementation Status

## Implemented

- Standalone Next.js/TypeScript application, separate from the existing wellness app.
- Aurora PostgreSQL writer pool and configured Aurora reader pool using `pg`.
- OIDC JWT validation using remote JWKS, configured issuer, and audience.
- PostgreSQL schema and RLS migration without Supabase-specific database objects.
- Tenant-scoped membership validation, role-aware policy foundation, and workflow/database guards.
- Grants.gov public search adapter and authenticated search endpoint with source provenance and explicit failures.
- Responsive overview, grant discovery/review, opportunity pipeline, proposal editor, submission tracker, and funding calendar demo views.
- Public landing page with explicit no-auth demo entry to the current workspace; this access is temporary and must be replaced with real authentication before production use.
- Nonprofit organization profile editor with identity, mission/programs, service footprint/capacity, funding priorities, primary contact, completeness indicator, and live profile preview.
- Interactive UI behaviors: view navigation, search/filter, local proposal edits/version snapshots, review-request state, package-preparation state, receipt notes that do not confirm submission, sample CSV export, and calendar month navigation.
- Profile draft edits and preview are page-session only and are not written to Aurora.
- AI assist route supports profile-aware grant-search planning and proposal draft/revision suggestions using a server-configured OpenAI-compatible provider. Responses are schema-validated and displayed for human review before use.
- Deterministic workflow unit tests.
- Live Grants.gov search with detail loading (summary, applicant types, award range, deadline, cost sharing) and an explainable, deterministic fit score. Eligibility is reported separately from the score, a possible disqualifier is shown prominently, and off-topic listings are capped.
- Grant studio: requirement extraction from an announcement, coach Q&A, coverage tracking over required items, section-by-section drafting grounded in profile facts and coach answers, a letter-of-inquiry writer with tone selection, and DOCX export.
- Review board: independent reviewers in distinct roles (a federal compliance reviewer is added for Grants.gov listings), a chair that merges findings into a ranked consensus list showing who raised each issue, and one-click targeted revision. Reviewers are distributed across every configured provider.
- Provider abstraction (`src/lib/llm.ts`): an OpenAI-compatible adapter today; other vendors are added as one adapter each and are picked up automatically by the review board and workflows. Calls, tokens, and providers used are reported per request.
- Pipeline tracker: stages from prospect to decision, deadline list, CSV export, and stats with stated denominators. Moving to submitted, awarded, or a later decline requires recorded evidence; awards require the awarded amount; only evidence-backed awards count as funding.
- Profile readiness levels (Bronze to Platinum) based on completeness of self-reported fields; these are not verification.
- Business support: organization kind (nonprofit or business), business details (industry, stage, business model, annual revenue, funding types, check size, ownership/certification), business-aware eligibility rules, and business fields in AI context.
- Funding search for all organizations: paste a website URL to get AI profile suggestions from the public page (`POST /api/business/website`), then run web-research agents for grants, investors/funders, and similar funded companies (`POST /api/business/funding`). Cited pages are fetched and checked; grant eligibility uses the deterministic criteria engine; results can be added to the pipeline.
- `matching.ts` now matches its scoring test (confirmed eligibility lifts the score, uncertain or ineligible status reduces it).

## Demo or incomplete

- Dashboard metrics and grant cards are illustrative, not live opportunities.
- All metrics and application/proposal actions are local demo interactions; they do not persist to Aurora or represent live grant data.
- No sign-in/onboarding UI or user/tenant invitation workflow exists.
- Search results are not persisted to Aurora yet.
- AI assistance requires server-side provider configuration and `DEMO_AI_ENABLED=true`; AI-generated search terms currently apply only to illustrative records, not the live Grants.gov API.
- AI key is configured locally and the route reaches the provider. The provider returned HTTP 429 on the smoke test, indicating quota/rate-limit capacity must be checked before generation works.
- AI suggestion output remains in page state. No draft is auto-inserted, approved, certified, or submitted.
- Studio sessions, drafts, review results, and the pipeline are held in browser page state; they are lost on reload until the database is connected.
- The AI studio workflows (requirement extraction, coach, drafting, LOI, review board, revision) are covered by tests with scripted providers and have not yet been exercised against a funded live model. The review board only spans multiple models once more than one provider is configured.
- Live search covers Grants.gov only and returns up to 10 listings per query. Fit scoring uses keyword overlap, not semantic or learned ranking.
- Grants.gov publishes a synopsis, not the full announcement; users paste the full text for complete requirement extraction.
- The reader pool is configured but not used by current queries. Membership/authorization checks use the writer.
- The migration has not been applied to the user's Aurora cluster, and RLS has not been integration-tested there.

## Not implemented

- Retrieval/vector search, document storage/OCR, persistent editing/versioning, background workers, email/calendar, billing, super-admin controls, external submission, verified receipts, and award-status integration.
- Additional LLM adapters (Anthropic, Google, and others), multi-provider open-web grant discovery, email grant alerts and weekly digests, named prospect lists, and a public data API.
- Features that depend on proprietary or licensed data and are not available here: foundation profiles with 990 financials and key contacts, historical grants and competitive intelligence, IRS BMF, Pub 78, revocation and OFAC compliance checks, state, foundation, and international grant sources beyond Grants.gov, and licensed investor databases (Crunchbase, PitchBook, AngelList). Investor and similar-company results come from AI web research over public pages and are leads, not licensed records.
- Production migration runner, secret-manager integration, operational monitoring, backup/recovery verification, and CI/CD deployment.

## External setup needed

- Application database credentials stored locally or in a secret manager; do not use the RDS master account.
- Apply and review `db/migrations/001_initial.sql` using a separate migration/admin role. The runtime role must be non-owner, non-superuser, and have no `BYPASSRLS`.
- Configure an OIDC issuer, audience, and JWKS URL. Cognito can be used if token claims match these settings.
- Configure `AI_API_KEY`, optionally `AI_API_URL` and `AI_MODEL`, and explicitly set `DEMO_AI_ENABLED=true` for local demo testing. Do not expose the provider key in `NEXT_PUBLIC_*` variables.
- Public unauthenticated production AI calls are denied unless `AI_ALLOW_PUBLIC_DEMO=true`; do not enable that override without strict provider spend limits and abuse monitoring. Add authentication before production use.
- Set network rules so the app can reach Aurora over TLS and Aurora only accepts the app's security group.

## Accuracy and community funding

- **Criteria engine** (`src/lib/criteria.ts`): checks applicant type, geography, population focus, budget, years in operation and tax status against the listing text and the organization profile. Specific eligibility text outranks generic applicant-type lists. Opportunities the profile does not meet are hidden; only counts and reasons are shown. Unclear ones appear separately as "needs verification" with profile-gap prompts.
- **Community funder prospects** (`src/lib/funders.ts`): community foundations, United Ways and foundations from IRS 990 data via ProPublica, ranked local first. These are prospects, not open opportunities; guidelines are not known.
- **AI web research** (`src/lib/research.ts`, `src/lib/safe-fetch.ts`): the model only finds candidate pages. Eligibility is decided by code from the fetched page text; uncited, unreachable or mismatched pages are rejected. Fetching is SSRF-safe (https only, private IPs blocked, size cap). Not yet tested against a live model because the provider account has no funds.
- **Route**: `POST /api/grants/community` with `sources` of `funders` and/or `web`; per-source errors are returned in `errors`.
- **Business funding limitations**: investor and peer research uses AI web search plus page checks, not licensed databases. Check sizes, rounds, and amounts are AI-reported and need confirmation. Website profile extraction needs an AI provider and `DEMO_AI_ENABLED=true` for demo use. Keyword-based relevance, no Candid or Foundation Directory data, and pipeline/profile data is session-only.