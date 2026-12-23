-- 184_catalog_pharmacy_maestro_enrich_v1.sql
-- Completar el catálogo propio de una farmacia desde el Maestro.
-- Solo coincidencias por identificadores verificados.
-- No modifica precio, stock, disponibilidad, visibilidad ni pedidos.
-- No actualiza todas las farmacias al cambiar el Maestro.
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

create or replace function public.ff_catalog_pharmacy_enrich_preview(p_pharmacy_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_rows jsonb;
begin
  if not public.ff_has_platform_permission('platform.pharmacies.write') then
    raise exception 'catalog_master_write_forbidden' using errcode = '42501';
  end if;
  if p_pharmacy_id is null then
    raise exception 'pharmacy_required';
  end if;

  select coalesce(jsonb_agg(item order by item->>'name'), '[]'::jsonb)
    into v_rows
  from (
    select jsonb_build_object(
      'productId', p.id,
      'nationalCode', p.national_code,
      'ean', p.ean,
      'name', p.name,
      'brand', p.brand,
      'category', p.category,
      'description', p.description,
      'price', p.price,
      'stock', p.stock,
      'availability', p.availability_status,
      'active', p.is_active,
      'masterId', r.id,
      'masterName', r.display_name,
      'masterBrand', r.brand,
      'masterCategory', r.family_label,
      'masterDescription', r.description,
      'masterSynonyms', to_jsonb(r.synonyms),
      'masterTags', to_jsonb(r.search_tags),
      'hasPhoto', exists (
        select 1 from public.ff_catalog_media m
        where m.commercial_ref_id = r.id
          and m.revoked_at is null
          and (m.valid_until is null or m.valid_until >= current_date)
      ),
      'improvements', jsonb_build_object(
        'name', r.display_name is distinct from p.name and coalesce(r.display_name, '') <> '',
        'brand', coalesce(p.brand, '') = '' and coalesce(r.brand, '') <> '',
        'category', coalesce(p.category, '') = '' and coalesce(r.family_label, '') <> '',
        'description', coalesce(p.description, '') = '' and coalesce(r.description, '') <> '',
        'synonyms', coalesce(array_length(r.synonyms, 1), 0) > 0,
        'tags', coalesce(array_length(r.search_tags, 1), 0) > 0,
        'photo', exists (
          select 1 from public.ff_catalog_media m
          where m.commercial_ref_id = r.id
            and m.revoked_at is null
            and (m.valid_until is null or m.valid_until >= current_date)
        )
      )
    ) as item
    from public.pharmacy_products p
    join public.ff_catalog_identifiers i
      on i.scheme = 'cn'
     and i.value = p.national_code
    join public.ff_catalog_commercial_refs r
      on r.id = i.commercial_ref_id
    where p.pharmacy_id = p_pharmacy_id
      and p.national_code is not null
      and r.regulatory_class not in ('OTC', 'PRESCRIPTION')
      and r.medicine_id is null
      and r.publication_status <> 'published'
    limit 200
  ) q;

  return jsonb_build_object(
    'pharmacyId', p_pharmacy_id,
    'rows', v_rows
  );
end;
$$;

create or replace function public.ff_catalog_pharmacy_enrich_apply(
  p_pharmacy_id uuid,
  p_product_ids uuid[],
  p_fields text[]
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_updated integer := 0;
  v_fields text[] := coalesce(p_fields, array[]::text[]);
begin
  if not public.ff_has_platform_permission('platform.pharmacies.write') then
    raise exception 'catalog_master_write_forbidden' using errcode = '42501';
  end if;
  if p_pharmacy_id is null or p_product_ids is null or cardinality(p_product_ids) = 0 then
    raise exception 'pharmacy_enrich_selection_required';
  end if;
  if cardinality(p_product_ids) > 200 then
    raise exception 'pharmacy_enrich_limit';
  end if;

  update public.pharmacy_products p
     set name = case
           when 'name' = any (v_fields) and coalesce(r.display_name, '') <> '' then r.display_name
           else p.name
         end,
         brand = case
           when 'brand' = any (v_fields) and coalesce(p.brand, '') = '' and coalesce(r.brand, '') <> '' then r.brand
           else p.brand
         end,
         category = case
           when 'category' = any (v_fields) and coalesce(p.category, '') = '' and coalesce(r.family_label, '') <> '' then r.family_label
           else p.category
         end,
         description = case
           when 'description' = any (v_fields) and coalesce(p.description, '') = '' and coalesce(r.description, '') <> '' then r.description
           else p.description
         end
    from public.ff_catalog_identifiers i
    join public.ff_catalog_commercial_refs r on r.id = i.commercial_ref_id
   where p.pharmacy_id = p_pharmacy_id
     and p.id = any (p_product_ids)
     and i.scheme = 'cn'
     and i.value = p.national_code
     and r.regulatory_class not in ('OTC', 'PRESCRIPTION')
     and r.medicine_id is null;

  get diagnostics v_updated = row_count;

  return jsonb_build_object(
    'updated', v_updated,
    'priceUnchanged', true,
    'stockUnchanged', true,
    'availabilityUnchanged', true,
    'visibilityUnchanged', true
  );
end;
$$;

revoke all on function public.ff_catalog_pharmacy_enrich_preview(uuid) from public;
revoke all on function public.ff_catalog_pharmacy_enrich_apply(uuid, uuid[], text[]) from public;
grant execute on function public.ff_catalog_pharmacy_enrich_preview(uuid) to authenticated;
grant execute on function public.ff_catalog_pharmacy_enrich_apply(uuid, uuid[], text[]) to authenticated;
