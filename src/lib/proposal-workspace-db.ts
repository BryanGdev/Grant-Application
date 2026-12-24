import type { PoolClient } from "pg";
import { ensureSchema } from "./accounts";
import { getPool } from "./db";
import type { ProposalWorkspaceDraft } from "./proposal-workspace";
import type { SavedSearch } from "./saved-search";
import { PipelineSchema } from "./pipeline";

const SCHEMA = `
create table if not exists acct_proposal_workspaces (
  tenant_id uuid primary key references acct_organizations(id) on delete cascade,
  draft jsonb not null,
  version integer not null check (version > 0),
  updated_at timestamptz not null default now()
);
create table if not exists acct_saved_proposals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references acct_organizations(id) on delete cascade,
  draft jsonb not null,
  created_at timestamptz not null default now()
);
create table if not exists acct_saved_searches (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references acct_organizations(id) on delete cascade,
  search jsonb not null,
  created_at timestamptz not null default now()
);
create table if not exists acct_opportunity_pipelines (
  tenant_id uuid primary key references acct_organizations(id) on delete cascade,
  items jsonb not null,
  version integer not null check (version > 0),
  updated_at timestamptz not null default now()
);
create table if not exists acct_raisely_connections (
  tenant_id uuid primary key references acct_organizations(id) on delete cascade,
  credential jsonb not null,
  raisely_organization_id text not null,
  updated_at timestamptz not null default now()
);
create table if not exists acct_awards (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references acct_organizations(id) on delete cascade,
  title text not null,
  funder text not null,
  amount_cents bigint not null check (amount_cents > 0),
  award_date date not null,
  evidence text not null check (length(trim(evidence)) > 0),
  recorded_by uuid not null,
  actor_id uuid not null,
  created_at timestamptz not null default now(),
  unique (tenant_id, id)
);
create table if not exists acct_award_expenses (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  award_id uuid not null,
  expense_date date not null,
  description text not null,
  category text not null,
  amount_cents bigint not null check (amount_cents > 0),
  receipt_reference text not null,
  void_reason text,
  recorded_by uuid not null,
  actor_id uuid not null,
  voided_by uuid,
  voided_actor_id uuid,
  voided_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (tenant_id, award_id) references acct_awards(tenant_id, id)
);
alter table acct_awards add column if not exists recorded_by uuid;
alter table acct_awards add column if not exists actor_id uuid;
alter table acct_award_expenses add column if not exists recorded_by uuid;
alter table acct_award_expenses add column if not exists actor_id uuid;
alter table acct_award_expenses add column if not exists voided_by uuid;
alter table acct_award_expenses add column if not exists voided_actor_id uuid;
alter table acct_award_expenses add column if not exists voided_at timestamptz;
alter table acct_proposal_workspaces enable row level security;
alter table acct_proposal_workspaces force row level security;
alter table acct_saved_proposals enable row level security;
alter table acct_saved_proposals force row level security;
alter table acct_saved_searches enable row level security;
alter table acct_saved_searches force row level security;
alter table acct_opportunity_pipelines enable row level security;
alter table acct_opportunity_pipelines force row level security;
alter table acct_raisely_connections enable row level security;
alter table acct_raisely_connections force row level security;
alter table acct_awards enable row level security;
alter table acct_awards force row level security;
alter table acct_award_expenses enable row level security;
alter table acct_award_expenses force row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = current_schema() and tablename = 'acct_proposal_workspaces' and policyname = 'workspace_tenant') then
    create policy workspace_tenant on acct_proposal_workspaces
      using (tenant_id = nullif(current_setting('app.workspace_tenant_id', true), '')::uuid)
      with check (tenant_id = nullif(current_setting('app.workspace_tenant_id', true), '')::uuid);
  end if;
  if not exists (select 1 from pg_policies where schemaname = current_schema() and tablename = 'acct_saved_proposals' and policyname = 'saved_proposals_tenant') then
    create policy saved_proposals_tenant on acct_saved_proposals
      using (tenant_id = nullif(current_setting('app.workspace_tenant_id', true), '')::uuid)
      with check (tenant_id = nullif(current_setting('app.workspace_tenant_id', true), '')::uuid);
  end if;
  if not exists (select 1 from pg_policies where schemaname = current_schema() and tablename = 'acct_saved_searches' and policyname = 'saved_searches_tenant') then
    create policy saved_searches_tenant on acct_saved_searches
      using (tenant_id = nullif(current_setting('app.workspace_tenant_id', true), '')::uuid)
      with check (tenant_id = nullif(current_setting('app.workspace_tenant_id', true), '')::uuid);
  end if;
  if not exists (select 1 from pg_policies where schemaname = current_schema() and tablename = 'acct_opportunity_pipelines' and policyname = 'pipeline_tenant') then
    create policy pipeline_tenant on acct_opportunity_pipelines
      using (tenant_id = nullif(current_setting('app.workspace_tenant_id', true), '')::uuid)
      with check (tenant_id = nullif(current_setting('app.workspace_tenant_id', true), '')::uuid);
  end if;
  if not exists (select 1 from pg_policies where schemaname = current_schema() and tablename = 'acct_raisely_connections' and policyname = 'raisely_tenant') then
    create policy raisely_tenant on acct_raisely_connections
      using (tenant_id = nullif(current_setting('app.workspace_tenant_id', true), '')::uuid)
      with check (tenant_id = nullif(current_setting('app.workspace_tenant_id', true), '')::uuid);
  end if;
  if not exists (select 1 from pg_policies where schemaname = current_schema() and tablename = 'acct_awards' and policyname = 'awards_tenant') then
    create policy awards_tenant on acct_awards
      using (tenant_id = nullif(current_setting('app.workspace_tenant_id', true), '')::uuid)
      with check (tenant_id = nullif(current_setting('app.workspace_tenant_id', true), '')::uuid);
  end if;
  if not exists (select 1 from pg_policies where schemaname = current_schema() and tablename = 'acct_award_expenses' and policyname = 'award_expenses_tenant') then
    create policy award_expenses_tenant on acct_award_expenses
      using (tenant_id = nullif(current_setting('app.workspace_tenant_id', true), '')::uuid)
      with check (tenant_id = nullif(current_setting('app.workspace_tenant_id', true), '')::uuid);
  end if;
end; $$;
`;

