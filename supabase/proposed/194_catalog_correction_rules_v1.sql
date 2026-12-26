-- 194_catalog_correction_rules_v1.sql
-- PROPUESTA. No aplicar sin autorización expresa de Pilar.
-- Correcciones manuales de clasificación y reglas con alcance limitado.
-- Una corrección queda como ejemplo: nunca crea ni aprueba una regla por sí sola.
-- No clasifica referencias del Maestro, no publica y no entrena modelos externos.
-- Reversión: supabase/proposed/194_catalog_correction_rules_v1.down.sql

do $$
begin
  if current_setting('ff.catalog_migration_authorization', true) is distinct from 'staging-autorizado' then
    raise exception 'catalog_staging_requires_explicit_authorization' using errcode = '42501';
  end if;
  if current_database() is distinct from current_setting('ff.catalog_target_database', true) then
    raise exception 'catalog_staging_database_mismatch' using errcode = '42501';
  end if;
end $$;

create table public.ff_catalog_classification_corrections (
  id uuid primary key default gen_random_uuid(),
  import_id uuid,
  row_id uuid,
  product_key text not null,
  product_name text not null,
  brand text,
  laboratory text,
  previous_value jsonb not null,
  new_value jsonb not null,
  evidence text,
  reason text,
  author_id uuid not null,
  author_name text not null,
  created_at timestamptz not null default now()
);

create table public.ff_catalog_classification_rules (
  id uuid primary key default gen_random_uuid(),
  correction_id uuid not null references public.ff_catalog_classification_corrections (id) on delete restrict,
  scope text not null check (scope in ('product', 'range', 'brand', 'laboratory', 'general')),
  scope_value text,
  name_condition text,
  new_value jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'inactive', 'reverted')),
  reason text,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (scope = 'general' or nullif(btrim(scope_value), '') is not null),
  check (scope in ('product', 'range') or nullif(btrim(name_condition), '') is not null),
  check (scope <> 'general' or nullif(btrim(reason), '') is not null)
);

create table public.ff_catalog_classification_rule_audit (
  id uuid primary key default gen_random_uuid(),
  rule_id uuid not null references public.ff_catalog_classification_rules (id) on delete restrict,
  previous_status text,
  new_status text not null,
  reason text,
  actor_id uuid not null,
  actor_name text not null,
  created_at timestamptz not null default now()
);

create index ff_catalog_classification_corrections_created_idx
  on public.ff_catalog_classification_corrections (created_at desc);
create index ff_catalog_classification_rules_status_idx
  on public.ff_catalog_classification_rules (status, created_at desc);

alter table public.ff_catalog_classification_corrections enable row level security;
alter table public.ff_catalog_classification_rules enable row level security;
alter table public.ff_catalog_classification_rule_audit enable row level security;

-- Sin políticas ni permisos directos: solo se accede mediante las funciones.
revoke all on public.ff_catalog_classification_corrections from public, anon, authenticated;
revoke all on public.ff_catalog_classification_rules from public, anon, authenticated;
revoke all on public.ff_catalog_classification_rule_audit from public, anon, authenticated;

create function public.ff_classification_actor_v1()
returns table (actor_id uuid, actor_name text)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.ff_has_platform_permission('platform.pharmacies.write') then
    raise exception 'classification_forbidden' using errcode = '42501';
  end if;
  actor_id := nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  if actor_id is null then
    raise exception 'classification_forbidden' using errcode = '42501';
  end if;
  select coalesce(nullif(btrim(p.full_name), ''), p.email, 'SuperAdmin') into actor_name
    from public.profiles p where p.id = actor_id;
  actor_name := coalesce(actor_name, 'SuperAdmin');
  return next;
end;
$$;

