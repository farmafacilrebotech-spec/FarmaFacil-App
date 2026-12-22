-- 180_catalog_master_enrichment_v1.sql
-- Gestión de enriquecimiento del Maestro en STAGING.
-- No reutiliza 160, 161, 162, 177, 178 ni 179.
-- No incorpora Hefame. No publica medicamentos. No escribe precios ni stock.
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

create table if not exists public.ff_catalog_providers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null,
  source_code text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ff_catalog_providers_kind_chk check (
    kind = any (array['laboratory', 'manufacturer', 'distributor', 'other'])
  )
);

create unique index if not exists ff_catalog_providers_name_kind_uidx
  on public.ff_catalog_providers (lower(name), kind);

create table if not exists public.ff_catalog_brands (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  provider_id uuid references public.ff_catalog_providers (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists ff_catalog_brands_name_uidx
  on public.ff_catalog_brands (lower(name));

create table if not exists public.ff_catalog_brand_ranges (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.ff_catalog_brands (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  constraint ff_catalog_brand_ranges_name_chk check (length(btrim(name)) > 0)
);

create unique index if not exists ff_catalog_brand_ranges_uidx
  on public.ff_catalog_brand_ranges (brand_id, lower(name));

alter table public.ff_catalog_commercial_refs
  add column if not exists provider_id uuid references public.ff_catalog_providers (id) on delete set null,
  add column if not exists brand_id uuid references public.ff_catalog_brands (id) on delete set null,
  add column if not exists range_id uuid references public.ff_catalog_brand_ranges (id) on delete set null,
  add column if not exists category_id uuid references public.ff_catalog_categories (id) on delete set null,
  add column if not exists subcategory_id uuid references public.ff_catalog_subcategories (id) on delete set null;

create table if not exists public.ff_catalog_field_provenance (
  id uuid primary key default gen_random_uuid(),
  commercial_ref_id uuid not null references public.ff_catalog_commercial_refs (id) on delete cascade,
  field_name text not null,
  source_code text not null,
  import_id uuid,
  actor_id uuid,
  observed_at timestamptz not null default now(),
  note text
);

create index if not exists ff_catalog_field_provenance_ref_idx
  on public.ff_catalog_field_provenance (commercial_ref_id, observed_at desc);

create table if not exists public.ff_catalog_usage_authorizations (
  id uuid primary key default gen_random_uuid(),
  commercial_ref_id uuid not null references public.ff_catalog_commercial_refs (id) on delete cascade,
  media_id uuid references public.ff_catalog_media (id) on delete set null,
  resource_kind text not null,
  rights text not null,
  granted_by text,
  valid_from date,
  valid_until date,
  revoked_at timestamptz,
  revoke_reason text,
  provenance text,
  created_at timestamptz not null default now(),
  constraint ff_catalog_usage_kind_chk check (resource_kind = any (array['text', 'image'])),
  constraint ff_catalog_usage_rights_chk check (
    rights = any (array[
      'unreviewed', 'internal_only_attribution_required',
      'tenant_owned', 'tenant_supplied', 'commercial_cleared',
      'not_commercially_cleared'
    ])
  )
);

create index if not exists ff_catalog_usage_authorizations_ref_idx
  on public.ff_catalog_usage_authorizations (commercial_ref_id, created_at desc);

alter table public.ff_catalog_media
  drop constraint if exists ff_catalog_media_license_locked_chk;

alter table public.ff_catalog_media
  add column if not exists valid_from date,
  add column if not exists valid_until date,
  add column if not exists revoked_at timestamptz,
  add column if not exists provenance text;

insert into public.ff_catalog_subcategories (category_id, slug, name, sort_order, status)
select c.id, v.slug, v.name, v.sort_order, 'active'
from (
  values
    ('dermocosmetica', 'facial_limpieza', 'Limpieza facial', 10),
    ('dermocosmetica', 'facial_hidratacion', 'Hidratación facial', 20),
    ('bebe_infantil', 'higiene_bebe', 'Higiene bebé', 10),
    ('proteccion_solar', 'solar_adulto', 'Solar adulto', 10),
    ('proteccion_solar', 'solar_infantil', 'Solar infantil', 20)
) as v(category_slug, slug, name, sort_order)
join public.ff_catalog_categories c on c.slug = v.category_slug
on conflict (category_id, slug) do nothing;

insert into public.ff_catalog_providers (name, kind, source_code)
select distinct on (lower(btrim(r.laboratory_name)))
  btrim(r.laboratory_name), 'laboratory', 'cima'
from public.ff_catalog_commercial_refs r
where r.laboratory_name is not null and btrim(r.laboratory_name) <> ''
order by lower(btrim(r.laboratory_name)), r.laboratory_name
on conflict do nothing;

alter table public.ff_catalog_providers enable row level security;
alter table public.ff_catalog_brands enable row level security;
alter table public.ff_catalog_brand_ranges enable row level security;
alter table public.ff_catalog_field_provenance enable row level security;
alter table public.ff_catalog_usage_authorizations enable row level security;

drop policy if exists ff_catalog_providers_select on public.ff_catalog_providers;
create policy ff_catalog_providers_select on public.ff_catalog_providers
  for select to authenticated using (public.ff_catalog_platform_read());
drop policy if exists ff_catalog_providers_write on public.ff_catalog_providers;
create policy ff_catalog_providers_write on public.ff_catalog_providers
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_brands_select on public.ff_catalog_brands;
create policy ff_catalog_brands_select on public.ff_catalog_brands
  for select to authenticated using (public.ff_catalog_platform_read());
drop policy if exists ff_catalog_brands_write on public.ff_catalog_brands;
create policy ff_catalog_brands_write on public.ff_catalog_brands
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_brand_ranges_select on public.ff_catalog_brand_ranges;
create policy ff_catalog_brand_ranges_select on public.ff_catalog_brand_ranges
  for select to authenticated using (public.ff_catalog_platform_read());
drop policy if exists ff_catalog_brand_ranges_write on public.ff_catalog_brand_ranges;
create policy ff_catalog_brand_ranges_write on public.ff_catalog_brand_ranges
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_field_provenance_select on public.ff_catalog_field_provenance;
create policy ff_catalog_field_provenance_select on public.ff_catalog_field_provenance
  for select to authenticated using (public.ff_catalog_platform_read());
drop policy if exists ff_catalog_field_provenance_write on public.ff_catalog_field_provenance;
create policy ff_catalog_field_provenance_write on public.ff_catalog_field_provenance
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_usage_authorizations_select on public.ff_catalog_usage_authorizations;
create policy ff_catalog_usage_authorizations_select on public.ff_catalog_usage_authorizations
  for select to authenticated using (public.ff_catalog_platform_read());
drop policy if exists ff_catalog_usage_authorizations_write on public.ff_catalog_usage_authorizations;
create policy ff_catalog_usage_authorizations_write on public.ff_catalog_usage_authorizations
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

grant select, insert, update, delete on table public.ff_catalog_providers to authenticated;
grant select, insert, update, delete on table public.ff_catalog_brands to authenticated;
grant select, insert, update, delete on table public.ff_catalog_brand_ranges to authenticated;
grant select, insert on table public.ff_catalog_field_provenance to authenticated;
grant select, insert, update on table public.ff_catalog_usage_authorizations to authenticated;

create or replace function public.ff_catalog_require_write()
returns void
language plpgsql
stable
security invoker
set search_path = pg_catalog, public
as $$
begin
  if not public.ff_has_platform_permission('platform.pharmacies.write') then
    raise exception 'catalog_master_write_forbidden' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.ff_catalog_enrichment_board()
returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  select jsonb_build_object(
    'providers', (select count(*) from public.ff_catalog_providers),
    'laboratories', (select count(*) from public.ff_catalog_providers where kind = 'laboratory'),
    'distributors', (select count(*) from public.ff_catalog_providers where kind = 'distributor'),
    'brands', (select count(*) from public.ff_catalog_brands),
    'ranges', (select count(*) from public.ff_catalog_brand_ranges),
    'categories', (select count(*) from public.ff_catalog_categories),
    'subcategories', (select count(*) from public.ff_catalog_subcategories),
    'authorizations', (select count(*) from public.ff_catalog_usage_authorizations),
    'activeAuthorizations', (
      select count(*) from public.ff_catalog_usage_authorizations
      where revoked_at is null
        and (valid_until is null or valid_until >= current_date)
    ),
    'revokedAuthorizations', (
      select count(*) from public.ff_catalog_usage_authorizations where revoked_at is not null
    ),
    'media', (select count(*) from public.ff_catalog_media),
    'provenance', (select count(*) from public.ff_catalog_field_provenance),
    'refsWithDescription', (
      select count(*) from public.ff_catalog_commercial_refs
      where description is not null and btrim(description) <> ''
    ),
    'refsWithBrand', (
      select count(*) from public.ff_catalog_commercial_refs
      where brand is not null and btrim(brand) <> ''
    )
  );
$$;

create or replace function public.ff_catalog_list_providers(p_query text default null)
returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'kind', p.kind,
    'sourceCode', p.source_code,
    'notes', p.notes
  ) order by p.kind, p.name), '[]'::jsonb)
  from public.ff_catalog_providers p
  where p_query is null or btrim(p_query) = '' or p.name ilike '%' || btrim(p_query) || '%';
