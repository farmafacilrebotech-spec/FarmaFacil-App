-- 183_catalog_doc_import_v1.sql
-- Importador documental del Maestro en STAGING.
-- Reutiliza referencias, identificadores, proveedores, autorizaciones e historial.
-- No crea un catálogo paralelo. No publica. No escribe precios ni stock.
-- No incorpora Hefame. No reutiliza 160–182.
-- No aplicar en producción.

do $$
begin
  if current_database() = 'farmafacil_cima_a1' then
    raise exception 'catalog_staging_refuses_historical_database'
      using errcode = '42501';
  end if;
  if current_setting('ff.catalog_migration_authorization', true) is distinct from 'staging-autorizado' then
    raise exception 'catalog_staging_requires_explicit_authorization'
      using errcode = '42501';
  end if;
  if current_database() is distinct from current_setting('ff.catalog_target_database', true) then
    raise exception 'catalog_staging_database_mismatch'
      using errcode = '42501';
  end if;
end $$;

alter table public.ff_catalog_universal_imports
  drop constraint if exists ff_catalog_universal_import_status_chk;
alter table public.ff_catalog_universal_imports
  add constraint ff_catalog_universal_import_status_chk check (
    status = any (array[
      'validated', 'cancelled', 'confirmed',
      'uploaded', 'analyzing', 'analyzed', 'review', 'reverted'
    ])
  );

alter table public.ff_catalog_universal_imports
  add column if not exists import_kind text not null default 'spreadsheet',
  add column if not exists laboratory_name text,
  add column if not exists brand_name text,
  add column if not exists edition text,
  add column if not exists document_type text,
  add column if not exists image_reuse_rights text,
  add column if not exists authorization_scope text,
  add column if not exists authorization_expires_on date,
  add column if not exists file_sha256 text,
  add column if not exists previous_import_id uuid references public.ff_catalog_universal_imports (id) on delete set null;

alter table public.ff_catalog_universal_imports
  drop constraint if exists ff_catalog_universal_import_kind_chk;
alter table public.ff_catalog_universal_imports
  add constraint ff_catalog_universal_import_kind_chk check (
    import_kind = any (array['spreadsheet', 'documentary'])
  );

create table if not exists public.ff_catalog_doc_files (
  id uuid primary key default gen_random_uuid(),
  import_id uuid not null references public.ff_catalog_universal_imports (id) on delete cascade,
  role text not null,
  file_name text not null,
  mime_type text not null,
  byte_size integer not null,
  sha256 text not null,
  content bytea not null,
  created_at timestamptz not null default now(),
  constraint ff_catalog_doc_files_role_chk check (
    role = any (array['catalog', 'authorization', 'photo_zip'])
  ),
  constraint ff_catalog_doc_files_size_chk check (byte_size > 0 and byte_size <= 41943040)
);

create index if not exists ff_catalog_doc_files_import_idx
  on public.ff_catalog_doc_files (import_id);
create index if not exists ff_catalog_doc_files_sha_idx
  on public.ff_catalog_doc_files (sha256);

create table if not exists public.ff_catalog_doc_jobs (
  id uuid primary key default gen_random_uuid(),
  import_id uuid not null references public.ff_catalog_universal_imports (id) on delete cascade,
  status text not null default 'queued',
  phase text not null default 'queued',
  total_units integer not null default 0,
  processed_units integer not null default 0,
  failed_units integer not null default 0,
  checkpoint jsonb not null default '{}'::jsonb,
  estimated_eur numeric(12, 4) not null default 0,
  spent_eur numeric(12, 4) not null default 0,
  max_eur numeric(12, 4),
  ai_calls integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ff_catalog_doc_jobs_status_chk check (
    status = any (array['queued', 'running', 'paused', 'cancelled', 'failed', 'completed'])
  )
);

create unique index if not exists ff_catalog_doc_jobs_import_uidx
  on public.ff_catalog_doc_jobs (import_id);

create table if not exists public.ff_catalog_doc_rows (
  id uuid primary key default gen_random_uuid(),
  import_id uuid not null references public.ff_catalog_universal_imports (id) on delete cascade,
  row_index integer not null,
  page_label text,
  status text not null default 'pending',
  match_kind text,
  match_ref_id uuid references public.ff_catalog_commercial_refs (id) on delete set null,
  medicine_excluded boolean not null default false,
  confidence numeric(5, 4) not null default 0,
  payload jsonb not null default '{}'::jsonb,
  issues jsonb not null default '[]'::jsonb,
  review_action text,
  created_at timestamptz not null default now(),
  constraint ff_catalog_doc_rows_status_chk check (
    status = any (array[
      'pending', 'existing', 'enriched', 'new', 'review',
      'conflict', 'duplicate', 'medicine', 'rejected', 'approved'
    ])
  )
);

create unique index if not exists ff_catalog_doc_rows_import_row_uidx
  on public.ff_catalog_doc_rows (import_id, row_index);