create function public.ff_classification_record_v1(
  p_import_id uuid, p_row_id uuid, p_product_key text, p_product_name text,
  p_brand text, p_laboratory text, p_previous jsonb, p_new jsonb,
  p_evidence text default null, p_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor record;
  v_id uuid;
begin
  select * into v_actor from public.ff_classification_actor_v1();
  if nullif(btrim(p_product_key), '') is null or nullif(btrim(p_product_name), '') is null then
    raise exception 'classification_product_required';
  end if;
  if p_new is null or p_previous is null or p_new = p_previous then
    raise exception 'classification_without_change';
  end if;
  insert into public.ff_catalog_classification_corrections (
    import_id, row_id, product_key, product_name, brand, laboratory,
    previous_value, new_value, evidence, reason, author_id, author_name
  ) values (
    p_import_id, p_row_id, btrim(p_product_key), btrim(p_product_name),
    nullif(btrim(p_brand), ''), nullif(btrim(p_laboratory), ''), p_previous, p_new,
    nullif(btrim(p_evidence), ''), nullif(btrim(p_reason), ''), v_actor.actor_id, v_actor.actor_name
  ) returning id into v_id;
  return v_id;
end;
$$;

create function public.ff_classification_rule_propose_v1(
  p_correction_id uuid, p_scope text, p_range text default null,
  p_name_condition text default null, p_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor record;
  v_row public.ff_catalog_classification_corrections%rowtype;
  v_scope_value text;
  v_id uuid;
begin
  select * into v_actor from public.ff_classification_actor_v1();
  select * into v_row from public.ff_catalog_classification_corrections where id = p_correction_id;
  if not found then raise exception 'classification_correction_missing'; end if;
  if not exists (
    select 1 from public.ff_catalog_categories c
     where c.name = v_row.new_value ->> 'category' and c.is_commercial and c.status = 'active'
  ) then
    raise exception 'classification_category_not_official';
  end if;
  v_scope_value := case p_scope
    when 'product' then v_row.product_key
    when 'range' then nullif(btrim(p_range), '')
    when 'brand' then v_row.brand
    when 'laboratory' then v_row.laboratory
    when 'general' then null
  end;
  if p_scope is null or p_scope not in ('product', 'range', 'brand', 'laboratory', 'general') then
    raise exception 'classification_scope';
  end if;
  if p_scope <> 'general' and v_scope_value is null then
    raise exception 'classification_scope_value_required';
  end if;
  if p_scope in ('brand', 'laboratory', 'general') and nullif(btrim(p_name_condition), '') is null then
    raise exception 'classification_condition_required';
  end if;
  if p_scope = 'general' and nullif(btrim(p_reason), '') is null then
    raise exception 'classification_reason_required';
  end if;
  insert into public.ff_catalog_classification_rules (
    correction_id, scope, scope_value, name_condition, new_value, reason, created_by
  ) values (
    v_row.id, p_scope, v_scope_value, nullif(btrim(p_name_condition), ''), v_row.new_value,
    nullif(btrim(p_reason), ''), v_actor.actor_id
  ) returning id into v_id;
  insert into public.ff_catalog_classification_rule_audit (rule_id, new_status, reason, actor_id, actor_name)
  values (v_id, 'pending', nullif(btrim(p_reason), ''), v_actor.actor_id, v_actor.actor_name);
  return v_id;
end;
$$;

create function public.ff_classification_rule_decide_v1(p_rule_id uuid, p_status text, p_reason text default null)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor record;
  v_current text;
begin
  select * into v_actor from public.ff_classification_actor_v1();
  select status into v_current from public.ff_catalog_classification_rules where id = p_rule_id for update;
  if not found then raise exception 'classification_rule_missing'; end if;
  if not coalesce(
       (v_current = 'pending' and p_status in ('approved', 'rejected'))
    or (v_current = 'approved' and p_status in ('inactive', 'reverted'))
    or (v_current = 'inactive' and p_status in ('approved', 'reverted')), false) then
    raise exception 'classification_rule_transition';
  end if;
  update public.ff_catalog_classification_rules set status = p_status, updated_at = now() where id = p_rule_id;
  insert into public.ff_catalog_classification_rule_audit (rule_id, previous_status, new_status, reason, actor_id, actor_name)
  values (p_rule_id, v_current, p_status, nullif(btrim(p_reason), ''), v_actor.actor_id, v_actor.actor_name);
  return p_status;
end;
$$;

create function public.ff_classification_snapshot_v1()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.ff_catalog_platform_read() then
    raise exception 'classification_forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'corrections', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'productName', c.product_name, 'brand', c.brand, 'laboratory', c.laboratory,
        'previous', c.previous_value, 'next', c.new_value, 'evidence', c.evidence, 'reason', c.reason,
        'author', c.author_name, 'createdAt', c.created_at) order by c.created_at desc)
      from (select * from public.ff_catalog_classification_corrections order by created_at desc limit 100) c), '[]'::jsonb),
    'rules', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'correctionId', r.correction_id, 'scope', r.scope, 'scopeValue', r.scope_value,
        'condition', r.name_condition, 'value', r.new_value, 'status', r.status, 'reason', r.reason,
        'createdAt', r.created_at) order by r.created_at desc)
      from public.ff_catalog_classification_rules r), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object(
        'id', a.id, 'ruleId', a.rule_id, 'previous', a.previous_status, 'next', a.new_status,
        'reason', a.reason, 'author', a.actor_name, 'createdAt', a.created_at) order by a.created_at desc)
      from (select * from public.ff_catalog_classification_rule_audit order by created_at desc limit 100) a), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.ff_classification_actor_v1() from public, anon, authenticated;
revoke all on function public.ff_classification_record_v1(uuid, uuid, text, text, text, text, jsonb, jsonb, text, text) from public, anon;
revoke all on function public.ff_classification_rule_propose_v1(uuid, text, text, text, text) from public, anon;
revoke all on function public.ff_classification_rule_decide_v1(uuid, text, text) from public, anon;
revoke all on function public.ff_classification_snapshot_v1() from public, anon;
grant execute on function public.ff_classification_record_v1(uuid, uuid, text, text, text, text, jsonb, jsonb, text, text) to authenticated;
grant execute on function public.ff_classification_rule_propose_v1(uuid, text, text, text, text) to authenticated;
grant execute on function public.ff_classification_rule_decide_v1(uuid, text, text) to authenticated;
grant execute on function public.ff_classification_snapshot_v1() to authenticated;
