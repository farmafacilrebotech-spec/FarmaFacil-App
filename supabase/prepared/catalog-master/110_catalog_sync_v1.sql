-- Preparada desde supabase/migrations/110_catalog_sync_v1.sql
-- La migración original no se modifica. Sigue siendo el registro aplicado en farmafacil_cima_a1.
-- Esta copia no entra en supabase/migrations. Su número definitivo se asigna al elegir la rama de integración.
-- Rechaza producción, STAGING y la base histórica. Exige la autorización de sesión «preparado».

-- =============================================================================
-- 110_catalog_sync_v1.sql
-- Sincronización incremental por fuente. Las programaciones nacen apagadas.
-- Aplicar solo en la base aislada farmafacil_cima_a1.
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

create table if not exists public.ff_catalog_sync_schedules (
  source_code text not null,
  job_kind text not null,
  timezone text not null default 'Europe/Madrid',
  local_times text[] not null,
  weekdays smallint[],
  overlap_days integer not null default 1,
  max_days integer not null default 3,
  max_attempts integer not null default 4,
  enabled boolean not null default false,
  primary key (source_code, job_kind),
  constraint ff_catalog_sync_schedules_kind_chk check (
    job_kind = any (array['incremental', 'supply', 'reconcile'])
  ),
  constraint ff_catalog_sync_schedules_overlap_chk check (overlap_days between 0 and 7),
  constraint ff_catalog_sync_schedules_attempts_chk check (max_attempts between 1 and 8)
);

insert into public.ff_catalog_sync_schedules
  (source_code, job_kind, local_times, weekdays, overlap_days, max_days, max_attempts, enabled)
values
  ('cima', 'incremental', array['03:00'], null, 1, 3, 4, false),
  ('cima', 'supply', array['08:00', '16:00'], null, 0, 1, 3, false),
  ('cima', 'reconcile', array['04:00'], array[0], 0, 1, 2, false)
on conflict (source_code, job_kind) do nothing;

create table if not exists public.ff_catalog_sync_state (
  source_code text not null,
  job_kind text not null,
  synced_through date,
  last_success_at timestamptz,
  last_attempt_at timestamptz,
  last_error text,
  primary key (source_code, job_kind)
);

create table if not exists public.ff_catalog_sync_runs (
  id uuid primary key default gen_random_uuid(),
  source_code text not null,
  job_kind text not null,
  status text not null default 'running',
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  query_date date,
  checkpoint jsonb not null default '{}'::jsonb,
  stats jsonb not null default '{}'::jsonb,
  last_error text,
  attempt smallint not null default 1,
  import_run_id uuid references public.ff_catalog_import_runs (id),
  constraint ff_catalog_sync_runs_status_chk check (
    status = any (array['running', 'completed', 'failed', 'interrupted'])
  ),
  constraint ff_catalog_sync_runs_kind_chk check (
    job_kind = any (array['incremental', 'supply', 'reconcile'])
  )
);

create unique index if not exists ff_catalog_sync_one_open
  on public.ff_catalog_sync_runs (source_code, job_kind)
  where status = any (array['running', 'interrupted']);

create table if not exists public.ff_catalog_sync_events (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.ff_catalog_sources (id),
  run_id uuid references public.ff_catalog_sync_runs (id) on delete cascade,
  external_key text not null,
  change_type text not null,
  observed_at timestamptz,
  signature text not null,
  created_at timestamptz not null default now(),
  constraint ff_catalog_sync_events_uidx unique (source_id, external_key, change_type, signature)
);

create table if not exists public.ff_catalog_regulatory_alerts (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.ff_catalog_sources (id),
  run_id uuid references public.ff_catalog_sync_runs (id) on delete set null,
  alert_kind text not null,
  entity_key text not null,
  summary text not null,
  detail_hash text not null,
  created_at timestamptz not null default now(),
  constraint ff_catalog_regulatory_alerts_kind_chk check (
    alert_kind = any (array[
      'medicine_created', 'presentation_created', 'suspended', 'revoked',
      'prescription_changed', 'commercialization_changed', 'leaflet_changed',
      'technical_sheet_changed', 'safety_note', 'safety_material', 'photo_changed',
      'classification_inconsistency', 'registry_withdrawal'
    ])
  ),
  constraint ff_catalog_regulatory_alerts_uidx unique (source_id, alert_kind, entity_key, detail_hash)
);

create index if not exists ff_catalog_regulatory_alerts_created_idx
  on public.ff_catalog_regulatory_alerts (created_at desc);

create table if not exists public.ff_catalog_registry_observations (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.ff_catalog_sources (id),
  run_id uuid references public.ff_catalog_sync_runs (id) on delete set null,
  entity_key text not null,
  observation text not null,
  observed_at timestamptz not null default now(),
  constraint ff_catalog_registry_observations_chk check (
    observation = any (array['present', 'absent_pending', 'withdrawn', 'sync_error'])
  )
);

