-- 189_catalog_reuse_authorizations_v1.sql
-- Autorizaciones de reutilización por laboratorio, proveedor, marca, catálogo o producto.
-- No concede derechos automáticamente. No publica. No escribe farmacias.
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

create table if not exists public.ff_catalog_reuse_authorizations (
  id uuid primary key default gen_random_uuid(),
  scope_kind text not null,
  scope_value text not null,
  import_id uuid references public.ff_catalog_universal_imports (id) on delete set null,
  row_id uuid references public.ff_catalog_doc_rows (id) on delete set null,
  text_rights text not null default 'unreviewed',
  image_rights text not null default 'unreviewed',
  publication_allowed boolean not null default false,
  channels text[] not null default '{}',
  evidence_email text,
  evidence_note text,
  document_file_name text,
  document_mime text,
  document_bytes bytea,
  granted_on date,
  expires_on date,
  scope_text text,
  apply_future boolean not null default false,
  revoked_at timestamptz,
  actor_name text not null,
  created_at timestamptz not null default now(),
  constraint ff_catalog_reuse_authorizations_scope_chk check (
    scope_kind = any (array['laboratory', 'supplier', 'brand', 'catalog', 'product'])
  )
);

create index if not exists ff_catalog_reuse_authorizations_scope_idx
  on public.ff_catalog_reuse_authorizations (scope_kind, scope_value)
  where revoked_at is null;

alter table public.ff_catalog_reuse_authorizations enable row level security;

drop policy if exists ff_catalog_reuse_authorizations_select on public.ff_catalog_reuse_authorizations;
create policy ff_catalog_reuse_authorizations_select on public.ff_catalog_reuse_authorizations
  for select to authenticated using (public.ff_catalog_platform_read());
drop policy if exists ff_catalog_reuse_authorizations_write on public.ff_catalog_reuse_authorizations;
create policy ff_catalog_reuse_authorizations_write on public.ff_catalog_reuse_authorizations
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

grant select, insert, update, delete on table public.ff_catalog_reuse_authorizations to authenticated;
