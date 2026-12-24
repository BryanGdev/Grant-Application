create extension if not exists pgcrypto;

create table app_users (
  id text primary key,
  email text,
  created_at timestamptz not null default now()
);

create table tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  status text not null default 'active' check (status in ('active','suspended','deactivated')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table tenant_memberships (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id text not null references app_users(id) on delete cascade,
  role text not null check (role in ('owner','admin','executive_director','grant_manager','grant_writer','program_manager','finance_officer','viewer')),
  status text not null default 'active' check (status in ('active','inactive','invited')),
  created_at timestamptz not null default now(),
  unique (tenant_id, user_id)
);
create index tenant_memberships_user_active on tenant_memberships(user_id, status, tenant_id);

create table organization_profiles (
  tenant_id uuid primary key references tenants(id) on delete cascade,
  legal_name text,
  mission text,
  website text,
  tax_status text not null default 'unknown' check (tax_status in ('verified','user_provided','unknown')),
  service_regions text[] not null default '{}',
  annual_budget numeric(14,2),
  target_funding_min numeric(14,2),
  target_funding_max numeric(14,2),
  profile_facts jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

create table grant_opportunities (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  source_id text not null,
  source_url text not null,
  title text not null,
  funder text not null,
  summary text not null default '',
  details jsonb not null default '{}',
  deadline timestamptz,
  first_seen_at timestamptz not null default now(),
  last_verified_at timestamptz,
  status text not null default 'open' check (status in ('open','closed','stale','withdrawn')),
  unique (source, source_id)
);
create index grant_opportunities_deadline on grant_opportunities(deadline) where status = 'open';

create table opportunity_reviews (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  opportunity_id uuid not null references grant_opportunities(id),
  match_score integer not null check (match_score between 0 and 100),
  eligibility text not null check (eligibility in ('eligible','potentially_eligible','ineligible','needs_verification')),
  rationale jsonb not null default '{}',
  decision text not null default 'pending' check (decision in ('pending','approved','rejected','saved')),
  decision_by text references app_users(id),
  decision_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, opportunity_id),
  unique (tenant_id, id)
);

create table grant_projects (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  opportunity_review_id uuid not null,
  title text not null,
  status text not null default 'requirements_gathering',
  created_by text not null references app_users(id),
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, opportunity_review_id) references opportunity_reviews(tenant_id, id)
);

create table proposals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  project_id uuid not null,
  status text not null default 'draft' check (status in ('draft','internal_review','revisions_requested','approved_for_submission','submission_prepared','submitted','submission_confirmed','awarded','declined')),
  current_version integer not null default 1,
  approved_version integer,
  created_by text not null references app_users(id),
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, project_id) references grant_projects(tenant_id, id) on delete cascade
);

create table proposal_versions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  proposal_id uuid not null,
  version integer not null,
  content jsonb not null default '{}',
  verified_fact_refs jsonb not null default '[]',
  unresolved_questions jsonb not null default '[]',
  created_by text not null references app_users(id),
  created_at timestamptz not null default now(),
  unique (proposal_id, version),
  foreign key (tenant_id, proposal_id) references proposals(tenant_id, id) on delete cascade
);

create table proposal_approvals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  proposal_id uuid not null,
  version integer not null,
  approver_id text not null references app_users(id),
  decision text not null check (decision in ('approved','revisions_requested')),
  comments text,
  created_at timestamptz not null default now(),
  foreign key (tenant_id, proposal_id) references proposals(tenant_id, id) on delete cascade
);

create table submission_records (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  proposal_id uuid not null,
  approved_version integer not null,
  status text not null default 'prepared' check (status in ('prepared','submitted','confirmation_pending','confirmed','failed')),
  submitted_at timestamptz,
  submission_evidence text,
  confirmation_evidence text,
  external_application_id text,
  idempotency_key uuid not null default gen_random_uuid() unique,
  created_by text not null references app_users(id),
  created_at timestamptz not null default now(),
  check (status not in ('submitted','confirmed') or (submitted_at is not null and submission_evidence is not null)),
  check (status <> 'confirmed' or confirmation_evidence is not null),
  foreign key (tenant_id, proposal_id) references proposals(tenant_id, id) on delete cascade
);

