# Goodgrant

Standalone grant-operations application for nonprofit teams. It is separate from the wellness app in the parent workspace.

## Current status

Implemented: responsive discovery/review workbench and nonprofit profile editor; clearly labeled demo data; deterministic workflow rules; Aurora PostgreSQL foundation; OIDC/JWKS verification; Grants.gov adapter; and server-side AI assistance contracts for search planning and proposal draft/revision suggestions.

Demo only: dashboard metrics, opportunity cards, profile values, and proposal work are browser/session state. AI results are suggestions and must be reviewed before insertion. Search-plan criteria currently filter only illustrative records. Public landing access has no authentication; this is temporary and not suitable for production.

Not implemented: login/sign-up UI, invitations, persisted profile/proposal records, document/OCR, background jobs/notifications, super-admin console, submission integrations, award verification, and deployment monitoring.

## Aurora connection

The supplied cluster endpoints are configured in `.env.example`:

- Writer: `database-1.cluster-c2rge8g2gkkx.us-east-1.rds.amazonaws.com`
- Reader: `database-1.cluster-ro-c2rge8g2gkkx.us-east-1.rds.amazonaws.com`
- Database: `postgres`
- Port: `5432`

The active transaction pool uses the writer. A reader pool is available for future read-heavy/reporting operations, but no current query routes to it. Credentials are placeholders only; no password was provided or stored.

## Setup

Prerequisites: Node.js 20.9+, npm, Aurora PostgreSQL with TLS enabled, and an OIDC provider. Amazon Cognito User Pools are one compatible OIDC option; database and identity credentials are separate.

1. Copy `.env.example` to `.env.local`; fill in the application DB username/password and OIDC issuer, audience, and JWKS URL. URL-encode special characters in the connection-string password. Never commit `.env.local` or expose database credentials to browser code.
2. Create a dedicated least-privilege app DB role and database. Do not use the Aurora master user from the application. Keep Aurora private and allow inbound 5432 only from the app's security group.
3. Run `db/migrations/001_initial.sql` using a separate migration/admin identity. The runtime app role must not own tables, be a superuser, or have `BYPASSRLS`; table owners and superusers bypass PostgreSQL RLS. Review and grant only the needed table/function privileges for the runtime role.
4. Configure OIDC to issue JWTs with the expected issuer, audience, and stable subject claim. Clients send `Authorization: Bearer <access-token>` and `X-Tenant-Id: <tenant-uuid>` to the API. The server verifies the token and checks active membership from the writer; tenant ID alone never grants access.
5. Install and start:

   ```powershell
   npm install
   npm run dev
   ```

6. Open `http://localhost:3000`. The sample screen is demo-only. Run `npm test`, `npm run lint`, and `npm run build` for local checks.

## AI assistance setup

- Set `AI_API_KEY` in server-only `.env.local`; never use a `NEXT_PUBLIC_` prefix for provider credentials.
- Optionally set `AI_API_URL` for an OpenAI-compatible chat-completions endpoint and `AI_MODEL` for the chosen model.
- For local demo testing, set `DEMO_AI_ENABLED=true`. It is disabled by default. AI calls are bounded and rate-limited in-process; production deployments need a shared rate limiter and provider spend controls.
- Production rejects public unauthenticated AI calls by default. `AI_ALLOW_PUBLIC_DEMO=true` is an explicit unsafe override for controlled demos only; do not enable it for a public deployment without strict quotas and abuse protections.
- The search planner sends organization identity/type, mission, programs, populations, geography, budget/capacity, and funding preferences. It does not send contact name, email, or phone. The proposal assistant sends the same allowlisted org context plus the active section and draft text.
- Outputs are structured, validated, and presented as suggestions with fact references, uncertainty questions, and caveats. They are never automatically approved, certified, or submitted.

For deployment, prefer AWS Secrets Manager or an equivalent secret store. Use Aurora TLS certificate verification and restrict network access to the app security group.

## Security and limitations

- Organization-owned rows carry `tenant_id`; RLS policies check transaction-scoped user/tenant context and active membership.
- `src/lib/db.ts` uses transaction-local PostgreSQL settings so pooled connections do not retain request context.
- OIDC is verified using remote JWKS with issuer and audience checks. Aurora provides a database, not sign-in; an identity service is still required.
- The migration is a starting schema and has not been applied or integration-tested against this cluster. Verify SQL and privileges on the target Aurora PostgreSQL version before production use.
- Grants.gov is the only implemented source. Its public `search2` API adapter preserves source IDs and official links. Failures are errors, never interpreted as proof that no grants exist.
- Displayed foundation opportunities are illustrative and are not live listings. No AI, document storage/OCR, email, billing, submission API/portal automation, or private award status integration is connected.
- Tax IDs should not be stored until a production encryption/key-management approach is implemented.

## Architecture

- Next.js App Router, React, TypeScript, Tailwind CSS.
- Aurora PostgreSQL through node-postgres (`pg`); schema in `db/migrations/001_initial.sql`.
- OIDC token verification in `src/lib/auth.ts`; writer/reader pools and tenant transactions in `src/lib/db.ts`.
- Grants.gov adapter in `src/lib/grants-gov.ts`; API route at `src/app/api/grants/search/route.ts`.
- `src/lib/matching.ts` and `src/lib/workflow.ts` keep eligibility, authorization, proposal transitions, and evidence requirements deterministic.
