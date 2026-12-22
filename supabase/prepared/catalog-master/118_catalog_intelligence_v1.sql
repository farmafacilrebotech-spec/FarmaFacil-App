-- Preparada desde supabase/migrations/118_catalog_intelligence_v1.sql
-- La migración original no se modifica. Sigue siendo el registro aplicado en farmafacil_cima_a1.
-- Esta copia no entra en supabase/migrations. Su número definitivo se asigna al elegir la rama de integración.
-- Rechaza producción, STAGING y la base histórica. Exige la autorización de sesión «preparado».

-- =============================================================================
-- 118_catalog_intelligence_v1.sql
-- Motor de catálogo en la base aislada. No publica, no toca CIMA,
-- no acredita derechos y no envía datos a un proveedor externo.
-- =============================================================================

do $$
begin
  if current_database() ~* '(dazfdcjscnpfvhcyjddt|gsnohwsvjxpjfcsstnfd)' then
    raise exception 'catalog_prepared_refuses_shared_database'
      using errcode = '42501';
  end if;
  if current_setting('ff.catalog_migration_authorization', true) is distinct from 'preparado' then
    raise exception 'catalog_prepared_requires_explicit_authorization'
      using errcode = '42501';
  end if;
  if current_database() is distinct from current_setting('ff.catalog_target_database', true) then
    raise exception 'catalog_prepared_database_mismatch'
      using errcode = '42501';
  end if;
  if current_database() = 'farmafacil_cima_a1'
     or current_setting('ff.catalog_target_database', true) = 'farmafacil_cima_a1' then
    raise exception 'catalog_prepared_refuses_historical_database'
      using errcode = '42501';
  end if;
end $$;

create table if not exists public.ff_catalog_intelligence_jobs (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'queued',
  mode text not null default 'simulated',
  scope text not null,
  source_name text,
  budget_cents integer not null,
  spent_cents integer not null default 0,
  prompt_tokens integer not null default 0,
  completion_tokens integer not null default 0,
  estimated_cents numeric not null default 0,
  total_rows integer not null,
  processed_rows integer not null default 0,
  checkpoint integer not null default 0,
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  items jsonb not null,
  last_error text,
  actor_name text not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  constraint ff_catalog_intelligence_job_status_chk check (
    status = any (array['queued', 'running', 'completed', 'cancelled', 'error'])
  ),
  constraint ff_catalog_intelligence_job_mode_chk check (mode = 'simulated'),
  constraint ff_catalog_intelligence_job_scope_chk check (scope = any (array['global', 'restricted']))
);

create table if not exists public.ff_catalog_intelligence_proposals (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.ff_catalog_intelligence_jobs (id) on delete cascade,
  row_index integer not null,
  fingerprint text not null,
  scope text not null,
  source_name text,
  attribute text not null,
  original_name text,
  proposed_value text,
  evidence text,
  method text not null,
  source text not null,
  confidence numeric,
  model text,
  prompt_version text not null,
  taxonomy_version text not null,
  validation_status text not null default 'pending',
  created_at timestamptz not null default now(),
  constraint ff_catalog_intelligence_proposal_status_chk check (
    validation_status = any (array['pending', 'accepted', 'rejected'])
  )
);

create unique index if not exists ff_catalog_intelligence_proposal_uidx
  on public.ff_catalog_intelligence_proposals (job_id, row_index, attribute);

create table if not exists public.ff_catalog_intelligence_dictionary (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  scope text not null,
  source_name text,
  term text not null,
  value text,
  family_name text,
  subfamily_name text,
  status text not null,
  evidence text,
  created_at timestamptz not null default now(),
  constraint ff_catalog_intelligence_dictionary_kind_chk check (
    kind = any (array['brand', 'abbreviation', 'classification'])
  ),
  constraint ff_catalog_intelligence_dictionary_scope_chk check (
    scope = any (array['global', 'restricted'])
  ),
  constraint ff_catalog_intelligence_dictionary_status_chk check (
    status = any (array['approved', 'rejected'])
  )
);

create table if not exists public.ff_catalog_intelligence_cache (
  fingerprint text not null,
  taxonomy_version text not null,
  prompt_version text not null,
  dictionary_version text not null,
  proposals jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  primary key (fingerprint, taxonomy_version, prompt_version, dictionary_version)
);

alter table public.ff_catalog_intelligence_cache
  add column if not exists proposals jsonb not null default '[]'::jsonb;

create table if not exists public.ff_catalog_intelligence_settings (
  id boolean primary key default true,
  auto_on_authorized boolean not null default false,
  constraint ff_catalog_intelligence_settings_one_chk check (id)
);

insert into public.ff_catalog_intelligence_settings (id, auto_on_authorized)
values (true, false)
on conflict (id) do nothing;

-- Marcas sintéticas extraídas a fixtures/synthetic-dictionary.sql.
-- Una instalación limpia no las inserta.

alter table public.ff_catalog_intelligence_jobs enable row level security;
alter table public.ff_catalog_intelligence_proposals enable row level security;
alter table public.ff_catalog_intelligence_dictionary enable row level security;
alter table public.ff_catalog_intelligence_cache enable row level security;
alter table public.ff_catalog_intelligence_settings enable row level security;

drop policy if exists ff_catalog_intelligence_jobs_write on public.ff_catalog_intelligence_jobs;
create policy ff_catalog_intelligence_jobs_write on public.ff_catalog_intelligence_jobs
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_intelligence_proposals_write on public.ff_catalog_intelligence_proposals;
create policy ff_catalog_intelligence_proposals_write on public.ff_catalog_intelligence_proposals
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_intelligence_dictionary_write on public.ff_catalog_intelligence_dictionary;
create policy ff_catalog_intelligence_dictionary_write on public.ff_catalog_intelligence_dictionary
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_intelligence_cache_write on public.ff_catalog_intelligence_cache;
create policy ff_catalog_intelligence_cache_write on public.ff_catalog_intelligence_cache
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_intelligence_settings_write on public.ff_catalog_intelligence_settings;
create policy ff_catalog_intelligence_settings_write on public.ff_catalog_intelligence_settings
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

grant select, insert, update, delete on public.ff_catalog_intelligence_jobs to authenticated;
grant select, insert, update, delete on public.ff_catalog_intelligence_proposals to authenticated;
grant select, insert, update, delete on public.ff_catalog_intelligence_dictionary to authenticated;
grant select, insert, update, delete on public.ff_catalog_intelligence_cache to authenticated;
grant select, insert, update, delete on public.ff_catalog_intelligence_settings to authenticated;