$$;

create or replace function public.ff_catalog_upsert_provider(
  p_name text,
  p_kind text,
  p_source_code text default null,
  p_notes text default null
) returns uuid
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_id uuid;
begin
  perform public.ff_catalog_require_write();
  if p_name is null or btrim(p_name) = '' then
    raise exception 'provider_name_required' using errcode = '23514';
  end if;
  insert into public.ff_catalog_providers (name, kind, source_code, notes)
  values (btrim(p_name), p_kind, nullif(btrim(coalesce(p_source_code, '')), ''), nullif(btrim(coalesce(p_notes, '')), ''))
  on conflict do nothing;
  select id into v_id
  from public.ff_catalog_providers
  where lower(name) = lower(btrim(p_name)) and kind = p_kind;
  update public.ff_catalog_providers
  set notes = coalesce(nullif(btrim(coalesce(p_notes, '')), ''), notes),
      source_code = coalesce(nullif(btrim(coalesce(p_source_code, '')), ''), source_code),
      updated_at = now()
  where id = v_id;
  return v_id;
end;
$$;

create or replace function public.ff_catalog_list_brands(p_query text default null)
returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id,
    'name', b.name,
    'providerId', b.provider_id,
    'providerName', p.name,
    'ranges', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name) order by r.name)
      from public.ff_catalog_brand_ranges r
      where r.brand_id = b.id
    ), '[]'::jsonb)
  ) order by b.name), '[]'::jsonb)
  from public.ff_catalog_brands b
  left join public.ff_catalog_providers p on p.id = b.provider_id
  where p_query is null or btrim(p_query) = '' or b.name ilike '%' || btrim(p_query) || '%';
