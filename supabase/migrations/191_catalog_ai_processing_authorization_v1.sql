-- 191_catalog_ai_processing_authorization_v1.sql
-- Autorización expresa de procesamiento con IA, independiente de derechos y presupuesto.
-- Añade el estado interno de uso denegado. No publica. No escribe farmacias.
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
  drop constraint if exists ff_catalog_universal_import_rights_chk;
alter table public.ff_catalog_universal_imports
  add constraint ff_catalog_universal_import_rights_chk check (
    reuse_rights = any (array[
      'unreviewed', 'tenant_owned', 'tenant_supplied',
      'internal_only_attribution_required', 'commercial_cleared', 'denied'
    ])
  );

alter table public.ff_catalog_universal_imports
  add column if not exists ai_processing_authorized boolean not null default false,
  add column if not exists ai_authorized_by uuid,
  add column if not exists ai_authorized_name text,
  add column if not exists ai_authorized_at timestamptz;

alter table public.ff_catalog_doc_ai_ledger
  add column if not exists actor_id uuid,
  add column if not exists actor_name text,
  add column if not exists source_name text,
  add column if not exists file_name text,
  add column if not exists authorized boolean not null default false;
