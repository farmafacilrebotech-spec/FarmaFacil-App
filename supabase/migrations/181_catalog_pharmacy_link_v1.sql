-- 181_catalog_pharmacy_link_v1.sql
-- Vinculación selectiva del Maestro al catálogo de una farmacia. Solo STAGING.
-- Precio, stock y disponibilidad comercial siguen en cada farmacia.
-- Las altas quedan inactivas. No habilita el catálogo completo.
-- No modifica catálogos de producción. No publica medicamentos.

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

create or replace function public.ff_catalog_linkable_class(p_class text)
returns boolean
language sql
immutable
as $$
  select p_class = any (array['PARAPHARMACY', 'SNS_ACCESSORY', 'UNKNOWN']);
$$;

create or replace function public.ff_catalog_pharmacy_link_candidates(
  p_query text default null,
  p_brand text default null,
  p_laboratory text default null,
  p_category text default null,
  p_provider text default null,
  p_page integer default 1,
  p_page_size integer default 25
) returns jsonb
language plpgsql
stable
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_page integer := greatest(coalesce(p_page, 1), 1);
  v_size integer := least(greatest(coalesce(p_page_size, 25), 1), 100);
  v_total integer;
  v_rows jsonb;
begin
  if not public.ff_catalog_platform_read() then
    raise exception 'catalog_master_read_forbidden' using errcode = '42501';
  end if;

  with filtered as (
    select
      r.id,
      r.display_name,
      r.brand,
      r.laboratory_name,
      r.family_label,
      r.origin_supplier,
      r.regulatory_class,
      r.publication_status,
      cn.value as cn
    from public.ff_catalog_commercial_refs r
    left join public.ff_catalog_identifiers cn
      on cn.commercial_ref_id = r.id and cn.scheme = 'cn'
    where public.ff_catalog_linkable_class(r.regulatory_class)
      and (p_query is null or btrim(p_query) = '' or r.display_name ilike '%' || btrim(p_query) || '%'
           or cn.value = btrim(p_query))
      and (p_brand is null or btrim(p_brand) = '' or r.brand ilike '%' || btrim(p_brand) || '%')
      and (p_laboratory is null or btrim(p_laboratory) = '' or r.laboratory_name ilike '%' || btrim(p_laboratory) || '%')
      and (p_category is null or btrim(p_category) = '' or r.family_label ilike '%' || btrim(p_category) || '%')
      and (p_provider is null or btrim(p_provider) = '' or r.origin_supplier ilike '%' || btrim(p_provider) || '%'
           or r.laboratory_name ilike '%' || btrim(p_provider) || '%')
  )
  select count(*) into v_total from filtered;

  with filtered as (
    select
      r.id,
      r.display_name,
      r.brand,
      r.laboratory_name,
      r.family_label,
      r.origin_supplier,
      r.regulatory_class,
      r.publication_status,
      cn.value as cn
    from public.ff_catalog_commercial_refs r
    left join public.ff_catalog_identifiers cn
      on cn.commercial_ref_id = r.id and cn.scheme = 'cn'
    where public.ff_catalog_linkable_class(r.regulatory_class)
      and (p_query is null or btrim(p_query) = '' or r.display_name ilike '%' || btrim(p_query) || '%'
           or cn.value = btrim(p_query))
      and (p_brand is null or btrim(p_brand) = '' or r.brand ilike '%' || btrim(p_brand) || '%')
      and (p_laboratory is null or btrim(p_laboratory) = '' or r.laboratory_name ilike '%' || btrim(p_laboratory) || '%')
      and (p_category is null or btrim(p_category) = '' or r.family_label ilike '%' || btrim(p_category) || '%')
      and (p_provider is null or btrim(p_provider) = '' or r.origin_supplier ilike '%' || btrim(p_provider) || '%'
           or r.laboratory_name ilike '%' || btrim(p_provider) || '%')
  )
  select coalesce(jsonb_agg(to_jsonb(page_rows)), '[]'::jsonb)
  into v_rows
  from (
    select *
    from filtered
    order by display_name
    offset (v_page - 1) * v_size
    limit v_size
  ) page_rows;

  return jsonb_build_object(
    'page', v_page,
    'pageSize', v_size,
    'total', v_total,
    'rows', v_rows
  );
end;
$$;

create or replace function public.ff_catalog_link_refs_to_pharmacy(
  p_pharmacy_id uuid,
  p_ref_ids uuid[],
  p_availability text
) returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_ref uuid;
  v_row public.ff_catalog_commercial_refs%rowtype;
  v_cn text;
  v_product uuid;
  v_linked integer := 0;
  v_skipped integer := 0;
  v_blocked integer := 0;
  v_existing integer := 0;
