-- 185_catalog_storage_bytes_admin_v1.sql
-- La medición de almacenamiento del Maestro debe poder contar payloads
-- sin evaluar RLS fila a fila. Sigue exigiendo lectura de plataforma.
-- No modifica datos. No aplicar en producción.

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

create or replace function public.ff_catalog_storage_bytes()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_base oid[];
begin
  if not public.ff_catalog_platform_read() then
    raise exception 'catalog_master_read_forbidden' using errcode = '42501';
  end if;

  select coalesce(array_agg(c.oid), array[]::oid[])
    into v_base
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind = 'r'
    and c.relname like 'ff\_catalog%' escape '\';

  return jsonb_build_object(
    'databaseBytes', pg_database_size(current_database()),
    'heapBytes', coalesce((select sum(pg_relation_size(oid)) from unnest(v_base) as oid), 0),
    'auxiliaryBytes', coalesce((select sum(pg_table_size(oid) - pg_relation_size(oid)) from unnest(v_base) as oid), 0),
    'indexBytes', coalesce((select sum(pg_indexes_size(oid)) from unnest(v_base) as oid), 0),
    'catalogBytes', coalesce((select sum(pg_total_relation_size(oid)) from unnest(v_base) as oid), 0),
    'payloadCount', (select count(*) from public.ff_catalog_source_payloads),
    'duplicatePayloads', (
      select count(*) from (
        select 1
        from public.ff_catalog_source_payloads
        group by source_id, entity_type, entity_key, payload_hash
        having count(*) > 1
      ) duplicated
    ),
    'criterion', 'bytes-once'
  );
end;
$$;

revoke all on function public.ff_catalog_storage_bytes() from public;
grant execute on function public.ff_catalog_storage_bytes() to authenticated;
