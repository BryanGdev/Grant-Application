# Goodgrant Project Notes

- This app is separate from the parent wellness product. Work only inside `grant-platform/` for grant-platform changes.
- Stack: Next.js App Router, React, TypeScript, Tailwind CSS, Supabase PostgreSQL/Auth, Zod, Vitest.
- Tenant-owned rows must use `tenant_id`; preserve database RLS and tenant-consistent foreign keys. Never authorize using a tenant ID supplied by the browser.
- Keep eligibility distinct from match score. Unknown eligibility must not be presented as confirmed eligibility.
- AI may prepare or recommend; authorized humans control opportunity approval, final proposal approval, financial commitments, and submission.
- Never mark an application submitted or awarded without supporting evidence. Do not mix illustrative demo records with live source results.
- Do not expose service-role keys or secrets in client code. Use `.env.example` placeholders only.
- Run `npm test`, `npm run lint`, and `npm run build` in this directory after relevant changes.
- Check `docs/IMPLEMENTATION_STATUS.md` before describing integrations as implemented.