begin
  perform public.ff_catalog_require_write();

  if p_pharmacy_id is null then
    raise exception 'pharmacy_required' using errcode = '23514';
  end if;
  if p_ref_ids is null or coalesce(array_length(p_ref_ids, 1), 0) = 0 then
    raise exception 'selection_required' using errcode = '23514';
  end if;
  if coalesce(array_length(p_ref_ids, 1), 0) > 200 then
    raise exception 'selection_too_large' using errcode = '23514';
  end if;
  if p_availability is null or p_availability <> all (array[
    'available', 'on_request', 'confirm_with_pharmacy', 'unavailable'
  ]) then
    raise exception 'availability_required' using errcode = '23514';
  end if;
  if not exists (select 1 from public.pharmacies where id = p_pharmacy_id) then
    raise exception 'pharmacy_missing' using errcode = '02000';
  end if;

  foreach v_ref in array p_ref_ids loop
    select * into v_row from public.ff_catalog_commercial_refs where id = v_ref;
    if not found then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    if not public.ff_catalog_linkable_class(v_row.regulatory_class) then
      v_blocked := v_blocked + 1;
      continue;
    end if;
    if exists (
      select 1 from public.ff_pharmacy_catalog_bindings
      where pharmacy_id = p_pharmacy_id and commercial_ref_id = v_ref
    ) then
      v_existing := v_existing + 1;
      continue;
    end if;

    select value into v_cn
    from public.ff_catalog_identifiers
    where commercial_ref_id = v_ref and scheme = 'cn'
    limit 1;

    if v_cn is not null and exists (
      select 1 from public.pharmacy_products
      where pharmacy_id = p_pharmacy_id and national_code = v_cn
    ) then
      v_existing := v_existing + 1;
      continue;
    end if;

    insert into public.pharmacy_products (
      pharmacy_id, sku, name, description, brand, category, laboratory,
      price, stock, min_stock, is_active, is_featured, source, source_ref,
      availability_status, national_code
    ) values (
      p_pharmacy_id,
      v_cn,
      v_row.display_name,
      v_row.description,
      v_row.brand,
      v_row.family_label,
      v_row.laboratory_name,
      0,
      0,
      0,
      false,
      false,
      'import',
      v_ref::text,
      p_availability,
      v_cn
    ) returning id into v_product;

    insert into public.ff_pharmacy_catalog_bindings (
      pharmacy_id, commercial_ref_id, pharmacy_product_id, customer_visible
    ) values (
      p_pharmacy_id, v_ref, v_product, false
    );

    v_linked := v_linked + 1;
  end loop;

  return jsonb_build_object(
    'linked', v_linked,
    'skipped', v_skipped,
    'blockedMedicines', v_blocked,
    'alreadyPresent', v_existing,
    'activated', 0
  );
end;
$$;

create or replace function public.ff_catalog_pharmacy_link_preview(
  p_pharmacy_id uuid,
  p_brand text default null,
  p_laboratory text default null,
  p_category text default null,
  p_provider text default null
) returns jsonb
language plpgsql
stable
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_total integer;
begin
  if not public.ff_catalog_platform_read() then
    raise exception 'catalog_master_read_forbidden' using errcode = '42501';
  end if;
  if p_pharmacy_id is null then
    raise exception 'pharmacy_required' using errcode = '23514';
  end if;
  if coalesce(btrim(p_brand), '') = ''
     and coalesce(btrim(p_laboratory), '') = ''
     and coalesce(btrim(p_category), '') = ''
     and coalesce(btrim(p_provider), '') = '' then
    raise exception 'filter_required' using errcode = '23514';
  end if;

  select count(*) into v_total
  from public.ff_catalog_commercial_refs r
  where public.ff_catalog_linkable_class(r.regulatory_class)
    and (p_brand is null or btrim(p_brand) = '' or r.brand ilike '%' || btrim(p_brand) || '%')
    and (p_laboratory is null or btrim(p_laboratory) = '' or r.laboratory_name ilike '%' || btrim(p_laboratory) || '%')
    and (p_category is null or btrim(p_category) = '' or r.family_label ilike '%' || btrim(p_category) || '%')
    and (p_provider is null or btrim(p_provider) = '' or r.origin_supplier ilike '%' || btrim(p_provider) || '%'
         or r.laboratory_name ilike '%' || btrim(p_provider) || '%');

  return jsonb_build_object(
    'matching', v_total,
    'requiresExplicitSelection', true,
    'autoEnable', false
  );
end;
$$;

revoke all on function public.ff_catalog_linkable_class(text) from public;
revoke all on function public.ff_catalog_pharmacy_link_candidates(text, text, text, text, text, integer, integer) from public;
revoke all on function public.ff_catalog_link_refs_to_pharmacy(uuid, uuid[], text) from public;
revoke all on function public.ff_catalog_pharmacy_link_preview(uuid, text, text, text, text) from public;

grant execute on function public.ff_catalog_linkable_class(text) to authenticated;
grant execute on function public.ff_catalog_pharmacy_link_candidates(text, text, text, text, text, integer, integer) to authenticated;
grant execute on function public.ff_catalog_link_refs_to_pharmacy(uuid, uuid[], text) to authenticated;
grant execute on function public.ff_catalog_pharmacy_link_preview(uuid, text, text, text, text) to authenticated;
