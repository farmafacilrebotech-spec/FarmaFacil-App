-- 193_catalog_taxonomy_expandable_v1.sql
-- Taxonomía ampliable del Maestro en STAGING.
-- Conserva las 26 categorías, las 5 subcategorías persistidas, los alias y los 100 FF-GEN.
-- No inserta las subcategorías propuestas de la fase 5.3.
-- No clasifica referencias comerciales. No publica. No toca farmacias ni producción.
-- Reversión: ver supabase/proposed/193_catalog_taxonomy_expandable_v1.down.sql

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

create table if not exists public.ff_catalog_product_types (
  id uuid primary key default gen_random_uuid(),
  subcategory_id uuid not null references public.ff_catalog_subcategories (id) on delete restrict,
  slug text not null,
  name text not null,
  status text not null default 'proposed'
    check (status in ('active', 'inactive', 'proposed')),
  generic_type_id text references public.ff_master_catalog_products (id) on delete set null,
  definition text,
  examples text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (subcategory_id, slug)
);

create table if not exists public.ff_catalog_taxonomy_proposals (
  id uuid primary key default gen_random_uuid(),
  node_kind text not null check (node_kind in ('category', 'subcategory', 'product_type')),
  parent_slug text,
  proposed_name text not null,
  proposed_slug text not null,
  evidence text,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected', 'reverted')),
  fictitious boolean not null default false,
  materialized_id uuid,
  created_by uuid,
  created_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  decision_reason text
);