create table if not exists public.ff_catalog_doc_fields (
  id uuid primary key default gen_random_uuid(),
  import_id uuid not null references public.ff_catalog_universal_imports (id) on delete cascade,
  row_id uuid not null references public.ff_catalog_doc_rows (id) on delete cascade,
  field_name text not null,
  source_file text,
  source_locator text,
  original_value text,
  proposed_value text,
  current_value text,
  extraction_method text not null,
  origin_kind text not null,
  confidence numeric(5, 4) not null default 0,
  validation_status text not null default 'proposed',
  observed_at timestamptz not null default now(),
  constraint ff_catalog_doc_fields_origin_chk check (
    origin_kind = any (array['literal', 'normalized', 'ai_proposal'])
  ),
  constraint ff_catalog_doc_fields_status_chk check (
    validation_status = any (array['proposed', 'accepted', 'rejected', 'conflict'])
  )
);

create index if not exists ff_catalog_doc_fields_row_idx
  on public.ff_catalog_doc_fields (row_id);

create table if not exists public.ff_catalog_doc_images (
  id uuid primary key default gen_random_uuid(),
  import_id uuid not null references public.ff_catalog_universal_imports (id) on delete cascade,
  row_id uuid references public.ff_catalog_doc_rows (id) on delete set null,
  file_name text not null,
  mime_type text not null,
  sha256 text not null,
  width integer,
  height integer,
  byte_size integer not null,
  image_kind text not null default 'product',
  quality text not null default 'unknown',
  duplicate_of uuid,
  correspondence text not null default 'unassigned',
  selected boolean not null default false,
  withdrawn boolean not null default false,
  content bytea not null,
  thumb bytea,
  mobile bytea,
  kiosk bytea,
  sheet bytea,
  created_at timestamptz not null default now(),
  constraint ff_catalog_doc_images_kind_chk check (
    image_kind = any (array[
      'product', 'packaging', 'logo', 'commercial',
      'decorative', 'range', 'variant', 'unknown'
    ])
  )
);

create index if not exists ff_catalog_doc_images_import_idx
  on public.ff_catalog_doc_images (import_id, sha256);

create table if not exists public.ff_catalog_doc_ai_ledger (
  id uuid primary key default gen_random_uuid(),
  import_id uuid references public.ff_catalog_universal_imports (id) on delete set null,
  job_id uuid references public.ff_catalog_doc_jobs (id) on delete set null,
  purpose text not null default 'catalog_master',
  model text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  eur numeric(12, 6) not null default 0,
  created_at timestamptz not null default now(),
  constraint ff_catalog_doc_ai_ledger_purpose_chk check (purpose = 'catalog_master')
);