create table if not exists public.ff_catalog_pending_incidents (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.ff_catalog_sources (id),
  incident_kind text not null,
  external_key text not null,
  payload jsonb not null,
  payload_hash text not null,
  status text not null default 'open',
  opened_at timestamptz not null default now(),
  resolved_at timestamptz,
  constraint ff_catalog_pending_incidents_status_chk check (status = any (array['open', 'resolved'])),
  constraint ff_catalog_pending_incidents_uidx unique (source_id, incident_kind, external_key, payload_hash)
);

create table if not exists public.ff_catalog_sync_requests (
  id uuid primary key default gen_random_uuid(),
  source_code text not null,
  job_kind text not null,
  status text not null,
  reason text,
  requested_at timestamptz not null default now(),
  constraint ff_catalog_sync_requests_status_chk check (
    status = any (array['queued', 'rejected'])
  )
);

create or replace function public.ff_catalog_sync_request(p_source text, p_job text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_busy boolean;
begin
  if not public.ff_has_platform_permission('platform.pharmacies.write') then
    raise exception 'sync_forbidden' using errcode = '42501';
  end if;
  if p_job <> all (array['incremental', 'supply', 'reconcile']) then
    raise exception 'sync_job_invalid';
  end if;
  select exists (
    select 1 from public.ff_catalog_sync_runs
    where source_code = p_source and job_kind = p_job and status = any (array['running', 'interrupted'])
  ) into v_busy;
  if v_busy then
    insert into public.ff_catalog_sync_requests (source_code, job_kind, status, reason)
    values (p_source, p_job, 'rejected', 'busy');
    return jsonb_build_object('accepted', false, 'reason', 'busy');
  end if;
  insert into public.ff_catalog_sync_requests (source_code, job_kind, status)
  values (p_source, p_job, 'queued');
  return jsonb_build_object('accepted', true);
end;
$$;

create or replace function public.ff_catalog_sync_accept_events(p_run uuid, p_events jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_source uuid;
  v_new jsonb := '[]'::jsonb;
  v_event jsonb;
  v_inserted uuid;
begin
  select id into v_source from public.ff_catalog_sources where code = 'cima';
  if v_source is null then
    raise exception 'cima_source_missing';
  end if;
  for v_event in select value from jsonb_array_elements(p_events)
  loop
    v_inserted := null;
    insert into public.ff_catalog_sync_events (source_id, run_id, external_key, change_type, observed_at, signature)
    values (
      v_source,
      p_run,
      v_event->>'externalKey',
      v_event->>'changeType',
      public.ff_catalog_cima_ts(v_event->>'observedAt'),
      v_event->>'signature'
    )
    on conflict (source_id, external_key, change_type, signature) do nothing
    returning id into v_inserted;
    if v_inserted is not null then
      v_new := v_new || jsonb_build_array(v_event->>'externalKey');
    end if;
  end loop;
  return v_new;
end;
$$;

create or replace function public.ff_catalog_sync_record_alert(
  p_run uuid,
  p_kind text,
  p_entity text,
  p_summary text,
  p_hash text
) returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_source uuid;
  v_id uuid;
begin
  select id into v_source from public.ff_catalog_sources where code = 'cima';
  insert into public.ff_catalog_regulatory_alerts (source_id, run_id, alert_kind, entity_key, summary, detail_hash)
  values (v_source, p_run, p_kind, p_entity, p_summary, p_hash)
  on conflict (source_id, alert_kind, entity_key, detail_hash) do nothing
  returning id into v_id;
  if v_id is null then
    return 'duplicate';
  end if;
  return 'recorded';
end;
$$;

create or replace function public.ff_catalog_supply_reconcile(p_seen text[], p_consistent boolean)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_closed integer := 0;
begin
  if not p_consistent then
    return jsonb_build_object('closed', 0, 'held', true);
  end if;
  with closed as (
    update public.ff_catalog_supply_issues s
    set active = false
    from public.ff_catalog_identifiers i
    where i.commercial_ref_id = s.commercial_ref_id
      and i.scheme = 'cn'
      and s.active
      and not (i.value = any (p_seen))
    returning s.commercial_ref_id
  )
  select count(*) into v_closed from closed;
  update public.ff_catalog_commercial_refs r
  set supply_flag = exists (
    select 1 from public.ff_catalog_supply_issues s
    where s.commercial_ref_id = r.id and s.active
  )
  where r.supply_flag is true
    and not exists (
      select 1 from public.ff_catalog_supply_issues s
      where s.commercial_ref_id = r.id and s.active
    );
  return jsonb_build_object('closed', v_closed, 'held', false);
end;
$$;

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
        'finishedAt', q.finished_at, 'queryDate', q.query_date, 'stats', q.stats, 'lastError', q.last_error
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

-- Estadísticas del futuro SuperAdmin. Cada cifra es una subconsulta escalar:
-- no se cruza ff_catalog_source_payloads con pg_class.
create or replace function public.ff_catalog_superadmin_stats()
returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  select jsonb_build_object(
    'databaseBytes', pg_database_size(current_database()),
    'payloadBytes', pg_total_relation_size('public.ff_catalog_source_payloads'),
    'payloadIndexesBytes', pg_indexes_size('public.ff_catalog_source_payloads'),
    'payloadCount', (select count(*) from public.ff_catalog_source_payloads),
    'duplicatePayloads', (
      select count(*) from (
        select 1
        from public.ff_catalog_source_payloads
        group by source_id, entity_type, entity_key, payload_hash
        having count(*) > 1
      ) duplicated
    ),
    'catalogBytes', (
      select coalesce(sum(pg_total_relation_size(c.oid)), 0)
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'ff_catalog%'
    ),
    'schedulesEnabled', (select count(*) from public.ff_catalog_sync_schedules where enabled),
    'otcAuthorizedCommercialized', (
      select jsonb_build_object(
        'presentations', count(*),
        'photosAvailable', count(*) filter (where exists (
          select 1 from public.ff_catalog_media media
          where media.commercial_ref_id = ref.id or media.medicine_id = ref.medicine_id
        )),
        'photosAuthorizedForPublication', count(*) filter (where exists (
          select 1 from public.ff_catalog_media media
          where (media.commercial_ref_id = ref.id or media.medicine_id = ref.medicine_id)
            and media.license_status = 'commercial_cleared'
        )),
        'packPhotosAvailable', count(*) filter (where exists (
          select 1 from public.ff_catalog_media media
          where media.kind = 'materialas'
            and (media.commercial_ref_id = ref.id or media.medicine_id = ref.medicine_id)
        )),
        'formPhotosAvailable', count(*) filter (where exists (
          select 1 from public.ff_catalog_media media
          where media.kind = 'formafarmac'
            and (media.commercial_ref_id = ref.id or media.medicine_id = ref.medicine_id)
        )),
        'leaflet', count(*) filter (where exists (
          select 1 from public.ff_catalog_medicines medicine
          where medicine.id = ref.medicine_id and medicine.leaflet_url is not null
        )),
        'technicalSheet', count(*) filter (where exists (
          select 1 from public.ff_catalog_medicines medicine
          where medicine.id = ref.medicine_id and medicine.technical_sheet_url is not null
        )),
        'atc', count(*) filter (where exists (
          select 1 from public.ff_catalog_medicines medicine
          where medicine.id = ref.medicine_id and nullif(btrim(medicine.atc_code), '') is not null
        )),
        'activeIngredients', count(*) filter (where exists (
          select 1 from public.ff_catalog_medicines medicine
          where medicine.id = ref.medicine_id and nullif(btrim(medicine.active_ingredients), '') is not null
        )),
        'activeSupply', count(*) filter (where exists (
          select 1 from public.ff_catalog_supply_issues issue
          where issue.commercial_ref_id = ref.id and issue.active
        )),
        'laboratories', count(distinct nullif(btrim(ref.laboratory_name), ''))
      )
      from public.ff_catalog_commercial_refs ref
      where ref.regulatory_class = 'OTC'
        and ref.authorization_status = 'authorized'
        and ref.commercialization_status = 'commercialized'
    )
  );
$$;

create or replace function public.ff_catalog_sync_record_alerts(p_run uuid, p_alerts jsonb)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_source uuid;
  v_count integer;
begin
  select id into v_source from public.ff_catalog_sources where code = 'cima';
  if v_source is null then
    raise exception 'cima_source_missing';
  end if;
  insert into public.ff_catalog_regulatory_alerts (source_id, run_id, alert_kind, entity_key, summary, detail_hash)
  select v_source, p_run, item->>'kind', item->>'entity', item->>'summary', item->>'hash'
  from jsonb_array_elements(coalesce(p_alerts, '[]'::jsonb)) item
  on conflict (source_id, alert_kind, entity_key, detail_hash) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.ff_catalog_sync_record_incident(
  p_kind text,
  p_key text,
  p_payload jsonb,
  p_hash text
) returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_source uuid;
  v_id uuid;
begin
  select id into v_source from public.ff_catalog_sources where code = 'cima';
  insert into public.ff_catalog_pending_incidents (source_id, incident_kind, external_key, payload, payload_hash)
  values (v_source, p_kind, p_key, p_payload, p_hash)
  on conflict (source_id, incident_kind, external_key, payload_hash) do nothing
  returning id into v_id;
  if v_id is null then
    return 'duplicate';
  end if;
  return 'recorded';
end;
$$;

create or replace function public.ff_catalog_sync_observe(p_run uuid, p_key text, p_observation text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_source uuid;
begin
  select id into v_source from public.ff_catalog_sources where code = 'cima';
  insert into public.ff_catalog_registry_observations (source_id, run_id, entity_key, observation)
  values (v_source, p_run, p_key, p_observation);
end;
$$;

create table if not exists public.ff_catalog_sync_seen (
  run_id uuid not null references public.ff_catalog_sync_runs (id) on delete cascade,
  entity_key text not null,
  primary key (run_id, entity_key)
);

revoke all on function public.ff_catalog_sync_request(text, text) from public;
revoke all on function public.ff_catalog_sync_accept_events(uuid, jsonb) from public;
revoke all on function public.ff_catalog_sync_record_alert(uuid, text, text, text, text) from public;
revoke all on function public.ff_catalog_sync_record_alerts(uuid, jsonb) from public;
revoke all on function public.ff_catalog_sync_record_incident(text, text, jsonb, text) from public;
revoke all on function public.ff_catalog_sync_observe(uuid, text, text) from public;
revoke all on function public.ff_catalog_supply_reconcile(text[], boolean) from public;
revoke all on function public.ff_catalog_sync_status() from public;
revoke all on function public.ff_catalog_superadmin_stats() from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function public.ff_catalog_sync_request(text, text) to authenticated';
    execute 'grant execute on function public.ff_catalog_sync_status() to authenticated';
    execute 'grant execute on function public.ff_catalog_superadmin_stats() to authenticated';
    execute 'revoke all on function public.ff_catalog_sync_accept_events(uuid, jsonb) from authenticated';
    execute 'revoke all on function public.ff_catalog_sync_record_alerts(uuid, jsonb) from authenticated';
    execute 'revoke all on function public.ff_catalog_sync_record_incident(text, text, jsonb, text) from authenticated';
    execute 'revoke all on function public.ff_catalog_sync_observe(uuid, text, text) from authenticated';
    execute 'revoke all on function public.ff_catalog_supply_reconcile(text[], boolean) from authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.ff_catalog_sync_request(text, text) from anon';
    execute 'revoke all on function public.ff_catalog_sync_status() from anon';
    execute 'revoke all on function public.ff_catalog_superadmin_stats() from anon';
    execute 'revoke all on function public.ff_catalog_sync_accept_events(uuid, jsonb) from anon';
    execute 'revoke all on function public.ff_catalog_sync_record_alerts(uuid, jsonb) from anon';
    execute 'revoke all on function public.ff_catalog_sync_record_incident(text, text, jsonb, text) from anon';
    execute 'revoke all on function public.ff_catalog_sync_observe(uuid, text, text) from anon';
    execute 'revoke all on function public.ff_catalog_supply_reconcile(text[], boolean) from anon';
  end if;
end $$;

alter table public.ff_catalog_sync_schedules enable row level security;
alter table public.ff_catalog_sync_state enable row level security;
alter table public.ff_catalog_sync_runs enable row level security;
alter table public.ff_catalog_sync_events enable row level security;
alter table public.ff_catalog_regulatory_alerts enable row level security;
alter table public.ff_catalog_registry_observations enable row level security;
alter table public.ff_catalog_pending_incidents enable row level security;
alter table public.ff_catalog_sync_requests enable row level security;
alter table public.ff_catalog_sync_seen enable row level security;

do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'ff_catalog_sync_schedules',
    'ff_catalog_sync_state',
    'ff_catalog_sync_runs',
    'ff_catalog_sync_events',
    'ff_catalog_regulatory_alerts',
    'ff_catalog_registry_observations',
    'ff_catalog_pending_incidents',
    'ff_catalog_sync_requests',
    'ff_catalog_sync_seen'
  ]
  loop
    execute format('drop policy if exists %I_select on public.%I', v_table, v_table);
    execute format(
      'create policy %I_select on public.%I for select to authenticated using (public.ff_catalog_platform_read())',
      v_table, v_table
    );
  end loop;
end $$;

grant select on table
  public.ff_catalog_sync_schedules,
  public.ff_catalog_sync_state,
  public.ff_catalog_sync_runs,
  public.ff_catalog_sync_events,
  public.ff_catalog_regulatory_alerts,
  public.ff_catalog_registry_observations,
  public.ff_catalog_pending_incidents,
  public.ff_catalog_sync_requests,
  public.ff_catalog_sync_seen
to authenticated;