$$;

create or replace function public.ff_catalog_upsert_brand(
  p_name text,
  p_provider_id uuid default null
) returns uuid
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_id uuid;
begin
  perform public.ff_catalog_require_write();
  if p_name is null or btrim(p_name) = '' then
    raise exception 'brand_name_required' using errcode = '23514';
  end if;
  insert into public.ff_catalog_brands (name, provider_id)
  values (btrim(p_name), p_provider_id)
  on conflict do nothing;
  select id into v_id from public.ff_catalog_brands where lower(name) = lower(btrim(p_name));
  if p_provider_id is not null then
    update public.ff_catalog_brands
    set provider_id = p_provider_id, updated_at = now()
    where id = v_id;
  end if;
  return v_id;
end;
$$;

create or replace function public.ff_catalog_upsert_range(
  p_brand_id uuid,
  p_name text
) returns uuid
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_id uuid;
begin
  perform public.ff_catalog_require_write();
  if p_brand_id is null or p_name is null or btrim(p_name) = '' then
    raise exception 'range_required' using errcode = '23514';
  end if;
  insert into public.ff_catalog_brand_ranges (brand_id, name)
  values (p_brand_id, btrim(p_name))
  on conflict do nothing;
  select id into v_id
  from public.ff_catalog_brand_ranges
  where brand_id = p_brand_id and lower(name) = lower(btrim(p_name));
  return v_id;
end;
$$;

create or replace function public.ff_catalog_list_taxonomy()
returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'slug', c.slug,
    'name', c.name,
    'commercial', c.is_commercial,
    'subcategories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'slug', s.slug, 'name', s.name, 'status', s.status
      ) order by s.sort_order, s.name)
      from public.ff_catalog_subcategories s
      where s.category_id = c.id
    ), '[]'::jsonb)
  ) order by c.sort_order, c.name), '[]'::jsonb)
  from public.ff_catalog_categories c;
