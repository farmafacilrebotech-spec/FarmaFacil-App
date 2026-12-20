-- =============================================================================
-- 157_pharmacy_catalog_change_history_v1.sql
-- Historial de modificaciones del catálogo propio de cada farmacia.
--
-- Numeración: 155 es la última de producción (release/produccion-20261219).
-- 156 está reservada por cartera comercial en otra rama. Esta migración es 157.
-- No modifica Maestro CIMA ni cartera comercial.
--
-- No aplicar en STAGING ni producción sin autorización expresa.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1) Tablas de historial (extensibles a otros módulos; ahora solo catálogo)
-- -----------------------------------------------------------------------------
create table if not exists public.pharmacy_catalog_change_groups (
  id uuid primary key,
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  kind text not null
    check (kind in ('manual', 'import', 'revert', 'system', 'bulk')),
  origin text not null
    check (origin in ('manual', 'import', 'revert', 'system')),
  actor_profile_id uuid references public.profiles (id) on delete set null,
  actor_role_key text,
  actor_display_name text,
  occurred_at timestamptz not null default clock_timestamp(),
  import_job_id uuid references public.pharmacy_catalog_import_jobs (id) on delete restrict,
  product_id uuid references public.pharmacy_products (id) on delete set null,
  product_name text,
  product_sku text,
  product_ean text,
  product_national_code text,
  operation_type text not null
    check (operation_type in (
      'create', 'update', 'archive', 'restore', 'import', 'revert'
    )),
  summary jsonb not null default '{}'::jsonb,
  constraint pharmacy_catalog_change_groups_summary_obj
    check (jsonb_typeof(summary) = 'object')
);

create table if not exists public.pharmacy_catalog_change_events (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null
    references public.pharmacy_catalog_change_groups (id) on delete restrict,
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  product_id uuid references public.pharmacy_products (id) on delete set null,
  operation_type text not null
    check (operation_type in (
      'create', 'update', 'archive', 'restore', 'import', 'revert'
    )),
  origin text not null
    check (origin in ('manual', 'import', 'revert', 'system')),
  actor_profile_id uuid references public.profiles (id) on delete set null,
  actor_role_key text,
  actor_display_name text,
  occurred_at timestamptz not null default clock_timestamp(),
  import_job_id uuid references public.pharmacy_catalog_import_jobs (id) on delete restrict,
  product_name text,
  product_sku text,
  product_ean text,
  product_national_code text
);

create table if not exists public.pharmacy_catalog_change_fields (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null
    references public.pharmacy_catalog_change_events (id) on delete restrict,
  field_key text not null,
  old_value text,
  new_value text,
  constraint pharmacy_catalog_change_fields_key_chk
    check (length(btrim(field_key)) > 0)
);

create index if not exists pharmacy_catalog_change_groups_pharmacy_time_idx
  on public.pharmacy_catalog_change_groups (pharmacy_id, occurred_at desc);
create index if not exists pharmacy_catalog_change_groups_pharmacy_kind_idx
  on public.pharmacy_catalog_change_groups (pharmacy_id, kind, occurred_at desc);
create index if not exists pharmacy_catalog_change_groups_job_idx
  on public.pharmacy_catalog_change_groups (import_job_id)
  where import_job_id is not null;
create index if not exists pharmacy_catalog_change_events_pharmacy_time_idx
  on public.pharmacy_catalog_change_events (pharmacy_id, occurred_at desc);
create index if not exists pharmacy_catalog_change_events_product_time_idx
  on public.pharmacy_catalog_change_events (pharmacy_id, product_id, occurred_at desc);
create index if not exists pharmacy_catalog_change_events_group_idx
  on public.pharmacy_catalog_change_events (group_id, occurred_at desc);
create index if not exists pharmacy_catalog_change_events_actor_idx
  on public.pharmacy_catalog_change_events (pharmacy_id, actor_profile_id, occurred_at desc);
create index if not exists pharmacy_catalog_change_fields_event_idx
  on public.pharmacy_catalog_change_fields (event_id);

comment on table public.pharmacy_catalog_change_groups is
  '157: operación agrupada del historial de catálogo (manual, importación o reversión).';
comment on table public.pharmacy_catalog_change_events is
  '157: cambio efectivo de un producto. Inmutable para cuentas de farmacia.';
comment on table public.pharmacy_catalog_change_fields is
  '157: valores anterior y posterior de cada campo modificado.';

-- -----------------------------------------------------------------------------
-- 2) Inmutabilidad y RLS
-- -----------------------------------------------------------------------------
create or replace function public.ff_catalog_history_forbid_mutate_()
returns trigger
language plpgsql
as $$
begin
  raise exception 'catalog_history: el historial no se puede modificar'
    using errcode = '42501';
end;
$$;

drop trigger if exists pharmacy_catalog_change_groups_immutable
  on public.pharmacy_catalog_change_groups;
create trigger pharmacy_catalog_change_groups_immutable
  before update or delete on public.pharmacy_catalog_change_groups
  for each row execute function public.ff_catalog_history_forbid_mutate_();

drop trigger if exists pharmacy_catalog_change_events_immutable
  on public.pharmacy_catalog_change_events;
create trigger pharmacy_catalog_change_events_immutable
  before update or delete on public.pharmacy_catalog_change_events
  for each row execute function public.ff_catalog_history_forbid_mutate_();

drop trigger if exists pharmacy_catalog_change_fields_immutable
  on public.pharmacy_catalog_change_fields;
create trigger pharmacy_catalog_change_fields_immutable
  before update or delete on public.pharmacy_catalog_change_fields
  for each row execute function public.ff_catalog_history_forbid_mutate_();

alter table public.pharmacy_catalog_change_groups enable row level security;
alter table public.pharmacy_catalog_change_events enable row level security;
alter table public.pharmacy_catalog_change_fields enable row level security;

drop policy if exists pharmacy_catalog_change_groups_select
  on public.pharmacy_catalog_change_groups;
create policy pharmacy_catalog_change_groups_select
  on public.pharmacy_catalog_change_groups
  for select to authenticated
  using (
    public.ff_has_platform_permission('platform.pharmacies.write')
    or public.ff_has_pharmacy_permission(pharmacy_id, 'catalog.manage')
  );

drop policy if exists pharmacy_catalog_change_events_select
  on public.pharmacy_catalog_change_events;
create policy pharmacy_catalog_change_events_select
  on public.pharmacy_catalog_change_events
  for select to authenticated
  using (
    public.ff_has_platform_permission('platform.pharmacies.write')
    or public.ff_has_pharmacy_permission(pharmacy_id, 'catalog.manage')
  );

drop policy if exists pharmacy_catalog_change_fields_select
  on public.pharmacy_catalog_change_fields;
create policy pharmacy_catalog_change_fields_select
  on public.pharmacy_catalog_change_fields
  for select to authenticated
  using (
    exists (
      select 1
      from public.pharmacy_catalog_change_events e
      where e.id = event_id
        and (
          public.ff_has_platform_permission('platform.pharmacies.write')
          or public.ff_has_pharmacy_permission(e.pharmacy_id, 'catalog.manage')
        )
    )
  );

revoke all on public.pharmacy_catalog_change_groups from anon, authenticated;
revoke all on public.pharmacy_catalog_change_events from anon, authenticated;
revoke all on public.pharmacy_catalog_change_fields from anon, authenticated;
grant select on public.pharmacy_catalog_change_groups to authenticated;
grant select on public.pharmacy_catalog_change_events to authenticated;
grant select on public.pharmacy_catalog_change_fields to authenticated;

