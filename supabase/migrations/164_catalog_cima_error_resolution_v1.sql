-- 164_catalog_cima_error_resolution_v1.sql
-- Integración STAGING del Maestro. Número nuevo: no reutiliza 107–119.
-- Las migraciones originales siguen aplicadas solo en farmafacil_cima_a1.
-- No aplicar en producción. Exige ff.catalog_migration_authorization = staging-autorizado.
-- No incorpora Hefame, marcas sintéticas, cuentas locales, precios ni stock.

-- =============================================================================
-- 109_catalog_cima_error_resolution_v1.sql
-- Permite cerrar un error de importación sin borrar su historial.
-- Aplicar solo en la base aislada farmafacil_cima_a1.
-- =============================================================================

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

alter table public.ff_catalog_import_errors
  add column if not exists resolved_at timestamptz;