$$;

create or replace function public.ff_catalog_upsert_subcategory(
  p_category_id uuid,
  p_slug text,
  p_name text
) returns uuid
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_id uuid;
  v_slug text;
begin
  perform public.ff_catalog_require_write();
  v_slug := lower(regexp_replace(btrim(coalesce(p_slug, p_name, '')), '[^a-zA-Z0-9]+', '_', 'g'));
  if p_category_id is null or v_slug = '' or p_name is null or btrim(p_name) = '' then
    raise exception 'subcategory_required' using errcode = '23514';
  end if;
  insert into public.ff_catalog_subcategories (category_id, slug, name)
  values (p_category_id, v_slug, btrim(p_name))
  on conflict (category_id, slug) do update set name = excluded.name;
  select id into v_id
  from public.ff_catalog_subcategories
  where category_id = p_category_id and slug = v_slug;
  return v_id;
end;
$$;

create or replace function public.ff_catalog_update_ref_enrichment(
  p_ref_id uuid,
  p_description text default null,
  p_synonyms text[] default null,
  p_search_tags text[] default null,
  p_origin_supplier text default null,
  p_brand_id uuid default null,
  p_range_id uuid default null,
  p_provider_id uuid default null,
  p_category_id uuid default null,
  p_subcategory_id uuid default null,
  p_source_code text default 'other'
) returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_old public.ff_catalog_commercial_refs%rowtype;
  v_brand text;
  v_lab text;
  v_family text;
  v_subfamily text;
  v_actor uuid;
begin
  perform public.ff_catalog_require_write();
  select * into v_old from public.ff_catalog_commercial_refs where id = p_ref_id;
  if not found then
    raise exception 'catalog_ref_missing' using errcode = '02000';
  end if;
  if v_old.regulatory_class = any (array['PRESCRIPTION', 'OTC'])
     and (p_description is not null or p_brand_id is not null) then
    -- Los medicamentos conservan los datos oficiales. Solo se admite ficha interna.
    null;
  end if;

  select name into v_brand from public.ff_catalog_brands where id = p_brand_id;
  select name into v_lab from public.ff_catalog_providers where id = p_provider_id;
  select name into v_family from public.ff_catalog_categories where id = p_category_id;
  select name into v_subfamily from public.ff_catalog_subcategories where id = p_subcategory_id;

  begin
    v_actor := nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  exception when others then
    v_actor := null;
  end;

  update public.ff_catalog_commercial_refs
  set description = coalesce(p_description, description),
      synonyms = coalesce(p_synonyms, synonyms),
      search_tags = coalesce(p_search_tags, search_tags),
      origin_supplier = coalesce(p_origin_supplier, origin_supplier),
      brand_id = coalesce(p_brand_id, brand_id),
      range_id = coalesce(p_range_id, range_id),
      provider_id = coalesce(p_provider_id, provider_id),
      category_id = coalesce(p_category_id, category_id),
      subcategory_id = coalesce(p_subcategory_id, subcategory_id),
      brand = coalesce(v_brand, brand),
      laboratory_name = coalesce(v_lab, laboratory_name),
      family_label = coalesce(v_family, family_label),
      subfamily_label = coalesce(v_subfamily, subfamily_label),
      updated_at = now()
  where id = p_ref_id;

  insert into public.ff_catalog_ref_history (commercial_ref_id, changed_by, field_name, old_value, new_value)
  values (p_ref_id, v_actor, 'enrichment', v_old.description, coalesce(p_description, v_old.description));

  insert into public.ff_catalog_field_provenance (
    commercial_ref_id, field_name, source_code, actor_id, note
  ) values (
    p_ref_id, 'enrichment', coalesce(nullif(btrim(p_source_code), ''), 'other'), v_actor,
    'Actualización manual SuperAdmin'
  );

  return public.ff_catalog_master_sheet(p_ref_id);
end;
$$;

