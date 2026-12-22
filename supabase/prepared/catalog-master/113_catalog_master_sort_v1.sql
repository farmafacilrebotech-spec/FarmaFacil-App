-- Preparada desde supabase/migrations/113_catalog_master_sort_v1.sql
-- La migración original no se modifica. Sigue siendo el registro aplicado en farmafacil_cima_a1.
-- Esta copia no entra en supabase/migrations. Su número definitivo se asigna al elegir la rama de integración.
-- Rechaza producción, STAGING y la base histórica. Exige la autorización de sesión «preparado».

-- =============================================================================
-- 113_catalog_master_sort_v1.sql
-- Ordenación del listado y de los laboratorios, e indicador de presentaciones
-- sin receta autorizadas y comercializadas.
-- No activa programaciones, no publica y no toca staging ni producción.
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

create or replace function public.ff_catalog_master_indicators()
returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  select jsonb_build_object(
    'commercialRefs', (select count(*) from public.ff_catalog_commercial_refs),
    'medicines', (select count(*) from public.ff_catalog_medicines),
    'medicinesOtc', (select count(*) from public.ff_catalog_medicines where receta is false),
    'medicinesPrescription', (select count(*) from public.ff_catalog_medicines where receta is true),
    'presentations', (select count(*) from public.ff_catalog_commercial_refs),
    'parapharmacy', (select count(*) from public.ff_catalog_commercial_refs where regulatory_class = 'PARAPHARMACY'),
    'otcPresentations', (select count(*) from public.ff_catalog_commercial_refs where regulatory_class = 'OTC'),
    'prescriptionPresentations', (select count(*) from public.ff_catalog_commercial_refs where regulatory_class = 'PRESCRIPTION'),
    'otcAuthorizedCommercialized', (
      select count(*) from public.ff_catalog_commercial_refs
      where regulatory_class = 'OTC'
        and authorization_status = 'authorized'
        and commercialization_status = 'commercialized'
    ),
    'unclassified', (select count(*) from public.ff_catalog_commercial_refs where regulatory_class = 'UNKNOWN'),
    'withPhoto', (
      select count(*) from public.ff_catalog_commercial_refs ref
      where exists (
        select 1 from public.ff_catalog_media media
        where media.commercial_ref_id = ref.id or media.medicine_id = ref.medicine_id
      )
    ),
    'withoutPhoto', (
      select count(*) from public.ff_catalog_commercial_refs ref
      where not exists (
        select 1 from public.ff_catalog_media media
        where media.commercial_ref_id = ref.id or media.medicine_id = ref.medicine_id
      )
    ),
    'photosAuthorized', (
      select count(*) from public.ff_catalog_media where license_status = 'commercial_cleared'
    ),
    'commercialized', (
      select count(*) from public.ff_catalog_commercial_refs
      where commercialization_status = 'commercialized'
    ),
    'notCommercialized', (
      select count(*) from public.ff_catalog_commercial_refs
      where commercialization_status = 'not_commercialized'
    ),
    'suspended', (
      select count(*) from public.ff_catalog_commercial_refs
      where authorization_status = 'suspended'
    ),
    'revoked', (
      select count(*) from public.ff_catalog_commercial_refs
      where authorization_status = 'revoked'
    ),
    'activeSupply', (
      select count(*) from public.ff_catalog_supply_issues where active
    ),
    'genericTypes', (select count(*) from public.ff_master_catalog_products),
    'duplicateCn', (
      select count(*) from (
        select value from public.ff_catalog_identifiers
        where scheme = 'cn'
        group by value
        having count(*) > 1
      ) duplicated
    ),
    'schedulesEnabled', (select count(*) from public.ff_catalog_sync_schedules where enabled),
    'published', (
      select count(*) from public.ff_catalog_commercial_refs
      where publication_status <> 'internal' or legal_publication_grant
    )
  );
$$;

drop function if exists public.ff_catalog_master_search(
  text, text, text, text, text, text, text, text, text, integer, integer
);