-- -----------------------------------------------------------------------------
-- 3) Helpers de actor y permiso de consulta
-- -----------------------------------------------------------------------------
create or replace function public.ff_catalog_history_can_read(p_pharmacy_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select
    public.ff_has_platform_permission('platform.pharmacies.write')
    or public.ff_has_pharmacy_permission(p_pharmacy_id, 'catalog.manage');
$$;

revoke all on function public.ff_catalog_history_can_read(uuid) from public;
grant execute on function public.ff_catalog_history_can_read(uuid) to authenticated;

create or replace function public.ff_catalog_history_actor_snapshot(p_pharmacy_id uuid)
returns table (
  actor_profile_id uuid,
  actor_role_key text,
  actor_display_name text
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
  v_role text;
begin
  if v_uid is null then
    actor_profile_id := null;
    actor_role_key := null;
    actor_display_name := 'Información no disponible';
    return next;
    return;
  end if;

  select coalesce(
           nullif(btrim(p.full_name), ''),
           nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), ''),
           nullif(split_part(p.email, '@', 1), ''),
           'Información no disponible'
         )
    into v_name
  from public.profiles p
  where p.id = v_uid;

  select r.key into v_role
  from public.pharmacy_memberships m
  join public.roles r on r.id = m.role_id
  where m.pharmacy_id = p_pharmacy_id
    and m.profile_id = v_uid
    and m.status = 'active'
  limit 1;

  if v_role is null
     and public.ff_has_platform_permission('platform.pharmacies.write') then
    v_role := 'PLATFORM';
  end if;

  actor_profile_id := v_uid;
  actor_role_key := v_role;
  actor_display_name := coalesce(v_name, 'Información no disponible');
  return next;
end;
$$;

revoke all on function public.ff_catalog_history_actor_snapshot(uuid) from public;

create or replace function public.ff_catalog_history_record_revert_group_v1(
  p_pharmacy_id uuid,
  p_job_id uuid,
  p_uid uuid,
  p_reverted integer,
  p_kept integer
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_group uuid;
  v_actor record;
  v_filename text;
begin
  begin
    v_group := nullif(current_setting('ff.catalog_group_id', true), '')::uuid;
  exception when others then
    v_group := gen_random_uuid();
  end;
  if v_group is null then
    v_group := gen_random_uuid();
  end if;

  select * into v_actor
  from public.ff_catalog_history_actor_snapshot(p_pharmacy_id);

  select j.source_filename into v_filename
  from public.pharmacy_catalog_import_jobs j
  where j.id = p_job_id;

  insert into public.pharmacy_catalog_change_groups (
    id, pharmacy_id, kind, origin, actor_profile_id, actor_role_key,
    actor_display_name, occurred_at, import_job_id, operation_type, summary
  ) values (
    v_group,
    p_pharmacy_id,
    'revert',
    'revert',
    coalesce(v_actor.actor_profile_id, p_uid),
    v_actor.actor_role_key,
    v_actor.actor_display_name,
    clock_timestamp(),
    p_job_id,
    'revert',
    jsonb_build_object(
      'source_filename', v_filename,
      'reverted', p_reverted,
      'kept_active_modified', p_kept
    )
  )
  on conflict (id) do nothing;
end;
$$;

revoke all on function public.ff_catalog_history_record_revert_group_v1(
  uuid, uuid, uuid, integer, integer
) from public;

-- -----------------------------------------------------------------------------
-- 4) Trigger: solo cambios reales del catálogo propio
-- -----------------------------------------------------------------------------
create or replace function public.ff_pharmacy_products_catalog_history_()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_origin text;
  v_job uuid;
  v_group uuid;
  v_kind text;
  v_op text;
  v_actor record;
  v_old jsonb;
  v_new jsonb;
  v_fields text[] := array[
    'name', 'description', 'brand', 'category', 'subcategory',
    'sku', 'ean', 'national_code', 'laboratory',
    'source_family', 'source_subfamily',
    'price', 'stock', 'min_stock',
    'availability_status', 'is_active', 'is_featured',
    'classification_status'
  ];
  v_key text;
  v_old_val text;
  v_new_val text;
  v_changed integer := 0;
  v_event uuid;
  v_row public.pharmacy_products%rowtype;
begin
  v_row := coalesce(NEW, OLD);

  if coalesce(v_row.source, 'manual') in ('generic', 'demo') then
    return coalesce(NEW, OLD);
  end if;

  v_origin := nullif(current_setting('ff.catalog_origin', true), '');
  if v_origin is null or v_origin not in ('manual', 'import', 'revert', 'system') then
    v_origin := case when auth.uid() is null then 'system' else 'manual' end;
  end if;

  begin
    v_job := nullif(current_setting('ff.catalog_import_job_id', true), '')::uuid;
  exception when others then
    v_job := null;
  end;
  begin
    v_group := nullif(current_setting('ff.catalog_group_id', true), '')::uuid;
  exception when others then
    v_group := null;
  end;

  if TG_OP = 'INSERT' then
    v_op := 'create';
    v_old := '{}'::jsonb;
    v_new := to_jsonb(NEW);
  elsif TG_OP = 'UPDATE' then
    v_old := to_jsonb(OLD);
    v_new := to_jsonb(NEW);
    if OLD.is_active is true and NEW.is_active is false then
      v_op := case when v_origin = 'revert' then 'revert' else 'archive' end;
    elsif OLD.is_active is false and NEW.is_active is true then
      v_op := 'restore';
    else
      v_op := case when v_origin = 'import' then 'update' else 'update' end;
    end if;
  else
    return OLD;
  end if;

  foreach v_key in array v_fields loop
    v_old_val := v_old ->> v_key;
    v_new_val := v_new ->> v_key;
    if TG_OP = 'INSERT' then
      if v_new_val is not null then
        v_changed := v_changed + 1;
      end if;
    elsif v_old_val is distinct from v_new_val then
      v_changed := v_changed + 1;
    end if;
  end loop;

  if v_changed = 0 then
    return NEW;
  end if;

  select * into v_actor
  from public.ff_catalog_history_actor_snapshot(v_row.pharmacy_id);

  if v_origin = 'import' and v_job is not null then
    v_kind := 'import';
    v_group := coalesce(v_group, v_job);
    insert into public.pharmacy_catalog_change_groups (
      id, pharmacy_id, kind, origin, actor_profile_id, actor_role_key,
      actor_display_name, occurred_at, import_job_id, operation_type, summary
    ) values (
      v_group, v_row.pharmacy_id, 'import', 'import',
      v_actor.actor_profile_id, v_actor.actor_role_key, v_actor.actor_display_name,
      clock_timestamp(), v_job, 'import', '{}'::jsonb
    )
    on conflict (id) do nothing;
  elsif v_origin = 'revert' then
    v_kind := 'revert';
    if v_group is null then
      v_group := gen_random_uuid();
    end if;
    insert into public.pharmacy_catalog_change_groups (
      id, pharmacy_id, kind, origin, actor_profile_id, actor_role_key,
      actor_display_name, occurred_at, import_job_id, operation_type, summary
    ) values (
      v_group, v_row.pharmacy_id, 'revert', 'revert',
      v_actor.actor_profile_id, v_actor.actor_role_key, v_actor.actor_display_name,
      clock_timestamp(), v_job, 'revert', '{}'::jsonb
    )
    on conflict (id) do nothing;
  else
    v_kind := case when v_origin = 'system' then 'system' else 'manual' end;
    v_group := coalesce(v_group, gen_random_uuid());
    insert into public.pharmacy_catalog_change_groups (
      id, pharmacy_id, kind, origin, actor_profile_id, actor_role_key,
      actor_display_name, occurred_at, import_job_id, product_id,
      product_name, product_sku, product_ean, product_national_code,
      operation_type, summary
    ) values (
      v_group, v_row.pharmacy_id, v_kind, v_origin,
      v_actor.actor_profile_id, v_actor.actor_role_key, v_actor.actor_display_name,
      clock_timestamp(), v_job, v_row.id,
      v_row.name, v_row.sku, v_row.ean, v_row.national_code,
      v_op, '{}'::jsonb
    )
    on conflict (id) do nothing;
  end if;

  insert into public.pharmacy_catalog_change_events (
    group_id, pharmacy_id, product_id, operation_type, origin,
    actor_profile_id, actor_role_key, actor_display_name, occurred_at,
    import_job_id, product_name, product_sku, product_ean, product_national_code
  ) values (
    v_group, v_row.pharmacy_id, v_row.id, v_op, v_origin,
    v_actor.actor_profile_id, v_actor.actor_role_key, v_actor.actor_display_name,
    clock_timestamp(), v_job, v_row.name, v_row.sku, v_row.ean, v_row.national_code
  )
  returning id into v_event;

  foreach v_key in array v_fields loop
    v_old_val := v_old ->> v_key;
    v_new_val := v_new ->> v_key;
    if TG_OP = 'INSERT' then
      if v_new_val is null then
        continue;
      end if;
      insert into public.pharmacy_catalog_change_fields (event_id, field_key, old_value, new_value)
      values (v_event, v_key, null, v_new_val);
    elsif v_old_val is distinct from v_new_val then
      insert into public.pharmacy_catalog_change_fields (event_id, field_key, old_value, new_value)
      values (v_event, v_key, v_old_val, v_new_val);
    end if;
  end loop;

  return NEW;