create or replace function public.ff_catalog_grant_usage(
  p_ref_id uuid,
  p_resource_kind text,
  p_rights text,
  p_granted_by text default null,
  p_valid_from date default current_date,
  p_valid_until date default null,
  p_provenance text default null,
  p_media_id uuid default null
) returns uuid
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_id uuid;
begin
  perform public.ff_catalog_require_write();
  insert into public.ff_catalog_usage_authorizations (
    commercial_ref_id, media_id, resource_kind, rights, granted_by,
    valid_from, valid_until, provenance
  ) values (
    p_ref_id, p_media_id, p_resource_kind, p_rights, p_granted_by,
    p_valid_from, p_valid_until, p_provenance
  ) returning id into v_id;

  if p_resource_kind = 'text' then
    update public.ff_catalog_commercial_refs
    set text_reuse_rights = p_rights, updated_at = now()
    where id = p_ref_id;
  else
    update public.ff_catalog_commercial_refs
    set image_reuse_rights = p_rights, updated_at = now()
    where id = p_ref_id;
    if p_media_id is not null then
      update public.ff_catalog_media
      set license_status = case
            when p_rights = 'commercial_cleared' then 'commercial_cleared'
            when p_rights = 'internal_only_attribution_required' then 'attribution_only'
            else 'not_commercially_cleared'
          end,
          valid_from = p_valid_from,
          valid_until = p_valid_until,
          provenance = p_provenance,
          revoked_at = null
      where id = p_media_id;
    end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.ff_catalog_revoke_usage(
  p_authorization_id uuid,
  p_reason text default null
) returns void
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_row public.ff_catalog_usage_authorizations%rowtype;
begin
  perform public.ff_catalog_require_write();
  update public.ff_catalog_usage_authorizations
  set revoked_at = now(),
      revoke_reason = p_reason
  where id = p_authorization_id
  returning * into v_row;
  if not found then
    raise exception 'authorization_missing' using errcode = '02000';
  end if;
  if v_row.resource_kind = 'text' then
    update public.ff_catalog_commercial_refs
    set text_reuse_rights = 'unreviewed', updated_at = now()
    where id = v_row.commercial_ref_id;
  else
    update public.ff_catalog_commercial_refs
    set image_reuse_rights = 'not_commercially_cleared', updated_at = now()
    where id = v_row.commercial_ref_id;
    if v_row.media_id is not null then
      update public.ff_catalog_media
      set license_status = 'not_commercially_cleared', revoked_at = now()
      where id = v_row.media_id;
    end if;
  end if;
end;
$$;

create or replace function public.ff_catalog_register_presentation_media(
  p_ref_id uuid,
  p_remote_url text,
  p_kind text default 'other',
  p_provenance text default null
) returns uuid
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_id uuid;
  v_medicine uuid;
begin
  perform public.ff_catalog_require_write();
  if p_remote_url is null or p_remote_url !~ '^https://' then
    raise exception 'media_https_required' using errcode = '23514';
  end if;
  select medicine_id into v_medicine from public.ff_catalog_commercial_refs where id = p_ref_id;
  insert into public.ff_catalog_media (
    medicine_id, commercial_ref_id, kind, remote_url, license_status, provenance
  ) values (
    v_medicine, p_ref_id, coalesce(p_kind, 'other'), p_remote_url,
    'not_commercially_cleared', p_provenance
  ) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.ff_catalog_apply_successive_row(
  p_cn text,
  p_display_name text,
  p_source_name text,
  p_brand text default null,
  p_laboratory text default null,
  p_description text default null,
  p_format text default null
) returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_ref uuid;
  v_created boolean := false;
begin
  perform public.ff_catalog_require_write();
  if p_source_name is not null and p_source_name ilike '%hefame%' then
    raise exception 'hefame_incorporation_blocked' using errcode = '42501';
  end if;
  if p_cn is null or btrim(p_cn) = '' then
    raise exception 'cn_required' using errcode = '23514';
  end if;

  select i.commercial_ref_id into v_ref
  from public.ff_catalog_identifiers i
  where i.scheme = 'cn' and i.value = btrim(p_cn)
  limit 1;

  if v_ref is null then
    v_ref := public.ff_catalog_register_by_cn(
      btrim(p_cn),
      p_display_name,
      'UNKNOWN',
      null,
      'distributor',
      p_brand,
      p_laboratory,
      p_format,
      'unknown'
    );
    v_created := true;
  end if;

  update public.ff_catalog_commercial_refs
  set brand = coalesce(nullif(btrim(coalesce(p_brand, '')), ''), brand),
      laboratory_name = coalesce(nullif(btrim(coalesce(p_laboratory, '')), ''), laboratory_name),
      description = coalesce(nullif(btrim(coalesce(p_description, '')), ''), description),
      format_label = coalesce(nullif(btrim(coalesce(p_format, '')), ''), format_label),
      origin_supplier = coalesce(origin_supplier, p_source_name),
      updated_at = now()
  where id = v_ref
    and regulatory_class <> all (array['PRESCRIPTION', 'OTC']);

  insert into public.ff_catalog_field_provenance (
    commercial_ref_id, field_name, source_code, note
  ) values (
    v_ref, 'successive_import', 'distributor', p_source_name
  );

  return jsonb_build_object(
    'refId', v_ref,
    'created', v_created,
    'duplicated', false
  );