create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  actor_id text references app_users(id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_logs_tenant_time on audit_logs(tenant_id, created_at desc);

create function app_user_id() returns text
language sql stable as $$ select nullif(current_setting('app.user_id', true), '') $$;

create function app_tenant_id() returns uuid
language sql stable as $$ select nullif(current_setting('app.tenant_id', true), '')::uuid $$;

create function is_tenant_member(target_tenant uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $$
  select exists (select 1 from public.tenant_memberships m where m.tenant_id = target_tenant and m.user_id = public.app_user_id() and m.status = 'active')
$$;

create function has_tenant_role(target_tenant uuid, allowed text[]) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $$
  select exists (select 1 from public.tenant_memberships m where m.tenant_id = target_tenant and m.user_id = public.app_user_id() and m.status = 'active' and m.role = any(allowed))
$$;

create function create_organization(organization_name text, organization_slug text) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare new_tenant_id uuid;
begin
  if public.app_user_id() is null then raise exception 'Authenticated application user required'; end if;
  insert into public.app_users (id) values (public.app_user_id()) on conflict (id) do nothing;
  insert into public.tenants (name, slug) values (organization_name, organization_slug) returning id into new_tenant_id;
  insert into public.tenant_memberships (tenant_id, user_id, role) values (new_tenant_id, public.app_user_id(), 'owner');
  insert into public.organization_profiles (tenant_id, legal_name) values (new_tenant_id, organization_name);
  return new_tenant_id;
end;
$$;

create function guard_proposal_update() returns trigger
language plpgsql set search_path = pg_catalog, public as $$
begin
  if new.tenant_id <> old.tenant_id or new.project_id <> old.project_id then raise exception 'Proposal ownership cannot be changed'; end if;
  if new.current_version < old.current_version or new.current_version > old.current_version + 1 then raise exception 'Proposal versions must increase one at a time'; end if;
  if new.current_version = old.current_version + 1 then new.status := 'draft'; new.approved_version := null; end if;
  if new.status is distinct from old.status and new.current_version = old.current_version then
    if not ((old.status in ('draft','revisions_requested') and new.status = 'internal_review') or (old.status = 'internal_review' and new.status in ('revisions_requested','approved_for_submission')) or (old.status = 'approved_for_submission' and new.status = 'submission_prepared')) then raise exception 'Invalid proposal workflow transition'; end if;
    if new.status = 'approved_for_submission' and (new.approved_version is distinct from old.current_version or not public.has_tenant_role(old.tenant_id, array['owner','admin','executive_director'])) then raise exception 'Executive approval of the current version is required'; end if;
    if new.status = 'submission_prepared' and not public.has_tenant_role(old.tenant_id, array['owner','admin','executive_director','grant_manager']) then raise exception 'Authorized grant manager required'; end if;
  end if;
  return new;
end;
$$;
create trigger proposals_guard_update before update on proposals for each row execute function guard_proposal_update();

create function guard_project_insert() returns trigger
language plpgsql set search_path = pg_catalog, public as $$
begin
  if not exists (select 1 from public.opportunity_reviews r where r.id = new.opportunity_review_id and r.tenant_id = new.tenant_id and r.decision = 'approved') then raise exception 'Human-approved opportunity required'; end if;
  return new;
end;
$$;
create trigger grant_projects_guard_insert before insert on grant_projects for each row execute function guard_project_insert();

create function guard_submission_record() returns trigger
language plpgsql set search_path = pg_catalog, public as $$
declare proposal_row public.proposals%rowtype;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'prepared' then raise exception 'Submission record must start prepared'; end if;
    select * into proposal_row from public.proposals where id = new.proposal_id and tenant_id = new.tenant_id;
    if not found or proposal_row.status <> 'submission_prepared' or proposal_row.approved_version <> new.approved_version then raise exception 'Package requires approved current proposal version'; end if;
  else
    if new.tenant_id <> old.tenant_id or new.proposal_id <> old.proposal_id or new.approved_version <> old.approved_version then raise exception 'Submission identity cannot change'; end if;
    if new.status is distinct from old.status and not ((old.status = 'prepared' and new.status in ('submitted','failed')) or (old.status = 'submitted' and new.status in ('confirmation_pending','confirmed','failed')) or (old.status = 'confirmation_pending' and new.status in ('confirmed','failed'))) then raise exception 'Invalid submission status transition'; end if;
  end if;
  if new.status in ('submitted','confirmed') and (new.submitted_at is null or new.submission_evidence is null) then raise exception 'Submission timestamp and evidence required'; end if;
  if new.status = 'confirmed' and new.confirmation_evidence is null then raise exception 'Confirmation evidence required'; end if;
  return new;
end;
$$;
create trigger submissions_guard_write before insert or update on submission_records for each row execute function guard_submission_record();

alter table tenants enable row level security;
alter table tenant_memberships enable row level security;
alter table organization_profiles enable row level security;
alter table grant_opportunities enable row level security;
alter table opportunity_reviews enable row level security;
alter table grant_projects enable row level security;
alter table proposals enable row level security;
alter table proposal_versions enable row level security;
alter table proposal_approvals enable row level security;
alter table submission_records enable row level security;
alter table audit_logs enable row level security;

create policy tenant_select on tenants for select using (is_tenant_member(id));
create policy tenant_update on tenants for update using (has_tenant_role(id, array['owner','admin'])) with check (has_tenant_role(id, array['owner','admin']));
create policy memberships_select on tenant_memberships for select using (is_tenant_member(tenant_id));
create policy profiles_select on organization_profiles for select using (is_tenant_member(tenant_id));
create policy profiles_update on organization_profiles for update using (has_tenant_role(tenant_id, array['owner','admin','executive_director','grant_manager','finance_officer'])) with check (has_tenant_role(tenant_id, array['owner','admin','executive_director','grant_manager','finance_officer']));
create policy opportunities_select on grant_opportunities for select using (app_user_id() is not null);
create policy reviews_select on opportunity_reviews for select using (tenant_id = app_tenant_id() and is_tenant_member(tenant_id));
create policy reviews_insert on opportunity_reviews for insert with check (tenant_id = app_tenant_id() and is_tenant_member(tenant_id) and decision = 'pending' and decision_by is null);
create policy reviews_update on opportunity_reviews for update using (tenant_id = app_tenant_id() and has_tenant_role(tenant_id, array['owner','admin','executive_director','grant_manager'])) with check (tenant_id = app_tenant_id() and has_tenant_role(tenant_id, array['owner','admin','executive_director','grant_manager']));
create policy projects_all on grant_projects for all using (tenant_id = app_tenant_id() and is_tenant_member(tenant_id)) with check (tenant_id = app_tenant_id() and has_tenant_role(tenant_id, array['owner','admin','executive_director','grant_manager','grant_writer','program_manager']));
create policy proposals_select on proposals for select using (tenant_id = app_tenant_id() and is_tenant_member(tenant_id));
create policy proposals_insert on proposals for insert with check (tenant_id = app_tenant_id() and has_tenant_role(tenant_id, array['owner','admin','executive_director','grant_manager','grant_writer']) and status = 'draft' and approved_version is null);
create policy proposals_update on proposals for update using (tenant_id = app_tenant_id() and has_tenant_role(tenant_id, array['owner','admin','executive_director','grant_manager','grant_writer'])) with check (tenant_id = app_tenant_id() and has_tenant_role(tenant_id, array['owner','admin','executive_director','grant_manager','grant_writer']));
create policy versions_all on proposal_versions for all using (tenant_id = app_tenant_id() and is_tenant_member(tenant_id)) with check (tenant_id = app_tenant_id() and has_tenant_role(tenant_id, array['owner','admin','executive_director','grant_manager','grant_writer']));
create policy approvals_select on proposal_approvals for select using (tenant_id = app_tenant_id() and is_tenant_member(tenant_id));
create policy approvals_insert on proposal_approvals for insert with check (tenant_id = app_tenant_id() and approver_id = app_user_id() and has_tenant_role(tenant_id, array['owner','admin','executive_director']));
create policy submissions_select on submission_records for select using (tenant_id = app_tenant_id() and is_tenant_member(tenant_id));
create policy submissions_insert on submission_records for insert with check (tenant_id = app_tenant_id() and has_tenant_role(tenant_id, array['owner','admin','executive_director','grant_manager']));
create policy submissions_update on submission_records for update using (tenant_id = app_tenant_id() and has_tenant_role(tenant_id, array['owner','admin','executive_director','grant_manager'])) with check (tenant_id = app_tenant_id() and has_tenant_role(tenant_id, array['owner','admin','executive_director','grant_manager']));
create policy audits_select on audit_logs for select using (tenant_id = app_tenant_id() and has_tenant_role(tenant_id, array['owner','admin']));
create policy audits_insert on audit_logs for insert with check (tenant_id = app_tenant_id() and actor_id = app_user_id() and is_tenant_member(tenant_id));

revoke all on function create_organization(text,text) from public;