let schemaReady: Promise<void> | undefined;

async function ensureWorkspaceSchema() {
  schemaReady ??= (async () => {
    await ensureSchema();
    const client = await getPool().connect();
    try {
      await client.query("select pg_advisory_lock(727002)");
      try {
        await client.query(SCHEMA);
      } finally {
        await client.query("select pg_advisory_unlock(727002)");
      }
    } finally {
      client.release();
    }
  })().catch((error) => {
    schemaReady = undefined;
    throw error;
  });
  return schemaReady;
}

export async function withWorkspace<T>(tenantId: string, run: (client: PoolClient) => Promise<T>): Promise<T> {
  await ensureWorkspaceSchema();
  const client = await getPool().connect();
  let transactionOpen = false;
  try {
    await client.query("begin");
    transactionOpen = true;
    await client.query("select set_config('app.workspace_tenant_id', $1, true)", [tenantId]);
    const value = await run(client);
    await client.query("commit");
    transactionOpen = false;
    return value;
  } catch (error) {
    if (transactionOpen) await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

export async function loadProposalWorkspace(tenantId: string): Promise<{ draft: ProposalWorkspaceDraft; version: number } | null> {
  return withWorkspace(tenantId, async (client) => {
    const result = await client.query<{ draft: ProposalWorkspaceDraft; version: number }>(
      "select draft, version from acct_proposal_workspaces where tenant_id = $1", [tenantId],
    );
    return result.rows[0] ?? null;
  });
}

export async function saveProposalWorkspace(tenantId: string, draft: ProposalWorkspaceDraft, expectedVersion: number): Promise<number | null> {
  return withWorkspace(tenantId, async (client) => {
    const result = expectedVersion === 0
      ? await client.query<{ version: number }>(
        "insert into acct_proposal_workspaces (tenant_id, draft, version) values ($1, $2, 1) on conflict (tenant_id) do nothing returning version",
        [tenantId, JSON.stringify(draft)],
      )
      : await client.query<{ version: number }>(
        "update acct_proposal_workspaces set draft = $2, version = version + 1, updated_at = now() where tenant_id = $1 and version = $3 returning version",
        [tenantId, JSON.stringify(draft), expectedVersion],
      );
    return result.rows[0]?.version ?? null;
  });
}

export async function listSavedProposals(tenantId: string, opportunityId?: string) {
  return withWorkspace(tenantId, async (client) => {
    const result = opportunityId
      ? await client.query<{ id: string; draft: ProposalWorkspaceDraft; created_at: Date }>(
        "select id, draft, created_at from acct_saved_proposals where tenant_id = $1 and draft->>'opportunityId' = $2 order by created_at desc limit 200", [tenantId, opportunityId],
      )
      : await client.query<{ id: string; draft: ProposalWorkspaceDraft; created_at: Date }>(
        "select id, draft, created_at from acct_saved_proposals where tenant_id = $1 order by created_at desc limit 200", [tenantId],
      );
    return result.rows;
  });
}

export async function createSavedProposal(tenantId: string, draft: ProposalWorkspaceDraft) {
  return withWorkspace(tenantId, async (client) => {
    if (draft.opportunityId) {
      const pipeline = await client.query<{ items: unknown }>(
        "select items from acct_opportunity_pipelines where tenant_id = $1 for share", [tenantId],
      );
      if (!pipeline.rows[0] || !PipelineSchema.parse(pipeline.rows[0].items).some((item) => item.id === draft.opportunityId)) {
        throw new ProposalOpportunityError("The selected opportunity is no longer in your organization's pipeline.");
      }
    }
    const result = await client.query<{ id: string; created_at: Date }>(
      "insert into acct_saved_proposals (tenant_id, draft) values ($1, $2) returning id, created_at", [tenantId, JSON.stringify(draft)],
    );
    return result.rows[0];
  });
}

export class ProposalOpportunityError extends Error {}

export async function listSavedSearches(tenantId: string) {
  return withWorkspace(tenantId, async (client) => {
    const result = await client.query<{ id: string; keyword: string; created_at: Date }>(
      "select id, search->>'keyword' as keyword, created_at from acct_saved_searches where tenant_id = $1 order by created_at desc limit 100", [tenantId],
    );
    return result.rows;
  });
}

export async function loadSavedSearch(tenantId: string, id: string): Promise<SavedSearch | null> {
  return withWorkspace(tenantId, async (client) => {
    const result = await client.query<{ search: SavedSearch }>(
      "select search from acct_saved_searches where tenant_id = $1 and id = $2", [tenantId, id],
    );
    return result.rows[0]?.search ?? null;
  });
}

export async function createSavedSearch(tenantId: string, search: SavedSearch) {
  return withWorkspace(tenantId, async (client) => {
    const result = await client.query<{ id: string; created_at: Date }>(
      "insert into acct_saved_searches (tenant_id, search) values ($1, $2) returning id, created_at", [tenantId, JSON.stringify(search)],
    );
    return result.rows[0];
  });
}