end;
$$;

create or replace function public.ff_catalog_list_authorizations(p_ref_id uuid default null)
returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id,
    'refId', a.commercial_ref_id,
    'resourceKind', a.resource_kind,
    'rights', a.rights,
    'grantedBy', a.granted_by,
    'validFrom', a.valid_from,
    'validUntil', a.valid_until,
    'revokedAt', a.revoked_at,
    'revokeReason', a.revoke_reason,
    'provenance', a.provenance,
    'active', a.revoked_at is null and (a.valid_until is null or a.valid_until >= current_date)
  ) order by a.created_at desc), '[]'::jsonb)
  from public.ff_catalog_usage_authorizations a
  where p_ref_id is null or a.commercial_ref_id = p_ref_id;
$$;

revoke all on function public.ff_catalog_require_write() from public;
revoke all on function public.ff_catalog_enrichment_board() from public;
revoke all on function public.ff_catalog_list_providers(text) from public;
revoke all on function public.ff_catalog_upsert_provider(text, text, text, text) from public;
revoke all on function public.ff_catalog_list_brands(text) from public;
revoke all on function public.ff_catalog_upsert_brand(text, uuid) from public;
revoke all on function public.ff_catalog_upsert_range(uuid, text) from public;
revoke all on function public.ff_catalog_list_taxonomy() from public;
revoke all on function public.ff_catalog_upsert_subcategory(uuid, text, text) from public;
revoke all on function public.ff_catalog_update_ref_enrichment(uuid, text, text[], text[], text, uuid, uuid, uuid, uuid, uuid, text) from public;
revoke all on function public.ff_catalog_grant_usage(uuid, text, text, text, date, date, text, uuid) from public;
revoke all on function public.ff_catalog_revoke_usage(uuid, text) from public;
revoke all on function public.ff_catalog_register_presentation_media(uuid, text, text, text) from public;
revoke all on function public.ff_catalog_apply_successive_row(text, text, text, text, text, text, text) from public;
revoke all on function public.ff_catalog_list_authorizations(uuid) from public;

grant execute on function public.ff_catalog_require_write() to authenticated;
grant execute on function public.ff_catalog_enrichment_board() to authenticated;
grant execute on function public.ff_catalog_list_providers(text) to authenticated;
grant execute on function public.ff_catalog_upsert_provider(text, text, text, text) to authenticated;
grant execute on function public.ff_catalog_list_brands(text) to authenticated;
grant execute on function public.ff_catalog_upsert_brand(text, uuid) to authenticated;
grant execute on function public.ff_catalog_upsert_range(uuid, text) to authenticated;
grant execute on function public.ff_catalog_list_taxonomy() to authenticated;
grant execute on function public.ff_catalog_upsert_subcategory(uuid, text, text) to authenticated;
grant execute on function public.ff_catalog_update_ref_enrichment(uuid, text, text[], text[], text, uuid, uuid, uuid, uuid, uuid, text) to authenticated;
grant execute on function public.ff_catalog_grant_usage(uuid, text, text, text, date, date, text, uuid) to authenticated;
grant execute on function public.ff_catalog_revoke_usage(uuid, text) to authenticated;
grant execute on function public.ff_catalog_register_presentation_media(uuid, text, text, text) to authenticated;
grant execute on function public.ff_catalog_apply_successive_row(text, text, text, text, text, text, text) to authenticated;
grant execute on function public.ff_catalog_list_authorizations(uuid) to authenticated;