create function public.ff_catalog_master_search(
  p_query text default null,
  p_class text default null,
  p_authorization text default null,
  p_commercialization text default null,
  p_photo text default null,
  p_supply text default null,
  p_validation text default null,
  p_family text default null,
  p_subfamily text default null,
  p_page integer default 1,
  p_page_size integer default 25,
  p_sort text default null,
  p_dir text default null
) returns jsonb
language plpgsql
stable
security invoker
set search_path = pg_catalog, public
as $function$
declare
  v_query text := nullif(btrim(coalesce(p_query, '')), '');
  v_like text;
  v_class text := case
    when p_class = any (array['PARAPHARMACY', 'OTC', 'PRESCRIPTION', 'UNKNOWN']) then p_class
  end;
  v_authorization text := case
    when p_authorization = any (array['authorized', 'suspended', 'revoked', 'unknown']) then p_authorization
  end;
  v_commercialization text := case
    when p_commercialization = any (array[
      'commercialized', 'not_commercialized', 'unknown', 'suspended', 'revoked'
    ]) then p_commercialization
  end;
  v_photo text := case when p_photo = any (array['with', 'without']) then p_photo end;
  v_validation text := case
    when p_validation = any (array['pending', 'confirmed', 'conflict', 'rejected']) then p_validation
  end;
  v_family text := nullif(btrim(coalesce(p_family, '')), '');
  v_subfamily text := nullif(btrim(coalesce(p_subfamily, '')), '');
  v_page integer := least(greatest(coalesce(p_page, 1), 1), 5000);
  v_size integer := case when p_page_size = any (array[25, 50, 100]) then p_page_size else 25 end;
  v_sort text := case coalesce(p_sort, '')
    when 'imagen' then 'has_photo'
    when 'cn' then 'cn'
    when 'ean' then 'barcode'
    when 'nombre' then 'display_name'
    when 'laboratorio' then 'laboratory_name'
    when 'formato' then 'format_label'
    when 'tipo' then 'regulatory_class'
    when 'fuente' then 'source_name'
    when 'autorizacion' then 'authorization_status'
    when 'comercializacion' then 'commercialization_status'
    when 'publicacion' then 'publication_status'
    when 'actualizacion' then 'updated_at'
    else 'updated_at'
  end;
  v_dir text := case
    when coalesce(p_sort, '') = '' then 'desc'
    when lower(coalesce(p_dir, '')) = 'asc' then 'asc'
    else 'desc'
  end;
  v_where text := 'true';
  v_total integer;
  v_rows jsonb;
