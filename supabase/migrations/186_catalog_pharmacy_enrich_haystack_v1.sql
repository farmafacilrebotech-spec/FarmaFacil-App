-- 186_catalog_pharmacy_enrich_haystack_v1.sql
-- El enriquecimiento selectivo de farmacia actualiza nombre, marca, categoría
-- o descripción. El trigger del buscador recalcula el haystack con funciones
-- internas no ejecutables por authenticated. La función de aplicación pasa a
-- SECURITY DEFINER y sigue exigiendo permiso de escritura de plataforma.
-- No modifica precio, stock, disponibilidad ni visibilidad.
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

create or replace function public.ff_catalog_pharmacy_enrich_apply(
  p_pharmacy_id uuid,
  p_product_ids uuid[],
  p_fields text[]
)
returns jsonb
language plpgsql
security definer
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

revoke all on function public.ff_catalog_pharmacy_enrich_apply(uuid, uuid[], text[]) from public;
grant execute on function public.ff_catalog_pharmacy_enrich_apply(uuid, uuid[], text[]) to authenticated;
