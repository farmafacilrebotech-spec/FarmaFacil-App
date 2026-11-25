-- =============================================================================
-- 109_catalog_cima_error_resolution_v1.sql
-- Permite cerrar un error de importación sin borrar su historial.
-- Aplicar solo en la base aislada farmafacil_cima_a1.
-- =============================================================================

do $$
begin
  if current_database() ~* '(dazfdcjscnpfvhcyjddt|gsnohwsvjxpjfcsstnfd)' then
    raise exception 'cima_import_refuses_shared_database'
      using errcode = '42501';
  end if;
end $$;

alter table public.ff_catalog_import_errors
  add column if not exists resolved_at timestamptz;