create table if not exists public.ff_catalog_taxonomy_audit (
  id uuid primary key default gen_random_uuid(),
  action text not null check (action in ('create', 'update', 'deactivate', 'reassign', 'propose', 'accept', 'reject', 'revert')),
  node_kind text not null,
  node_id uuid,
  before_value jsonb,
  after_value jsonb,
  actor_id uuid,
  actor_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.ff_catalog_product_attributes (
  commercial_ref_id uuid not null references public.ff_catalog_commercial_refs (id) on delete cascade,
  attribute_key text not null check (attribute_key in (
    'purpose', 'application_zone', 'audience', 'skin_hair_type',
    'format', 'ingredients', 'related_needs', 'synonyms', 'search_terms'
  )),
  attribute_value text not null,
  provenance text not null,
  confidence numeric(5, 4),
  validated boolean not null default false,
  primary key (commercial_ref_id, attribute_key, attribute_value)
);

create index if not exists ff_catalog_taxonomy_proposals_status_idx
  on public.ff_catalog_taxonomy_proposals (status, created_at desc);
create index if not exists ff_catalog_taxonomy_audit_created_idx
  on public.ff_catalog_taxonomy_audit (created_at desc);
create index if not exists ff_catalog_product_types_sub_idx
  on public.ff_catalog_product_types (subcategory_id, status);

alter table public.ff_catalog_product_types enable row level security;
alter table public.ff_catalog_taxonomy_proposals enable row level security;
alter table public.ff_catalog_taxonomy_audit enable row level security;
alter table public.ff_catalog_product_attributes enable row level security;

drop policy if exists ff_catalog_product_types_select on public.ff_catalog_product_types;
create policy ff_catalog_product_types_select on public.ff_catalog_product_types
  for select to authenticated using (public.ff_catalog_platform_read());
drop policy if exists ff_catalog_product_types_write on public.ff_catalog_product_types;
create policy ff_catalog_product_types_write on public.ff_catalog_product_types
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_taxonomy_proposals_select on public.ff_catalog_taxonomy_proposals;
create policy ff_catalog_taxonomy_proposals_select on public.ff_catalog_taxonomy_proposals
  for select to authenticated using (public.ff_catalog_platform_read());
drop policy if exists ff_catalog_taxonomy_proposals_write on public.ff_catalog_taxonomy_proposals;
create policy ff_catalog_taxonomy_proposals_write on public.ff_catalog_taxonomy_proposals
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_taxonomy_audit_select on public.ff_catalog_taxonomy_audit;
create policy ff_catalog_taxonomy_audit_select on public.ff_catalog_taxonomy_audit
  for select to authenticated using (public.ff_catalog_platform_read());
drop policy if exists ff_catalog_taxonomy_audit_write on public.ff_catalog_taxonomy_audit;
create policy ff_catalog_taxonomy_audit_write on public.ff_catalog_taxonomy_audit
  for insert to authenticated
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_product_attributes_select on public.ff_catalog_product_attributes;
create policy ff_catalog_product_attributes_select on public.ff_catalog_product_attributes
  for select to authenticated using (public.ff_catalog_platform_read());
drop policy if exists ff_catalog_product_attributes_write on public.ff_catalog_product_attributes;
create policy ff_catalog_product_attributes_write on public.ff_catalog_product_attributes
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

create or replace function public.ff_taxonomy_slug(p_name text)
returns text
language sql
immutable
as $$
  select trim(both '_' from regexp_replace(
    lower(extensions.unaccent('extensions.unaccent'::regdictionary, btrim(coalesce(p_name, '')))),
    '[^a-z0-9]+', '_', 'g'
  ));
$$;

create or replace function public.ff_taxonomy_require_write()
returns uuid
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid;
begin
  if not public.ff_has_platform_permission('platform.pharmacies.write') then
    raise exception 'taxonomy_forbidden' using errcode = '42501';
  end if;
  v_actor := nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  return v_actor;
end;
$$;

create or replace function public.ff_taxonomy_snapshot_v1()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.ff_catalog_platform_read() then
    raise exception 'taxonomy_forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'slug', c.slug, 'name', c.name, 'status', c.status,
        'isCommercial', c.is_commercial, 'sortOrder', c.sort_order,
        'productCount', (
          select count(*) from public.ff_catalog_commercial_refs r where r.category_id = c.id
        )
      ) order by c.sort_order, c.name)
      from public.ff_catalog_categories c
    ), '[]'::jsonb),
    'subcategories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'categoryId', s.category_id, 'slug', s.slug, 'name', s.name,
        'status', s.status, 'sortOrder', s.sort_order,
        'productCount', (
          select count(*) from public.ff_catalog_commercial_refs r where r.subcategory_id = s.id
        )
      ) order by s.sort_order, s.name)
      from public.ff_catalog_subcategories s
    ), '[]'::jsonb),
    'productTypes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'subcategoryId', t.subcategory_id, 'slug', t.slug, 'name', t.name,
        'status', t.status, 'genericTypeId', t.generic_type_id
      ) order by t.name)
      from public.ff_catalog_product_types t
    ), '[]'::jsonb),
    'proposals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'kind', p.node_kind, 'parentSlug', p.parent_slug,
        'name', p.proposed_name, 'slug', p.proposed_slug, 'evidence', p.evidence,
        'status', p.status, 'fictitious', p.fictitious, 'materializedId', p.materialized_id,
        'createdAt', p.created_at, 'decidedAt', p.decided_at, 'reason', p.decision_reason
      ) order by p.created_at desc)
      from public.ff_catalog_taxonomy_proposals p
    ), '[]'::jsonb),
    'audit', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'action', a.action, 'kind', a.node_kind, 'nodeId', a.node_id,
        'before', a.before_value, 'after', a.after_value,
        'actorName', a.actor_name, 'createdAt', a.created_at
      ) order by a.created_at desc)
      from (
        select * from public.ff_catalog_taxonomy_audit
        order by created_at desc
        limit 80
      ) a
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.ff_taxonomy_propose_v1(
  p_kind text,
  p_parent_slug text,
  p_name text,
  p_evidence text,
  p_fictitious boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid;
  v_id uuid;
  v_slug text;
  v_name text := btrim(coalesce(p_name, ''));
begin
  v_actor := public.ff_taxonomy_require_write();
  if p_kind not in ('category', 'subcategory', 'product_type') then
    raise exception 'taxonomy_kind';
  end if;
  if length(v_name) < 3 then
    raise exception 'taxonomy_name';
  end if;
  v_slug := public.ff_taxonomy_slug(v_name);
  insert into public.ff_catalog_taxonomy_proposals (
    node_kind, parent_slug, proposed_name, proposed_slug, evidence, status, fictitious, created_by
  ) values (
    p_kind, nullif(btrim(coalesce(p_parent_slug, '')), ''), v_name, v_slug,
    nullif(btrim(coalesce(p_evidence, '')), ''), 'pending', coalesce(p_fictitious, false), v_actor
  ) returning id into v_id;
  insert into public.ff_catalog_taxonomy_audit (
    action, node_kind, node_id, after_value, actor_id, actor_name
  ) values (
    'propose', p_kind, v_id,
    jsonb_build_object('name', v_name, 'slug', v_slug, 'parent', p_parent_slug, 'fictitious', coalesce(p_fictitious, false)),
    v_actor, coalesce(nullif(current_setting('request.jwt.claim.email', true), ''), 'SuperAdmin')
  );
  return jsonb_build_object('id', v_id, 'status', 'pending', 'slug', v_slug);
end;
$$;

create or replace function public.ff_taxonomy_decide_v1(
  p_proposal_id uuid,
  p_decision text,
  p_reason text default null,
  p_materialize boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid;
  v_row public.ff_catalog_taxonomy_proposals%rowtype;
  v_parent uuid;
  v_new uuid;
begin
  v_actor := public.ff_taxonomy_require_write();
  if p_decision not in ('accepted', 'rejected') then
    raise exception 'taxonomy_decision';
  end if;
  select * into v_row from public.ff_catalog_taxonomy_proposals where id = p_proposal_id for update;
  if not found then
    raise exception 'taxonomy_proposal_missing';
  end if;
  if v_row.status <> 'pending' then
    raise exception 'taxonomy_proposal_not_pending';
  end if;

  if p_decision = 'accepted' and coalesce(p_materialize, false) then
    if not v_row.fictitious or v_row.proposed_name not like 'FF-TEST%' then
      raise exception 'taxonomy_materialize_requires_fictitious_test';
    end if;
    if v_row.node_kind = 'subcategory' then
      select id into v_parent from public.ff_catalog_categories where slug = v_row.parent_slug;
      if v_parent is null then
        raise exception 'taxonomy_parent_missing';
      end if;
      insert into public.ff_catalog_subcategories (category_id, slug, name, sort_order, status)
      values (v_parent, v_row.proposed_slug, v_row.proposed_name, 900, 'active')
      on conflict (category_id, slug) do update set status = 'active', name = excluded.name
      returning id into v_new;
    elsif v_row.node_kind = 'product_type' then
      select id into v_parent from public.ff_catalog_subcategories where slug = v_row.parent_slug limit 1;
      if v_parent is null then
        raise exception 'taxonomy_parent_missing';
      end if;
      insert into public.ff_catalog_product_types (subcategory_id, slug, name, status)
      values (v_parent, v_row.proposed_slug, v_row.proposed_name, 'active')
      on conflict (subcategory_id, slug) do update set status = 'active', name = excluded.name
      returning id into v_new;
    else
      raise exception 'taxonomy_materialize_kind';
    end if;
  end if;

  update public.ff_catalog_taxonomy_proposals
     set status = p_decision,
         decided_by = v_actor,
         decided_at = now(),
         decision_reason = nullif(btrim(coalesce(p_reason, '')), ''),
         materialized_id = coalesce(v_new, materialized_id)
   where id = p_proposal_id;

  insert into public.ff_catalog_taxonomy_audit (
    action, node_kind, node_id, before_value, after_value, actor_id, actor_name
  ) values (
    case when p_decision = 'accepted' then 'accept' else 'reject' end,
    v_row.node_kind, p_proposal_id,
    jsonb_build_object('status', v_row.status, 'name', v_row.proposed_name),
    jsonb_build_object('status', p_decision, 'materializedId', v_new, 'reason', p_reason),
    v_actor, coalesce(nullif(current_setting('request.jwt.claim.email', true), ''), 'SuperAdmin')
  );

  return jsonb_build_object('id', p_proposal_id, 'status', p_decision, 'materializedId', v_new);
end;
$$;

create or replace function public.ff_taxonomy_revert_v1(p_proposal_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid;
  v_row public.ff_catalog_taxonomy_proposals%rowtype;
begin
  v_actor := public.ff_taxonomy_require_write();
  select * into v_row from public.ff_catalog_taxonomy_proposals where id = p_proposal_id for update;
  if not found then
    raise exception 'taxonomy_proposal_missing';
  end if;
  if v_row.status not in ('accepted', 'rejected') then
    raise exception 'taxonomy_proposal_not_decided';
  end if;
  if v_row.materialized_id is not null then
    if not v_row.fictitious then
      raise exception 'taxonomy_revert_only_fictitious';
    end if;
    update public.ff_catalog_subcategories set status = 'inactive' where id = v_row.materialized_id;
    update public.ff_catalog_product_types set status = 'inactive', updated_at = now() where id = v_row.materialized_id;
  end if;
  update public.ff_catalog_taxonomy_proposals
     set status = 'reverted', decided_at = now(), decided_by = v_actor
   where id = p_proposal_id;
  insert into public.ff_catalog_taxonomy_audit (
    action, node_kind, node_id, before_value, after_value, actor_id, actor_name
  ) values (
    'revert', v_row.node_kind, p_proposal_id,
    jsonb_build_object('status', v_row.status, 'materializedId', v_row.materialized_id),
    jsonb_build_object('status', 'reverted'),
    v_actor, coalesce(nullif(current_setting('request.jwt.claim.email', true), ''), 'SuperAdmin')
  );
  return jsonb_build_object('id', p_proposal_id, 'status', 'reverted');
end;
$$;

revoke all on function public.ff_taxonomy_slug(text) from public, anon;
revoke all on function public.ff_taxonomy_require_write() from public, anon;
revoke all on function public.ff_taxonomy_snapshot_v1() from public, anon;
revoke all on function public.ff_taxonomy_propose_v1(text, text, text, text, boolean) from public, anon;
revoke all on function public.ff_taxonomy_decide_v1(uuid, text, text, boolean) from public, anon;
revoke all on function public.ff_taxonomy_revert_v1(uuid) from public, anon;

grant execute on function public.ff_taxonomy_snapshot_v1() to authenticated;
grant execute on function public.ff_taxonomy_propose_v1(text, text, text, text, boolean) to authenticated;
grant execute on function public.ff_taxonomy_decide_v1(uuid, text, text, boolean) to authenticated;
grant execute on function public.ff_taxonomy_revert_v1(uuid) to authenticated;