create table if not exists public.ff_catalog_doc_snapshots (
  id uuid primary key default gen_random_uuid(),
  import_id uuid not null references public.ff_catalog_universal_imports (id) on delete cascade,
  commercial_ref_id uuid not null references public.ff_catalog_commercial_refs (id) on delete cascade,
  created_ref boolean not null default false,
  before_state jsonb not null,
  after_state jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists ff_catalog_doc_snapshots_import_idx
  on public.ff_catalog_doc_snapshots (import_id);

alter table public.ff_catalog_doc_files enable row level security;
alter table public.ff_catalog_doc_jobs enable row level security;
alter table public.ff_catalog_doc_rows enable row level security;
alter table public.ff_catalog_doc_fields enable row level security;
alter table public.ff_catalog_doc_images enable row level security;
alter table public.ff_catalog_doc_ai_ledger enable row level security;
alter table public.ff_catalog_doc_snapshots enable row level security;

drop policy if exists ff_catalog_doc_files_select on public.ff_catalog_doc_files;
create policy ff_catalog_doc_files_select on public.ff_catalog_doc_files
  for select to authenticated using (public.ff_catalog_platform_read());
drop policy if exists ff_catalog_doc_files_write on public.ff_catalog_doc_files;
create policy ff_catalog_doc_files_write on public.ff_catalog_doc_files
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_doc_jobs_select on public.ff_catalog_doc_jobs;
create policy ff_catalog_doc_jobs_select on public.ff_catalog_doc_jobs
  for select to authenticated using (public.ff_catalog_platform_read());
drop policy if exists ff_catalog_doc_jobs_write on public.ff_catalog_doc_jobs;
create policy ff_catalog_doc_jobs_write on public.ff_catalog_doc_jobs
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_doc_rows_select on public.ff_catalog_doc_rows;
create policy ff_catalog_doc_rows_select on public.ff_catalog_doc_rows
  for select to authenticated using (public.ff_catalog_platform_read());
drop policy if exists ff_catalog_doc_rows_write on public.ff_catalog_doc_rows;
create policy ff_catalog_doc_rows_write on public.ff_catalog_doc_rows
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_doc_fields_select on public.ff_catalog_doc_fields;
create policy ff_catalog_doc_fields_select on public.ff_catalog_doc_fields
  for select to authenticated using (public.ff_catalog_platform_read());
drop policy if exists ff_catalog_doc_fields_write on public.ff_catalog_doc_fields;
create policy ff_catalog_doc_fields_write on public.ff_catalog_doc_fields
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_doc_images_select on public.ff_catalog_doc_images;
create policy ff_catalog_doc_images_select on public.ff_catalog_doc_images
  for select to authenticated using (public.ff_catalog_platform_read());
drop policy if exists ff_catalog_doc_images_write on public.ff_catalog_doc_images;
create policy ff_catalog_doc_images_write on public.ff_catalog_doc_images
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_doc_ai_ledger_select on public.ff_catalog_doc_ai_ledger;
create policy ff_catalog_doc_ai_ledger_select on public.ff_catalog_doc_ai_ledger
  for select to authenticated using (public.ff_catalog_platform_read());
drop policy if exists ff_catalog_doc_ai_ledger_write on public.ff_catalog_doc_ai_ledger;
create policy ff_catalog_doc_ai_ledger_write on public.ff_catalog_doc_ai_ledger
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_doc_snapshots_select on public.ff_catalog_doc_snapshots;
create policy ff_catalog_doc_snapshots_select on public.ff_catalog_doc_snapshots
  for select to authenticated using (public.ff_catalog_platform_read());
drop policy if exists ff_catalog_doc_snapshots_write on public.ff_catalog_doc_snapshots;
create policy ff_catalog_doc_snapshots_write on public.ff_catalog_doc_snapshots
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

grant select, insert, update, delete on table public.ff_catalog_doc_files to authenticated;
grant select, insert, update, delete on table public.ff_catalog_doc_jobs to authenticated;
grant select, insert, update, delete on table public.ff_catalog_doc_rows to authenticated;
grant select, insert, update, delete on table public.ff_catalog_doc_fields to authenticated;
grant select, insert, update, delete on table public.ff_catalog_doc_images to authenticated;
grant select, insert on table public.ff_catalog_doc_ai_ledger to authenticated;
grant select, insert, update, delete on table public.ff_catalog_doc_snapshots to authenticated;

create or replace function public.ff_catalog_doc_import_board(p_import_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_import public.ff_catalog_universal_imports%rowtype;
  v_job public.ff_catalog_doc_jobs%rowtype;
begin
  if not public.ff_catalog_platform_read() then
    raise exception 'catalog_master_read_forbidden' using errcode = '42501';
  end if;
  select * into v_import from public.ff_catalog_universal_imports where id = p_import_id;
  if not found then
    raise exception 'catalog_doc_import_missing';
  end if;
  select * into v_job from public.ff_catalog_doc_jobs where import_id = p_import_id;
  return jsonb_build_object(
    'id', v_import.id,
    'status', v_import.status,
    'sourceName', v_import.source_name,
    'fileName', v_import.file_name,
    'laboratory', v_import.laboratory_name,
    'brand', v_import.brand_name,
    'edition', v_import.edition,
    'documentType', v_import.document_type,
    'rights', v_import.reuse_rights,
    'imageRights', v_import.image_reuse_rights,
    'summary', coalesce(v_import.summary, '{}'::jsonb),
    'job', case when v_job.id is null then null else jsonb_build_object(
      'status', v_job.status,
      'phase', v_job.phase,
      'total', v_job.total_units,
      'processed', v_job.processed_units,
      'failed', v_job.failed_units,
      'estimatedEur', v_job.estimated_eur,
      'spentEur', v_job.spent_eur,
      'maxEur', v_job.max_eur,
      'aiCalls', v_job.ai_calls,
      'lastError', v_job.last_error
    ) end,
    'counts', jsonb_build_object(
      'detected', (select count(*) from public.ff_catalog_doc_rows where import_id = p_import_id),
      'existing', (select count(*) from public.ff_catalog_doc_rows where import_id = p_import_id and status = 'existing'),
      'enriched', (select count(*) from public.ff_catalog_doc_rows where import_id = p_import_id and status = 'enriched'),
      'new', (select count(*) from public.ff_catalog_doc_rows where import_id = p_import_id and status = 'new'),
      'photos', (select count(*) from public.ff_catalog_doc_images where import_id = p_import_id and withdrawn = false),
      'descriptions', (select count(*) from public.ff_catalog_doc_fields where import_id = p_import_id and field_name in ('descriptionShort', 'descriptionFull') and coalesce(proposed_value, '') <> ''),
      'duplicates', (select count(*) from public.ff_catalog_doc_rows where import_id = p_import_id and status = 'duplicate'),
      'conflicts', (select count(*) from public.ff_catalog_doc_rows where import_id = p_import_id and status = 'conflict'),
      'review', (select count(*) from public.ff_catalog_doc_rows where import_id = p_import_id and status = 'review'),
      'medicines', (select count(*) from public.ff_catalog_doc_rows where import_id = p_import_id and medicine_excluded)
    )
  );
end;
$$;

revoke all on function public.ff_catalog_doc_import_board(uuid) from public;
grant execute on function public.ff_catalog_doc_import_board(uuid) to authenticated;
