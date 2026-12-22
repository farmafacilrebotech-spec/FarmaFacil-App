-- 167_catalog_sync_history_v1.sql
-- Integración STAGING del Maestro. Número nuevo: no reutiliza 107–119.
-- Las migraciones originales siguen aplicadas solo en farmafacil_cima_a1.
-- No aplicar en producción. Exige ff.catalog_migration_authorization = staging-autorizado.
-- No incorpora Hefame, marcas sintéticas, cuentas locales, precios ni stock.

-- =============================================================================
-- 112_catalog_sync_history_v1.sql
-- El historial del maestro incluye el checkpoint de cada ejecución.
-- No activa programaciones, no publica y no toca staging ni producción.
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

create or replace function public.ff_catalog_sync_status()
returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  select jsonb_build_object(
    'schedules', coalesce((select jsonb_agg(to_jsonb(s) order by s.job_kind) from public.ff_catalog_sync_schedules s), '[]'::jsonb),
    'state', coalesce((select jsonb_agg(to_jsonb(s) order by s.job_kind) from public.ff_catalog_sync_state s), '[]'::jsonb),
    'openRuns', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'job', r.job_kind, 'status', r.status, 'checkpoint', r.checkpoint))
      from public.ff_catalog_sync_runs r
      where r.status = any (array['running', 'interrupted'])
    ), '[]'::jsonb),
    'recentRuns', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', q.id, 'job', q.job_kind, 'status', q.status, 'startedAt', q.started_at,
        'finishedAt', q.finished_at, 'queryDate', q.query_date, 'checkpoint', q.checkpoint,
        'stats', q.stats, 'lastError', q.last_error
      ) order by q.started_at desc)
      from (
        select * from public.ff_catalog_sync_runs order by started_at desc limit 12
      ) q
    ), '[]'::jsonb),
    'alerts', (select count(*) from public.ff_catalog_regulatory_alerts),
    'alertsByKind', coalesce((
      select jsonb_object_agg(alert_kind, total) from (
        select alert_kind, count(*) total from public.ff_catalog_regulatory_alerts group by alert_kind
      ) grouped
    ), '{}'::jsonb),
    'pendingIncidents', (select count(*) from public.ff_catalog_pending_incidents where status = 'open'),
    'openImportErrors', (select count(*) from public.ff_catalog_import_errors where resolved_at is null),
    'storageBytes', pg_database_size(current_database()),
    'payloadBytes', pg_total_relation_size('public.ff_catalog_source_payloads'),
    'catalogBytes', (
      select coalesce(sum(pg_total_relation_size(c.oid)), 0)
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'ff_catalog%'
    ),
    'payloadCount', (select count(*) from public.ff_catalog_source_payloads),
    'duplicatePayloads', (
      select count(*) from (
        select 1
        from public.ff_catalog_source_payloads
        group by source_id, entity_type, entity_key, payload_hash
        having count(*) > 1
      ) duplicated
    )
  );
$$;