begin
  if v_class is not null then
    v_where := v_where || format(' and r.regulatory_class = %L', v_class);
  end if;
  if v_authorization is not null then
    v_where := v_where || format(' and r.authorization_status = %L', v_authorization);
  end if;
  if v_commercialization is not null then
    v_where := v_where || format(' and r.commercialization_status = %L', v_commercialization);
  end if;
  if v_validation is not null then
    v_where := v_where || format(' and r.validation_status = %L', v_validation);
  end if;
  if v_family is not null then
    v_where := v_where || format(' and r.family_label = %L', v_family);
  end if;
  if v_subfamily is not null then
    v_where := v_where || format(' and r.subfamily_label = %L', v_subfamily);
  end if;
  if p_supply = 'with' then
    v_where := v_where || ' and exists (select 1 from public.ff_catalog_supply_issues issue where issue.commercial_ref_id = r.id and issue.active)';
  end if;
  if v_photo = 'with' then
    v_where := v_where || ' and exists (select 1 from public.ff_catalog_media media where media.commercial_ref_id = r.id or media.medicine_id = r.medicine_id)';
  elsif v_photo = 'without' then
    v_where := v_where || ' and not exists (select 1 from public.ff_catalog_media media where media.commercial_ref_id = r.id or media.medicine_id = r.medicine_id)';
  end if;
  if v_query is not null then
    v_like := replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_');
    v_where := v_where || format(
      ' and (r.display_name ilike ''%%'' || %1$L || ''%%'' escape ''\'' or coalesce(r.brand, '''') ilike ''%%'' || %1$L || ''%%'' escape ''\'' or coalesce(r.laboratory_name, '''') ilike ''%%'' || %1$L || ''%%'' escape ''\'' or exists (select 1 from public.ff_catalog_medicines medicine where medicine.id = r.medicine_id and coalesce(medicine.active_ingredients, '''') ilike ''%%'' || %1$L || ''%%'' escape ''\'') or exists (select 1 from public.ff_catalog_identifiers code where code.commercial_ref_id = r.id and code.scheme = any (array[''cn'', ''ean'', ''gtin'']) and code.value = %2$L) or exists (select 1 from public.ff_catalog_medicines medicine where medicine.id = r.medicine_id and medicine.nregistro = %2$L))',
      v_like,
      v_query
    );
  end if;

  execute 'select count(*) from public.ff_catalog_commercial_refs r where ' || v_where into v_total;
  execute format(
    'select coalesce(jsonb_agg(jsonb_build_object(
        ''id'', id, ''name'', display_name, ''brand'', brand, ''laboratory'', laboratory_name,
        ''format'', format_label, ''family'', family_label, ''subfamily'', subfamily_label,
        ''productType'', regulatory_class, ''authorization'', authorization_status,
        ''commercialization'', commercialization_status, ''publication'', publication_status,
        ''validation'', validation_status, ''updatedAt'', updated_at, ''registration'', nregistro,
        ''cn'', cn, ''barcode'', barcode, ''hasPhoto'', has_photo,
        ''photoAuthorized'', photo_authorized, ''source'', source_name
      ) order by %1$s %2$s nulls last, id asc), ''[]''::jsonb)
     from (
       select r.id, r.display_name, r.brand, r.laboratory_name, r.format_label, r.family_label,
         r.subfamily_label, r.regulatory_class, r.authorization_status, r.commercialization_status,
         r.publication_status, r.validation_status, r.updated_at, medicine.nregistro, cn.value as cn,
         (select code.value from public.ff_catalog_identifiers code
           where code.commercial_ref_id = r.id and code.scheme = any (array[''ean'', ''gtin''])
           order by code.scheme limit 1) as barcode,
         exists (select 1 from public.ff_catalog_media media
           where media.commercial_ref_id = r.id or media.medicine_id = r.medicine_id) as has_photo,
         exists (select 1 from public.ff_catalog_media media
           where (media.commercial_ref_id = r.id or media.medicine_id = r.medicine_id)
             and media.license_status = ''commercial_cleared'') as photo_authorized,
         coalesce(source.name, ''CIMA/AEMPS'') as source_name
       from public.ff_catalog_commercial_refs r
       left join public.ff_catalog_medicines medicine on medicine.id = r.medicine_id
       left join public.ff_catalog_identifiers cn
         on cn.commercial_ref_id = r.id and cn.scheme = ''cn''
       left join public.ff_catalog_sources source on source.id = cn.source_id
       where %3$s
       order by %1$s %2$s nulls last, r.id asc
       offset %4$s limit %5$s
     ) page',
    v_sort,
    v_dir,
    v_where,
    (v_page - 1) * v_size,
    v_size
  ) into v_rows;

  return jsonb_build_object(
    'page', v_page,
    'pageSize', v_size,
    'total', v_total,
    'sort', case v_sort
      when 'has_photo' then 'imagen'
      when 'cn' then 'cn'
      when 'barcode' then 'ean'
      when 'display_name' then 'nombre'
      when 'laboratory_name' then 'laboratorio'
      when 'format_label' then 'formato'
      when 'regulatory_class' then 'tipo'
      when 'source_name' then 'fuente'
      when 'authorization_status' then 'autorizacion'
      when 'commercialization_status' then 'comercializacion'
      when 'publication_status' then 'publicacion'
      else 'actualizacion'
    end,
    'direction', v_dir,
    'rows', v_rows
  );
end;
$function$;

drop function if exists public.ff_catalog_master_laboratories(text, integer, integer);

create function public.ff_catalog_master_laboratories(
  p_query text default null,
  p_page integer default 1,
  p_page_size integer default 50,
  p_sort text default null,
  p_dir text default null
) returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  with params as (
    select
      nullif(
        replace(replace(replace(btrim(coalesce(p_query, '')), '\', '\\'), '%', '\%'), '_', '\_'),
        ''
      ) as q,
      least(greatest(coalesce(p_page, 1), 1), 500) as page,
      case when p_page_size = any (array[25, 50, 100]) then p_page_size else 50 end as page_size,
      case
        when coalesce(nullif(btrim(p_sort), ''), 'presentaciones') = any (
          array['nombre', 'presentaciones', 'sin_receta', 'con_receta']
        )
        then coalesce(nullif(btrim(p_sort), ''), 'presentaciones')
        else 'presentaciones'
      end as sort_key,
      case
        when coalesce(nullif(btrim(p_sort), ''), '') = '' then 'desc'
        when lower(coalesce(p_dir, '')) = 'asc' then 'asc'
        else 'desc'
      end as sort_dir
  ),
  grouped as (
    select
      laboratory_name as name,
      count(*)::integer as presentations,
      count(*) filter (where regulatory_class = 'OTC')::integer as otc,
      count(*) filter (where regulatory_class = 'PRESCRIPTION')::integer as prescription
    from public.ff_catalog_commercial_refs
    cross join params
    where laboratory_name is not null
      and btrim(laboratory_name) <> ''
      and (params.q is null or laboratory_name ilike '%' || params.q || '%' escape '\')
    group by laboratory_name
  )
  select jsonb_build_object(
    'total', (select count(*) from grouped),
    'page', (select page from params),
    'pageSize', (select page_size from params),
    'sort', (select sort_key from params),
    'direction', (select sort_dir from params),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', name,
        'presentations', presentations,
        'otc', otc,
        'prescription', prescription
      ) order by
        case when sort_key = 'nombre' and sort_dir = 'asc' then name end asc nulls last,
        case when sort_key = 'nombre' and sort_dir = 'desc' then name end desc nulls last,
        case when sort_key = 'presentaciones' and sort_dir = 'asc' then presentations end asc nulls last,
        case when sort_key = 'presentaciones' and sort_dir = 'desc' then presentations end desc nulls last,
        case when sort_key = 'sin_receta' and sort_dir = 'asc' then otc end asc nulls last,
        case when sort_key = 'sin_receta' and sort_dir = 'desc' then otc end desc nulls last,
        case when sort_key = 'con_receta' and sort_dir = 'asc' then prescription end asc nulls last,
        case when sort_key = 'con_receta' and sort_dir = 'desc' then prescription end desc nulls last,
        name asc
      )
      from (
        select grouped.*, params.sort_key, params.sort_dir
        from grouped
        cross join params
        order by
          case when params.sort_key = 'nombre' and params.sort_dir = 'asc' then grouped.name end asc nulls last,
          case when params.sort_key = 'nombre' and params.sort_dir = 'desc' then grouped.name end desc nulls last,
          case when params.sort_key = 'presentaciones' and params.sort_dir = 'asc' then grouped.presentations end asc nulls last,
          case when params.sort_key = 'presentaciones' and params.sort_dir = 'desc' then grouped.presentations end desc nulls last,
          case when params.sort_key = 'sin_receta' and params.sort_dir = 'asc' then grouped.otc end asc nulls last,
          case when params.sort_key = 'sin_receta' and params.sort_dir = 'desc' then grouped.otc end desc nulls last,
          case when params.sort_key = 'con_receta' and params.sort_dir = 'asc' then grouped.prescription end asc nulls last,
          case when params.sort_key = 'con_receta' and params.sort_dir = 'desc' then grouped.prescription end desc nulls last,
          grouped.name asc
        offset (select (page - 1) * page_size from params)
        limit (select page_size from params)
      ) page
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.ff_catalog_master_search(
  text, text, text, text, text, text, text, text, text, integer, integer, text, text
) from public;
revoke all on function public.ff_catalog_master_laboratories(text, integer, integer, text, text) from public;

grant execute on function public.ff_catalog_master_indicators() to authenticated;
grant execute on function public.ff_catalog_master_search(
  text, text, text, text, text, text, text, text, text, integer, integer, text, text
) to authenticated;
grant execute on function public.ff_catalog_master_laboratories(text, integer, integer, text, text) to authenticated;

create index if not exists ff_catalog_ref_name_sort_idx
  on public.ff_catalog_commercial_refs (display_name, id);
create index if not exists ff_catalog_ref_laboratory_sort_idx
  on public.ff_catalog_commercial_refs (laboratory_name, id);