end;
$$;

drop trigger if exists pharmacy_products_catalog_history
  on public.pharmacy_products;
create trigger pharmacy_products_catalog_history
  after insert or update on public.pharmacy_products
  for each row execute function public.ff_pharmacy_products_catalog_history_();

-- -----------------------------------------------------------------------------
-- 5) RPC de consulta (SECURITY DEFINER + permiso catalog.manage)
-- -----------------------------------------------------------------------------
create or replace function public.ff_catalog_history_list_v1(
  p_pharmacy_id uuid,
  p_tab text default 'all',
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_actor_id uuid default null,
  p_product_q text default null,
  p_code_q text default null,
  p_change_type text default null,
  p_origin text default null,
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_tab text := coalesce(nullif(btrim(p_tab), ''), 'all');
  v_product text := nullif(btrim(p_product_q), '');
  v_code text := nullif(btrim(p_code_q), '');
  v_total integer;
  v_items jsonb;
begin
  if auth.uid() is null then
    raise exception 'catalog_history: sesión requerida' using errcode = '42501';
  end if;
  if p_pharmacy_id is null then
    raise exception 'catalog_history: farmacia requerida' using errcode = '22023';
  end if;
  if not public.ff_catalog_history_can_read(p_pharmacy_id) then
    raise exception 'catalog_history: no autorizado' using errcode = '42501';
  end if;

  with import_rows as (
    select
      'import'::text as row_kind,
      j.id as row_id,
      coalesce(j.finished_at, j.created_at) as occurred_at,
      j.created_by as actor_profile_id,
      g.actor_role_key,
      coalesce(
        g.actor_display_name,
        nullif(btrim(pj.full_name), ''),
        nullif(split_part(pj.email, '@', 1), ''),
        'Información no disponible'
      ) as actor_display_name,
      coalesce(j.source_filename, 'Importación') as product_name,
      null::text as product_sku,
      'import'::text as operation_type,
      'import'::text as origin,
      j.id as import_job_id,
      j.status as import_status,
      j.summary as import_summary,
      j.source_filename,
      null::uuid as event_id,
      0 as field_count
    from public.pharmacy_catalog_import_jobs j
    left join public.pharmacy_catalog_change_groups g
      on g.import_job_id = j.id and g.kind = 'import'
    left join public.profiles pj on pj.id = j.created_by
    where j.pharmacy_id = p_pharmacy_id
  ),
  revert_rows as (
    select
      'revert'::text as row_kind,
      g.id as row_id,
      g.occurred_at,
      g.actor_profile_id,
      g.actor_role_key,
      coalesce(g.actor_display_name, 'Información no disponible') as actor_display_name,
      coalesce(g.summary ->> 'source_filename', j.source_filename, 'Reversión') as product_name,
      null::text as product_sku,
      'revert'::text as operation_type,
      'revert'::text as origin,
      g.import_job_id,
      j.status as import_status,
      g.summary as import_summary,
      j.source_filename,
      null::uuid as event_id,
      0 as field_count
    from public.pharmacy_catalog_change_groups g
    left join public.pharmacy_catalog_import_jobs j on j.id = g.import_job_id
    where g.pharmacy_id = p_pharmacy_id
      and g.kind = 'revert'
  ),
  individual_rows as (
    select
      'product'::text as row_kind,
      e.id as row_id,
      e.occurred_at,
      e.actor_profile_id,
      e.actor_role_key,
      coalesce(e.actor_display_name, 'Información no disponible') as actor_display_name,
      coalesce(e.product_name, 'Información no disponible') as product_name,
      e.product_sku,
      e.operation_type,
      e.origin,
      e.import_job_id,
      null::text as import_status,
      '{}'::jsonb as import_summary,
      null::text as source_filename,
      e.id as event_id,
      (select count(*) from public.pharmacy_catalog_change_fields f where f.event_id = e.id) as field_count
    from public.pharmacy_catalog_change_events e
    where e.pharmacy_id = p_pharmacy_id
      and e.origin in ('manual', 'system')
  ),
  unified as (
    select * from individual_rows
    where v_tab in ('all', 'individual')
    union all
    select * from import_rows
    where v_tab in ('all', 'imports')
    union all
    select * from revert_rows
    where v_tab in ('all', 'imports')
  ),
  filtered as (
    select *
    from unified u
    where (p_from is null or u.occurred_at >= p_from)
      and (p_to is null or u.occurred_at <= p_to)
      and (p_actor_id is null or u.actor_profile_id = p_actor_id)
      and (p_origin is null or u.origin = p_origin)
      and (
        p_change_type is null
        or u.operation_type = p_change_type
        or (p_change_type = 'import' and u.row_kind = 'import')
        or (p_change_type = 'revert' and u.row_kind = 'revert')
      )
      and (
        v_product is null
        or u.product_name ilike '%' || v_product || '%'
        or exists (
          select 1
          from public.pharmacy_catalog_change_events e
          where e.pharmacy_id = p_pharmacy_id
            and e.import_job_id = u.import_job_id
            and e.product_name ilike '%' || v_product || '%'
        )
      )
      and (
        v_code is null
        or u.product_sku ilike '%' || v_code || '%'
        or exists (
          select 1
          from public.pharmacy_catalog_change_events e
          where e.pharmacy_id = p_pharmacy_id
            and (
              e.id = u.event_id
              or (u.import_job_id is not null and e.import_job_id = u.import_job_id)
            )
            and (
              coalesce(e.product_sku, '') ilike '%' || v_code || '%'
              or coalesce(e.product_ean, '') ilike '%' || v_code || '%'
              or coalesce(e.product_national_code, '') ilike '%' || v_code || '%'
            )
        )
      )
  )
  , counted as (
    select count(*)::integer as total from filtered
  ),
  page as (
    select
      f.occurred_at,
      f.row_id,
      jsonb_build_object(
        'row_kind', f.row_kind,
        'row_id', f.row_id,
        'occurred_at', f.occurred_at,
        'actor_profile_id', f.actor_profile_id,
        'actor_role_key', f.actor_role_key,
        'actor_display_name', f.actor_display_name,
        'product_name', f.product_name,
        'product_sku', f.product_sku,
        'operation_type', f.operation_type,
        'origin', f.origin,
        'import_job_id', f.import_job_id,
        'import_status', f.import_status,
        'import_summary', f.import_summary,
        'source_filename', f.source_filename,
        'event_id', f.event_id,
        'field_count', f.field_count,
        'fields', case
          when f.event_id is null then '[]'::jsonb
          else coalesce((
            select jsonb_agg(jsonb_build_object(
              'field_key', cf.field_key,
              'old_value', cf.old_value,
              'new_value', cf.new_value
            ) order by cf.field_key)
            from public.pharmacy_catalog_change_fields cf
            where cf.event_id = f.event_id
          ), '[]'::jsonb)
        end
      ) as item
    from filtered f
    order by f.occurred_at desc, f.row_id desc
    limit v_limit offset v_offset
  )
  select c.total,
         coalesce((select jsonb_agg(item order by occurred_at desc, row_id desc) from page), '[]'::jsonb)
    into v_total, v_items
  from counted c;

  return jsonb_build_object(
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset,
    'items', v_items
  );
end;
$$;

revoke all on function public.ff_catalog_history_list_v1(
  uuid, text, timestamptz, timestamptz, uuid, text, text, text, text, integer, integer
) from public;
grant execute on function public.ff_catalog_history_list_v1(
  uuid, text, timestamptz, timestamptz, uuid, text, text, text, text, integer, integer
) to authenticated;

create or replace function public.ff_catalog_history_product_v1(
  p_pharmacy_id uuid,
  p_product_id uuid,
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_total integer;
  v_items jsonb;
begin
  if auth.uid() is null then
    raise exception 'catalog_history: sesión requerida' using errcode = '42501';
  end if;
  if not public.ff_catalog_history_can_read(p_pharmacy_id) then
    raise exception 'catalog_history: no autorizado' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.pharmacy_products p
    where p.id = p_product_id and p.pharmacy_id = p_pharmacy_id
  ) and not exists (
    select 1 from public.pharmacy_catalog_change_events e
    where e.product_id = p_product_id and e.pharmacy_id = p_pharmacy_id
  ) then
    return jsonb_build_object('total', 0, 'items', '[]'::jsonb);
  end if;

  select count(*)::integer into v_total
  from public.pharmacy_catalog_change_events e
  where e.pharmacy_id = p_pharmacy_id
    and e.product_id = p_product_id;

  select coalesce(jsonb_agg(item order by occurred_at desc, event_id desc), '[]'::jsonb)
    into v_items
  from (
    select
      e.occurred_at,
      e.id as event_id,
      jsonb_build_object(
        'event_id', e.id,
        'occurred_at', e.occurred_at,
        'actor_display_name', coalesce(e.actor_display_name, 'Información no disponible'),
        'actor_role_key', e.actor_role_key,
        'operation_type', e.operation_type,
        'origin', e.origin,
        'import_job_id', e.import_job_id,
        'source_filename', j.source_filename,
        'fields', coalesce((
          select jsonb_agg(jsonb_build_object(
            'field_key', f.field_key,
            'old_value', f.old_value,
            'new_value', f.new_value
          ) order by f.field_key)
          from public.pharmacy_catalog_change_fields f
          where f.event_id = e.id
        ), '[]'::jsonb)
      ) as item
    from public.pharmacy_catalog_change_events e
    left join public.pharmacy_catalog_import_jobs j on j.id = e.import_job_id
    where e.pharmacy_id = p_pharmacy_id
      and e.product_id = p_product_id
    order by e.occurred_at desc, e.id desc
    limit v_limit offset v_offset
  ) page;

  return jsonb_build_object(
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset,
    'items', v_items
  );
end;
$$;

revoke all on function public.ff_catalog_history_product_v1(
  uuid, uuid, integer, integer
) from public;
grant execute on function public.ff_catalog_history_product_v1(
  uuid, uuid, integer, integer
) to authenticated;

create or replace function public.ff_catalog_history_import_detail_v1(
  p_pharmacy_id uuid,
  p_job_id uuid,
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_job public.pharmacy_catalog_import_jobs%rowtype;
  v_total integer;
  v_items jsonb;
  v_actor record;
  v_has_items boolean;
  v_has_events boolean;
begin
  if auth.uid() is null then
    raise exception 'catalog_history: sesión requerida' using errcode = '42501';
  end if;
  if not public.ff_catalog_history_can_read(p_pharmacy_id) then
    raise exception 'catalog_history: no autorizado' using errcode = '42501';
  end if;

  select * into v_job
  from public.pharmacy_catalog_import_jobs j
  where j.id = p_job_id and j.pharmacy_id = p_pharmacy_id;
  if v_job.id is null then
    raise exception 'catalog_history: importación no encontrada' using errcode = 'P0002';
  end if;

  select
    coalesce(
      nullif(btrim(p.full_name), ''),
      nullif(split_part(p.email, '@', 1), ''),
      'Información no disponible'
    ) as actor_display_name
    into v_actor
  from public.profiles p
  where p.id = v_job.created_by;

  select exists (
    select 1 from public.pharmacy_catalog_import_job_items i where i.job_id = p_job_id
  ) into v_has_items;
  select exists (
    select 1
    from public.pharmacy_catalog_change_events e
    where e.pharmacy_id = p_pharmacy_id
      and e.import_job_id = p_job_id
  ) into v_has_events;

  with job_items as (
    select
      i.row_index,
      i.action,
      i.payload,
      i.product_id,
      e.id as event_id,
      coalesce(
        nullif(btrim(e.product_name), ''),
        nullif(btrim(i.payload ->> 'name'), ''),
        nullif(btrim(p.name), ''),
        'Información no disponible'
      ) as product_name,
      coalesce(e.product_sku, p.sku, nullif(btrim(i.payload ->> 'sku'), '')) as product_sku,
      coalesce(e.product_ean, p.ean, nullif(btrim(i.payload ->> 'ean'), '')) as product_ean,
      coalesce(
        e.product_national_code,
        p.national_code,
        nullif(btrim(i.payload ->> 'national_code'), '')
      ) as product_national_code,
      case
        when i.action in ('skip', 'error', 'unchanged') then i.action
        when e.id is null and i.action = 'update' then 'unchanged'
        else coalesce(e.operation_type, i.action)
      end as operation_type,
      case
        when i.action = 'skip' then 'skipped'
        when i.action = 'error' then 'error'
        when i.action = 'unchanged' then 'unchanged'
        when e.id is null and i.action = 'update' then 'unchanged'
        else 'applied'
      end as result_key,
      nullif(btrim(i.payload ->> 'reason'), '') as skip_reason
    from public.pharmacy_catalog_import_job_items i
    left join public.pharmacy_products p
      on p.id = i.product_id and p.pharmacy_id = p_pharmacy_id
    left join public.pharmacy_catalog_change_events e
      on e.pharmacy_id = p_pharmacy_id
     and e.import_job_id = p_job_id
     and e.origin = 'import'
     and e.product_id is not distinct from i.product_id
    where i.job_id = p_job_id
  ),
  event_fallback as (
    select
      100000 + row_number() over (order by e.occurred_at, e.id) as row_index,
      e.operation_type as action,
      '{}'::jsonb as payload,
      e.product_id,
      e.id as event_id,
      coalesce(e.product_name, 'Información no disponible') as product_name,
      e.product_sku,
      e.product_ean,
      e.product_national_code,
      e.operation_type,
      'applied'::text as result_key,
      null::text as skip_reason
    from public.pharmacy_catalog_change_events e
    where e.pharmacy_id = p_pharmacy_id
      and e.import_job_id = p_job_id
      and e.origin = 'import'
      and not v_has_items
  ),
  revert_items as (
    select
      200000 + row_number() over (order by e.occurred_at, e.id) as row_index,
      'revert'::text as action,
      '{}'::jsonb as payload,
      e.product_id,
      e.id as event_id,
      coalesce(e.product_name, 'Información no disponible') as product_name,
      e.product_sku,
      e.product_ean,
      e.product_national_code,
      'revert'::text as operation_type,
      'reverted'::text as result_key,
      null::text as skip_reason
    from public.pharmacy_catalog_change_events e
    where e.pharmacy_id = p_pharmacy_id
      and e.import_job_id = p_job_id
      and e.origin = 'revert'
  ),
  base as (
    select * from job_items
    union all
    select * from event_fallback
    union all
    select * from revert_items
  ),
  expanded as (
    select
      b.row_index,
      b.event_id,
      b.product_name,
      b.product_sku,
      b.product_ean,
      b.product_national_code,
      b.operation_type,
      b.result_key,
      b.skip_reason,
      f.field_key,
      f.old_value,
      f.new_value,
      coalesce(f.field_key, '') as field_ord
    from base b
    left join public.pharmacy_catalog_change_fields f on f.event_id = b.event_id
  ),
  counted as (
    select count(*)::integer as total from expanded
  ),
  page as (
    select
      x.row_index,
      x.field_ord,
      x.event_id,
      jsonb_build_object(
        'event_id', x.event_id,
        'product_name', x.product_name,
        'product_sku', x.product_sku,
        'product_ean', x.product_ean,
        'product_national_code', x.product_national_code,
        'operation_type', x.operation_type,
        'result_key', x.result_key,
        'skip_reason', x.skip_reason,
        'field_key', x.field_key,
        'old_value', x.old_value,
        'new_value', x.new_value
      ) as item
    from expanded x
    order by x.row_index, x.field_ord, x.event_id
    limit v_limit offset v_offset
  )
  select
    c.total,
    coalesce(
      (select jsonb_agg(item order by row_index, field_ord, event_id) from page),
      '[]'::jsonb
    )
    into v_total, v_items
  from counted c;

  return jsonb_build_object(
    'job', jsonb_build_object(
      'id', v_job.id,
      'status', v_job.status,
      'source_filename', v_job.source_filename,
      'created_at', v_job.created_at,
      'finished_at', v_job.finished_at,
      'created_by', v_job.created_by,
      'actor_display_name', coalesce(v_actor.actor_display_name, 'Información no disponible'),
      'summary', v_job.summary
    ),
    'detail_available', v_has_items or v_has_events,
    'total', coalesce(v_total, 0),
    'limit', v_limit,
    'offset', v_offset,
    'items', coalesce(v_items, '[]'::jsonb)
  );
end;
$$;

revoke all on function public.ff_catalog_history_import_detail_v1(
  uuid, uuid, integer, integer
) from public;
grant execute on function public.ff_catalog_history_import_detail_v1(
  uuid, uuid, integer, integer
) to authenticated;

create or replace function public.ff_catalog_history_actors_v1(p_pharmacy_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null then
    raise exception 'catalog_history: sesión requerida' using errcode = '42501';
  end if;
  if not public.ff_catalog_history_can_read(p_pharmacy_id) then
    raise exception 'catalog_history: no autorizado' using errcode = '42501';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.actor_profile_id,
      'name', s.actor_display_name
    ) order by s.actor_display_name)
    from (
      select distinct e.actor_profile_id, e.actor_display_name
      from public.pharmacy_catalog_change_events e
      where e.pharmacy_id = p_pharmacy_id
        and e.actor_profile_id is not null
      union
      select distinct j.created_by, coalesce(
        nullif(btrim(p.full_name), ''),
        nullif(split_part(p.email, '@', 1), ''),
        'Información no disponible'
      )
      from public.pharmacy_catalog_import_jobs j
      left join public.profiles p on p.id = j.created_by
      where j.pharmacy_id = p_pharmacy_id
        and j.created_by is not null
    ) s
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.ff_catalog_history_actors_v1(uuid) from public;
grant execute on function public.ff_catalog_history_actors_v1(uuid) to authenticated;

create or replace function public.ff_catalog_import_revert_preview_v1(
  p_pharmacy_id uuid,
  p_job_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_job public.pharmacy_catalog_import_jobs%rowtype;
begin
  if auth.uid() is null then
    raise exception 'catalog_history: sesión requerida' using errcode = '42501';
  end if;
  if not (
    public.ff_has_platform_permission('platform.pharmacies.write')
    or (
      public.ff_has_pharmacy_permission(p_pharmacy_id, 'catalog.manage')
      and public.ff_pharmacy_is_operable(p_pharmacy_id)
    )
  ) then
    raise exception 'catalog_permission: se requiere catalog.manage'
      using errcode = '42501';
  end if;

  select * into v_job
  from public.pharmacy_catalog_import_jobs j
  where j.id = p_job_id and j.pharmacy_id = p_pharmacy_id;
  if v_job.id is null then
    raise exception 'catalog_history: importación no encontrada' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'job_id', v_job.id,
    'status', v_job.status,
    'source_filename', v_job.source_filename,
    'affected', coalesce((
      select jsonb_agg(jsonb_build_object(
        'product_id', p.id,
        'name', p.name
      ) order by p.name)
      from public.pharmacy_catalog_import_job_items i
      join public.pharmacy_products p on p.id = i.product_id
      where i.job_id = p_job_id
        and i.action = 'create'
        and p.pharmacy_id = p_pharmacy_id
        and p.source = 'import'
        and p.is_active
        and p.updated_at <= p.created_at + interval '1 second'
    ), '[]'::jsonb),
    'excluded', coalesce((
      select jsonb_agg(jsonb_build_object(
        'product_id', p.id,
        'name', p.name,
        'reason', case
          when p.is_active is false then 'already_inactive'
          when p.updated_at > p.created_at + interval '1 second' then 'edited_later'
          else 'not_eligible'
        end
      ) order by p.name)
      from public.pharmacy_catalog_import_job_items i
      join public.pharmacy_products p on p.id = i.product_id
      where i.job_id = p_job_id
        and i.action = 'create'
        and p.pharmacy_id = p_pharmacy_id
        and not (
          p.source = 'import'
          and p.is_active
          and p.updated_at <= p.created_at + interval '1 second'
        )
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.ff_catalog_import_revert_preview_v1(uuid, uuid) from public;
grant execute on function public.ff_catalog_import_revert_preview_v1(uuid, uuid)
  to authenticated;

-- Sincroniza availability tras importación con origen import (misma regla que la app).
create or replace function public.ff_pharmacy_products_sync_import_availability_v1(
  p_pharmacy_id uuid,
  p_job_id uuid,
  p_rows jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_row jsonb;
  v_status text;
  v_id uuid;
  v_updated integer := 0;
begin
  if auth.uid() is null then
    raise exception 'catalog_import: sesión requerida' using errcode = '42501';
  end if;
  if not (
    public.ff_has_platform_permission('platform.pharmacies.write')
    or (
      public.ff_has_pharmacy_permission(p_pharmacy_id, 'catalog.manage')
      and public.ff_pharmacy_is_operable(p_pharmacy_id)
    )
  ) then
    raise exception 'catalog_permission: se requiere catalog.manage'
      using errcode = '42501';
  end if;

  perform set_config('ff.catalog_origin', 'import', true);
  perform set_config('ff.catalog_import_job_id', p_job_id::text, true);
  perform set_config('ff.catalog_group_id', p_job_id::text, true);

  for v_row in select value from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb))
  loop
    v_status := v_row ->> 'availability_status';
    if v_status is null then
      continue;
    end if;
    v_id := nullif(v_row ->> 'product_id', '')::uuid;
    if v_id is null then
      continue;
    end if;
    update public.pharmacy_products p
    set availability_status = v_status
    where p.id = v_id
      and p.pharmacy_id = p_pharmacy_id
      and p.source in ('manual', 'import')
      and p.availability_status is distinct from 'unavailable'
      and p.availability_status is distinct from v_status;
    if found then
      v_updated := v_updated + 1;
    end if;
  end loop;

  return jsonb_build_object('updated', v_updated);
end;
$$;

revoke all on function public.ff_pharmacy_products_sync_import_availability_v1(
  uuid, uuid, jsonb
) from public;
grant execute on function public.ff_pharmacy_products_sync_import_availability_v1(
  uuid, uuid, jsonb
) to authenticated;

-- -----------------------------------------------------------------------------
-- 6) RPC 090 con contexto de origen (misma lógica de negocio)
--     Una coincidencia sin cambios efectivos no escribe el producto ni genera
--     auditoría: queda registrada como unchanged y no suma Actualizados.
-- -----------------------------------------------------------------------------
alter table public.pharmacy_catalog_import_job_items
  drop constraint if exists pharmacy_catalog_import_job_items_action_check;
alter table public.pharmacy_catalog_import_job_items
  add constraint pharmacy_catalog_import_job_items_action_check
  check (action in ('create', 'update', 'unchanged', 'skip', 'error'));

create or replace function public.ff_pharmacy_products_import_batch_v1(
  p_pharmacy_id uuid,
  p_rows jsonb,
  p_job_id uuid default null,
  p_source_filename text default null,
  p_finalize boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid uuid := auth.uid();
  v_job_id uuid;
  v_job_pharmacy uuid;
  v_job_status text;
  v_row jsonb;
  v_ord integer;
  v_idx integer;
  v_name text;
  v_sku text;
  v_ean text;
  v_cn text;
  v_brand text;
  v_lab text;
  v_category text;
  v_family text;
  v_subfamily text;
  v_desc text;
  v_price numeric;
  v_stock integer;
  v_min_stock integer;
  v_price_provided boolean;
  v_stock_provided boolean;
  v_min_stock_provided boolean;
  v_cat_id uuid;
  v_match_id uuid;
  v_match_source text;
  v_new_id uuid;
  v_created integer := 0;
  v_updated integer := 0;
  v_unchanged integer := 0;
  v_skipped integer := 0;
  v_errors integer := 0;
  v_replayed integer := 0;
  v_error_rows jsonb := '[]'::jsonb;
  v_skip_reason text;
  v_category_in text;
  v_cur_name text;
  v_cur_sku text;
  v_cur_ean text;
  v_cur_cn text;
  v_cur_brand text;
  v_cur_category text;
  v_cur_family text;
  v_cur_desc text;
  v_cur_price numeric;
  v_cur_stock integer;
  v_cur_min_stock integer;
  v_cur_availability text;
  v_next_availability text;
  v_noop boolean;
begin
  if v_uid is null then
    raise exception 'catalog_import: sesión requerida'
      using errcode = '42501';
  end if;

  if p_pharmacy_id is null then
    raise exception 'catalog_import: pharmacy_id requerido'
      using errcode = '22023';
  end if;

  -- Permiso: plataforma (escritura) o catalog.manage con farmacia operable.
  if not (
    public.ff_has_platform_permission('platform.pharmacies.write')
    or (
      public.ff_has_pharmacy_permission(p_pharmacy_id, 'catalog.manage')
      and public.ff_pharmacy_is_operable(p_pharmacy_id)
    )
  ) then
    raise exception 'catalog_permission: se requiere catalog.manage'
      using errcode = '42501';
  end if;

  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'catalog_import: p_rows debe ser un array jsonb'
      using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) = 0 then
    raise exception 'catalog_import: sin filas'
      using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 500 then
    raise exception 'catalog_import: máximo 500 filas por llamada'
      using errcode = '22023';
  end if;

  -- Job (idempotente por p_job_id).
  v_job_id := coalesce(p_job_id, gen_random_uuid());
  insert into public.pharmacy_catalog_import_jobs (
    id, pharmacy_id, status, source_filename, created_by
  )
  values (
    v_job_id, p_pharmacy_id, 'running', nullif(btrim(p_source_filename), ''), v_uid
  )
  on conflict (id) do nothing;

  -- Serializa batches concurrentes del mismo job.
  select j.pharmacy_id, j.status
    into v_job_pharmacy, v_job_status
  from public.pharmacy_catalog_import_jobs j
  where j.id = v_job_id
  for update;

  if v_job_pharmacy is distinct from p_pharmacy_id then
    raise exception 'catalog_import: el job pertenece a otra farmacia'
      using errcode = '42501';
  end if;
  if v_job_status in ('reverted', 'partially_reverted', 'failed') then
    raise exception 'catalog_import: job cerrado (%)', v_job_status
      using errcode = '22023';
  end if;

  -- 157: origen de auditoría en la misma transacción que la escritura.
  perform set_config('ff.catalog_origin', 'import', true);
  perform set_config('ff.catalog_import_job_id', v_job_id::text, true);
  perform set_config('ff.catalog_group_id', v_job_id::text, true);

  for v_row, v_ord in
    select e.value, e.ordinality::integer
    from jsonb_array_elements(p_rows) with ordinality as e(value, ordinality)
  loop
    v_idx := coalesce((v_row ->> 'row_index')::integer, v_ord);

    -- Replay: fila ya aplicada en una llamada anterior del mismo job.
    if exists (
      select 1
      from public.pharmacy_catalog_import_job_items i
      where i.job_id = v_job_id
        and i.row_index = v_idx
        and i.action in ('create', 'update', 'unchanged', 'skip')
    ) then
      v_replayed := v_replayed + 1;
      continue;
    end if;

    begin
      v_name := nullif(btrim(v_row ->> 'name'), '');
      v_sku := nullif(btrim(v_row ->> 'sku'), '');
      v_ean := nullif(btrim(v_row ->> 'ean'), '');
      v_cn := nullif(btrim(v_row ->> 'national_code'), '');
      v_brand := nullif(btrim(v_row ->> 'brand'), '');
      v_lab := nullif(btrim(v_row ->> 'laboratory'), '');
      v_family := nullif(btrim(v_row ->> 'source_family'), '');
      v_subfamily := nullif(btrim(v_row ->> 'source_subfamily'), '');
      v_desc := nullif(btrim(v_row ->> 'description'), '');
      -- Misma regla que la app: sin categoría FF se conserva la familia origen.
      v_category := nullif(btrim(v_row ->> 'category'), '');
      v_category_in := v_category;
      v_price_provided := coalesce((v_row ->> 'price_provided')::boolean, false);
      v_stock_provided := coalesce((v_row ->> 'stock_provided')::boolean, false);
      v_min_stock_provided :=
        coalesce((v_row ->> 'min_stock_provided')::boolean, false);
      v_price := (v_row ->> 'price')::numeric;
      v_stock := (v_row ->> 'stock')::integer;
      v_min_stock := (v_row ->> 'min_stock')::integer;
      v_skip_reason := null;
      v_match_id := null;
      v_match_source := null;
      v_cat_id := null;

      if v_name is null or length(v_name) < 2 then
        v_skip_reason := 'nombre_invalido';
      end if;

      -- Matching dentro de la farmacia: ean > código nacional > sku.
      if v_skip_reason is null then
        if v_ean is not null then
          select p.id, p.source into v_match_id, v_match_source
          from public.pharmacy_products p
          where p.pharmacy_id = p_pharmacy_id and p.ean = v_ean
          limit 1;
        end if;
        if v_match_id is null and v_cn is not null then
          select p.id, p.source into v_match_id, v_match_source
          from public.pharmacy_products p
          where p.pharmacy_id = p_pharmacy_id and p.national_code = v_cn
          limit 1;
          if v_match_id is null then
            -- Compatibilidad: CN guardado antes como sku o ean.
            select p.id, p.source into v_match_id, v_match_source
            from public.pharmacy_products p
            where p.pharmacy_id = p_pharmacy_id
              and (p.sku = v_cn or p.ean = v_cn)
            limit 1;
          end if;
        end if;
        if v_match_id is null and v_sku is not null then
          select p.id, p.source into v_match_id, v_match_source
          from public.pharmacy_products p
          where p.pharmacy_id = p_pharmacy_id and p.sku = v_sku
          limit 1;
        end if;

        if v_match_id is not null and v_match_source not in ('manual', 'import') then
          v_skip_reason := 'producto_no_editable_' || v_match_source;
        end if;
      end if;

      if v_skip_reason is not null then
        insert into public.pharmacy_catalog_import_job_items
          (job_id, product_id, row_index, action, payload)
        values (
          v_job_id, v_match_id, v_idx, 'skip',
          v_row || jsonb_build_object('reason', v_skip_reason)
        )
        on conflict (job_id, row_index) do update
          set product_id = excluded.product_id,
              action = excluded.action,
              payload = excluded.payload;
        v_skipped := v_skipped + 1;
        continue;
      end if;

      -- Categoría oficial: nombre/slug FF, alias legacy o equivalencia confirmada.
      if v_category is not null then
        select c.id into v_cat_id
        from public.ff_catalog_categories c
        where c.is_commercial
          and (lower(c.name) = lower(v_category) or c.slug = lower(v_category))
        limit 1;
        if v_cat_id is null then
          select c.id into v_cat_id
          from public.ff_catalog_category_aliases a
          join public.ff_catalog_categories c on c.slug = a.category_slug
          where lower(a.legacy_name) = lower(v_category)
          limit 1;
        end if;
      elsif v_family is not null then
        select e.category_id into v_cat_id
        from public.pharmacy_category_import_equivalences e
        where e.pharmacy_id = p_pharmacy_id
          and lower(e.source_family) = lower(v_family)
          and (
            e.source_subfamily is null
            or lower(e.source_subfamily) = lower(coalesce(v_subfamily, ''))
          )
        order by (e.source_subfamily is not null) desc
        limit 1;
      end if;

      -- Texto legacy de categoría: la categoría FF o, si no, la familia origen.
      v_category := coalesce(v_category, v_family);

      if v_match_id is not null then
        select
          p.name, p.sku, p.ean, p.national_code, p.brand, p.category,
          p.source_family, p.description, p.price, p.stock, p.min_stock,
          p.availability_status
        into
          v_cur_name, v_cur_sku, v_cur_ean, v_cur_cn, v_cur_brand, v_cur_category,
          v_cur_family, v_cur_desc, v_cur_price, v_cur_stock, v_cur_min_stock,
          v_cur_availability
        from public.pharmacy_products p
        where p.id = v_match_id
          and p.pharmacy_id = p_pharmacy_id;

        v_next_availability := v_cur_availability;
        if v_stock_provided and v_stock is not null
           and v_cur_availability is distinct from 'unavailable' then
          v_next_availability := case
            when v_stock > 0 then 'available'
            else 'on_request'
          end;
        end if;

        -- Misma semántica que la vista previa: celda vacía no pisa el valor actual.
        v_noop :=
          lower(btrim(coalesce(v_cur_name, ''))) = lower(btrim(coalesce(v_name, '')))
          and (
            v_sku is null
            or lower(btrim(coalesce(v_cur_sku, ''))) = lower(btrim(v_sku))
          )
          and (
            v_ean is null
            or lower(btrim(coalesce(v_cur_ean, ''))) = lower(btrim(v_ean))
          )
          and (
            v_cn is null
            or lower(btrim(coalesce(v_cur_cn, ''))) = lower(btrim(v_cn))
          )
          and (
            v_brand is null
            or lower(btrim(coalesce(v_cur_brand, ''))) = lower(btrim(v_brand))
          )
          and (
            v_category_in is null
            or lower(btrim(coalesce(v_cur_category, ''))) = lower(btrim(v_category_in))
          )
          and (
            v_family is null
            or lower(btrim(coalesce(v_cur_family, ''))) = lower(btrim(v_family))
          )
          and (
            v_desc is null
            or lower(btrim(coalesce(v_cur_desc, ''))) = lower(btrim(v_desc))
          )
          and (
            not v_price_provided
            or v_price is null
            or round(coalesce(v_cur_price, 0)::numeric, 2) = round(v_price, 2)
          )
          and (
            not v_stock_provided
            or v_stock is null
            or v_cur_stock is not distinct from v_stock
          )
          and (
            not v_min_stock_provided
            or v_min_stock is null
            or v_cur_min_stock is not distinct from v_min_stock
          )
          and (
            not v_stock_provided
            or v_stock is null
            or v_cur_availability is not distinct from v_next_availability
          );

        if v_noop then
          insert into public.pharmacy_catalog_import_job_items
            (job_id, product_id, row_index, action, payload)
          values (v_job_id, v_match_id, v_idx, 'unchanged', v_row)
          on conflict (job_id, row_index) do update
            set product_id = excluded.product_id,
                action = excluded.action,
                payload = excluded.payload;
          v_unchanged := v_unchanged + 1;
        else
        update public.pharmacy_products p
        set
          name = v_name,
          source = 'import',
          sku = coalesce(v_sku, p.sku),
          ean = coalesce(v_ean, p.ean),
          national_code = coalesce(v_cn, p.national_code),
          brand = coalesce(v_brand, p.brand),
          laboratory = coalesce(v_lab, p.laboratory),
          category = coalesce(v_category, p.category),
          source_family = coalesce(v_family, p.source_family),
          source_subfamily = coalesce(v_subfamily, p.source_subfamily),
          description = coalesce(v_desc, p.description),
          price = case
            when v_price_provided and v_price is not null then v_price
            else p.price
          end,
          stock = case
            when v_stock_provided and v_stock is not null then v_stock
            else p.stock
          end,
          min_stock = case
            when v_min_stock_provided and v_min_stock is not null then v_min_stock
            else p.min_stock
          end,
          category_id = coalesce(v_cat_id, p.category_id),
          classification_status = case
            when v_cat_id is not null then 'classified'
            when p.category_id is null
              and nullif(btrim(v_row ->> 'category'), '') is null
              and v_family is not null then 'pending_classification'
            else p.classification_status
          end,
          updated_by = v_uid
        where p.id = v_match_id
          and p.pharmacy_id = p_pharmacy_id
          and p.source in ('manual', 'import');

        insert into public.pharmacy_catalog_import_job_items
          (job_id, product_id, row_index, action, payload)
        values (v_job_id, v_match_id, v_idx, 'update', v_row)
        on conflict (job_id, row_index) do update
          set product_id = excluded.product_id,
              action = excluded.action,
              payload = excluded.payload;
        v_updated := v_updated + 1;
        end if;
      else
        insert into public.pharmacy_products (
          pharmacy_id, sku, ean, national_code, name, description, brand,
          laboratory, category, source_family, source_subfamily,
          price, stock, min_stock, is_active, is_featured, source,
          availability_status, category_id, classification_status,
          created_by, updated_by
        )
        values (
          p_pharmacy_id, v_sku, v_ean, v_cn, v_name, v_desc, v_brand,
          v_lab, v_category, v_family, v_subfamily,
          case when v_price_provided and v_price is not null then v_price else 0 end,
          case when v_stock_provided and v_stock is not null then v_stock else 0 end,
          case
            when v_min_stock_provided and v_min_stock is not null then v_min_stock
            else 0
          end,
          true, false, 'import',
          'available', v_cat_id,
          case
            when v_cat_id is not null then 'classified'
            when v_family is not null then 'pending_classification'
            else null
          end,
          v_uid, v_uid
        )
        returning id into v_new_id;

        insert into public.pharmacy_catalog_import_job_items
          (job_id, product_id, row_index, action, payload)
        values (v_job_id, v_new_id, v_idx, 'create', v_row)
        on conflict (job_id, row_index) do update
          set product_id = excluded.product_id,
              action = excluded.action,
              payload = excluded.payload;
        v_created := v_created + 1;
      end if;
    exception when others then
      -- La subtransacción de este bloque se revierte; el resto del batch sigue.
      v_errors := v_errors + 1;
      v_error_rows := v_error_rows || jsonb_build_array(
        jsonb_build_object('row_index', v_idx, 'message', sqlerrm)
      );
      insert into public.pharmacy_catalog_import_job_items
        (job_id, product_id, row_index, action, payload)
      values (
        v_job_id, null, v_idx, 'error',
        jsonb_build_object('row', v_row, 'error', sqlerrm)
      )
      on conflict (job_id, row_index) do update
        set product_id = null,
            action = 'error',
            payload = excluded.payload;
    end;
  end loop;

  update public.pharmacy_catalog_import_jobs j
  set
    summary = jsonb_build_object(
      'created', coalesce((j.summary ->> 'created')::integer, 0) + v_created,
      'updated', coalesce((j.summary ->> 'updated')::integer, 0) + v_updated,
      'unchanged', coalesce((j.summary ->> 'unchanged')::integer, 0) + v_unchanged,
      'processed', coalesce((j.summary ->> 'processed')::integer, 0)
        + v_created + v_updated + v_unchanged + v_skipped + v_errors,
      'skipped', coalesce((j.summary ->> 'skipped')::integer, 0) + v_skipped,
      'errors', coalesce((j.summary ->> 'errors')::integer, 0) + v_errors,
      'batches', coalesce((j.summary ->> 'batches')::integer, 0) + 1
    ),
    status = case when p_finalize then 'completed' else j.status end,
    finished_at = case when p_finalize then now() else j.finished_at end,
    source_filename = coalesce(j.source_filename, nullif(btrim(p_source_filename), ''))
  where j.id = v_job_id;

  return jsonb_build_object(
    'job_id', v_job_id,
    'created', v_created,
    'updated', v_updated,
    'unchanged', v_unchanged,
    'skipped', v_skipped,
    'errors', v_errors,
    'replayed', v_replayed,
    'error_rows', v_error_rows
  );
end;
$$;

create or replace function public.ff_pharmacy_products_import_revert_v1(
  p_job_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid uuid := auth.uid();
  v_pharmacy_id uuid;
  v_created_total integer;
  v_reverted integer;
  v_modified integer;
  v_already_inactive integer;
  v_status text;
begin
  if v_uid is null then
    raise exception 'catalog_import: sesión requerida'
      using errcode = '42501';
  end if;
  if p_job_id is null then
    raise exception 'catalog_import: job_id requerido'
      using errcode = '22023';
  end if;

  select j.pharmacy_id into v_pharmacy_id
  from public.pharmacy_catalog_import_jobs j
  where j.id = p_job_id
  for update;

  if v_pharmacy_id is null then
    raise exception 'catalog_import: job no encontrado'
      using errcode = 'P0002';
  end if;

  if not (
    public.ff_has_platform_permission('platform.pharmacies.write')
    or (
      public.ff_has_pharmacy_permission(v_pharmacy_id, 'catalog.manage')
      and public.ff_pharmacy_is_operable(v_pharmacy_id)
    )
  ) then
    raise exception 'catalog_permission: se requiere catalog.manage'
      using errcode = '42501';
  end if;


  -- 157: la reversión queda registrada como operación nueva; el job original no se borra.
  perform set_config('ff.catalog_origin', 'revert', true);
  perform set_config('ff.catalog_import_job_id', p_job_id::text, true);
  perform set_config('ff.catalog_group_id', gen_random_uuid()::text, true);

  select count(*)::integer into v_created_total
  from public.pharmacy_catalog_import_job_items i
  where i.job_id = p_job_id
    and i.action = 'create'
    and i.product_id is not null;

  with candidates as (
    select p.id
    from public.pharmacy_catalog_import_job_items i
    join public.pharmacy_products p on p.id = i.product_id
    where i.job_id = p_job_id
      and i.action = 'create'
      and p.pharmacy_id = v_pharmacy_id
      and p.source = 'import'
      and p.is_active
      and p.updated_at <= p.created_at + interval '1 second'
    for update of p
  ),
  upd as (
    update public.pharmacy_products p
    set is_active = false,
        updated_by = v_uid
    from candidates c
    where p.id = c.id
    returning p.id
  )
  select count(*)::integer into v_reverted from upd;

  select count(*)::integer into v_already_inactive
  from public.pharmacy_catalog_import_job_items i
  join public.pharmacy_products p on p.id = i.product_id
  where i.job_id = p_job_id
    and i.action = 'create'
    and not p.is_active;

  -- Creados por el job que siguen activos (editados después): no se tocan.
  select count(*)::integer into v_modified
  from public.pharmacy_catalog_import_job_items i
  join public.pharmacy_products p on p.id = i.product_id
  where i.job_id = p_job_id
    and i.action = 'create'
    and p.is_active;

  v_status := case when v_modified = 0 then 'reverted' else 'partially_reverted' end;

  update public.pharmacy_catalog_import_jobs j
  set
    status = v_status,
    finished_at = coalesce(j.finished_at, now()),
    summary = j.summary || jsonb_build_object(
      'revert', jsonb_build_object(
        'at', now(),
        'by', v_uid,
        'reverted', v_reverted,
        'kept_active_modified', v_modified
      )
    )
  where j.id = p_job_id;

  perform public.ff_catalog_history_record_revert_group_v1(
    v_pharmacy_id,
    p_job_id,
    v_uid,
    v_reverted,
    v_modified
  );

  return jsonb_build_object(
    'job_id', p_job_id,
    'status', v_status,
    'created_by_job', v_created_total,
    'reverted', v_reverted,
    'already_inactive', v_already_inactive - v_reverted,
    'kept_active_modified', v_modified
  );
end;
$$;

comment on function public.ff_pharmacy_products_import_batch_v1(
  uuid, jsonb, uuid, text, boolean
) is
  '157: upsert batch de catálogo. Las coincidencias sin cambios efectivos no escriben el producto y se cuentan como unchanged.';

comment on function public.ff_pharmacy_products_import_revert_v1(uuid) is
  '157: revert suave 090. Registra la reversión como operación nueva de historial.';

-- DOWN (desarrollo):
-- drop trigger if exists pharmacy_products_catalog_history on public.pharmacy_products;
-- drop function if exists public.ff_pharmacy_products_catalog_history_();
