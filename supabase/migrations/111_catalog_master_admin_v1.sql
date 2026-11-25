-- =============================================================================
-- 111_catalog_master_admin_v1.sql
-- Consultas del maestro de productos para SuperAdmin.
-- No activa programaciones, no publica y no toca staging ni producción.
-- =============================================================================

do $$
begin
  if current_database() ~* '(dazfdcjscnpfvhcyjddt|gsnohwsvjxpjfcsstnfd)' then
    raise exception 'cima_master_refuses_shared_database'
      using errcode = '42501';
  end if;
end $$;

-- Tamaño en bytes. Cada tabla base entra una vez:
-- cuerpo (heap) + auxiliar TOAST + índices. No se cruza con los payloads.
create or replace function public.ff_catalog_storage_bytes()
returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  with base as (
    select c.oid
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and c.relname like 'ff\_catalog%' escape '\'
  )
  select jsonb_build_object(
    'databaseBytes', pg_database_size(current_database()),
    'heapBytes', coalesce((select sum(pg_relation_size(oid)) from base), 0),
    'auxiliaryBytes', coalesce((select sum(pg_table_size(oid) - pg_relation_size(oid)) from base), 0),
    'indexBytes', coalesce((select sum(pg_indexes_size(oid)) from base), 0),
    'catalogBytes', coalesce((select sum(pg_total_relation_size(oid)) from base), 0),
    'payloadCount', (select count(*) from public.ff_catalog_source_payloads),
    'duplicatePayloads', (
      select count(*) from (
        select 1
        from public.ff_catalog_source_payloads
        group by source_id, entity_type, entity_key, payload_hash
        having count(*) > 1
      ) duplicated
    ),
    'criterion', 'bytes-once'
  );
$$;

create index if not exists ff_catalog_ref_updated_idx
  on public.ff_catalog_commercial_refs (updated_at desc, id);

create index if not exists ff_catalog_ref_filters_idx
  on public.ff_catalog_commercial_refs (
    regulatory_class, authorization_status, commercialization_status
  );

create index if not exists ff_catalog_media_ref_idx
  on public.ff_catalog_media (commercial_ref_id)
  where commercial_ref_id is not null;

create index if not exists ff_catalog_media_medicine_idx
  on public.ff_catalog_media (medicine_id)
  where medicine_id is not null;

create index if not exists ff_catalog_supply_active_ref_idx
  on public.ff_catalog_supply_issues (commercial_ref_id)
  where active;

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

create or replace function public.ff_catalog_master_search(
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
  p_page_size integer default 25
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
      ) order by updated_at desc, id), ''[]''::jsonb)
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
       where %s
       order by r.updated_at desc, r.id
       offset %s limit %s
     ) page',
    v_where,
    (v_page - 1) * v_size,
    v_size
  ) into v_rows;

  return jsonb_build_object(
    'page', v_page,
    'pageSize', v_size,
    'total', v_total,
    'rows', v_rows
  );
end;
$function$;

create or replace function public.ff_catalog_master_sheet(p_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  select jsonb_build_object(
    'id', r.id,
    'name', r.display_name,
    'brand', r.brand,
    'laboratory', r.laboratory_name,
    'format', r.format_label,
    'family', r.family_label,
    'subfamily', r.subfamily_label,
    'productType', r.regulatory_class,
    'validation', r.validation_status,
    'publication', r.publication_status,
    'commercialization', r.commercialization_status,
    'authorization', r.authorization_status,
    'updatedAt', r.updated_at,
    'cn', (
      select value from public.ff_catalog_identifiers
      where commercial_ref_id = r.id and scheme = 'cn' limit 1
    ),
    'barcode', (
      select value from public.ff_catalog_identifiers
      where commercial_ref_id = r.id and scheme = any (array['ean', 'gtin'])
      order by scheme limit 1
    ),
    'registration', m.nregistro,
    'prescription', m.receta,
    'authorizationAt', m.authorization_at,
    'suspensionAt', m.suspension_at,
    'revocationAt', m.revocation_at,
    'ingredients', m.active_ingredients,
    'dose', m.dose,
    'form', m.pharmaceutical_form,
    'routes', m.administration_routes,
    'atcCode', m.atc_code,
    'atcName', m.atc_name,
    'leafletUrl', m.leaflet_url,
    'leafletUpdatedAt', m.leaflet_updated_at,
    'technicalSheetUrl', m.technical_sheet_url,
    'technicalSheetUpdatedAt', m.technical_sheet_updated_at,
    'source', coalesce(src.name, 'CIMA/AEMPS'),
    'images', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', media.kind,
        'license', media.license_status,
        'officialUrl', media.remote_url,
        'updatedAt', media.source_updated_at
      ) order by media.kind)
      from public.ff_catalog_media media
      where media.commercial_ref_id = r.id or media.medicine_id = r.medicine_id
    ), '[]'::jsonb),
    'supply', coalesce((
      select jsonb_agg(jsonb_build_object(
        'active', issue.active,
        'note', issue.note,
        'startedOn', issue.started_on,
        'expectedEndOn', issue.expected_end_on,
        'observedAt', issue.observed_at
      ) order by issue.observed_at desc)
      from public.ff_catalog_supply_issues issue
      where issue.commercial_ref_id = r.id
    ), '[]'::jsonb),
    'conflicts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'field', conflict.field_name,
        'status', conflict.status,
        'createdAt', conflict.created_at
      ) order by conflict.created_at desc)
      from (
        select field_name, status, created_at
        from public.ff_catalog_conflicts
        where commercial_ref_id = r.id
        order by created_at desc
        limit 20
      ) conflict
    ), '[]'::jsonb),
    'alerts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', alert.alert_kind,
        'summary', alert.summary,
        'createdAt', alert.created_at
      ) order by alert.created_at desc)
      from (
        select alert_kind, summary, created_at
        from public.ff_catalog_regulatory_alerts
        where entity_key = m.nregistro
        order by created_at desc
        limit 20
      ) alert
    ), '[]'::jsonb)
  )
  from public.ff_catalog_commercial_refs r
  left join public.ff_catalog_medicines m on m.id = r.medicine_id
  left join public.ff_catalog_identifiers cn
    on cn.commercial_ref_id = r.id and cn.scheme = 'cn'
  left join public.ff_catalog_sources src on src.id = cn.source_id
  where r.id = p_id;
$$;

create or replace function public.ff_catalog_master_activity()
returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  select jsonb_build_object(
    'alertsByKind', coalesce((
      select jsonb_object_agg(alert_kind, total)
      from (
        select alert_kind, count(*) total
        from public.ff_catalog_regulatory_alerts
        group by alert_kind
      ) grouped
    ), '{}'::jsonb),
    'recentAlerts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', alert_kind, 'summary', summary, 'createdAt', created_at, 'entity', entity_key
      ) order by created_at desc)
      from (
        select alert_kind, summary, created_at, entity_key
        from public.ff_catalog_regulatory_alerts
        order by created_at desc
        limit 25
      ) recent
    ), '[]'::jsonb),
    'activeSupply', coalesce((
      select jsonb_agg(jsonb_build_object(
        'cn', cn, 'note', note, 'startedOn', started_on, 'expectedEndOn', expected_end_on
      ) order by observed_at desc)
      from (
        select cn.value as cn, issue.note, issue.started_on, issue.expected_end_on, issue.observed_at
        from public.ff_catalog_supply_issues issue
        left join public.ff_catalog_identifiers cn
          on cn.commercial_ref_id = issue.commercial_ref_id and cn.scheme = 'cn'
        where issue.active
        order by issue.observed_at desc
        limit 25
      ) supply
    ), '[]'::jsonb),
    'openConflicts', (
      select count(*) from public.ff_catalog_conflicts where status = 'open'
    ),
    'openIncidents', (
      select count(*) from public.ff_catalog_pending_incidents where status = 'open'
    ),
    'incidents', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', incident_kind, 'key', external_key, 'openedAt', opened_at
      ) order by opened_at desc)
      from (
        select incident_kind, external_key, opened_at
        from public.ff_catalog_pending_incidents
        where status = 'open'
        order by opened_at desc
        limit 20
      ) incident
    ), '[]'::jsonb)
  );
$$;

create or replace function public.ff_catalog_master_sources()
returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'code', source.code,
    'name', source.name,
    'references', (
      select count(*) from public.ff_catalog_identifiers identifier
      where identifier.source_id = source.id and identifier.scheme = 'cn'
    ),
    'rights', source.reuse_rights
  ) order by source.priority, source.name), '[]'::jsonb)
  from public.ff_catalog_sources source;
$$;

create or replace function public.ff_catalog_master_laboratories(
  p_query text default null,
  p_page integer default 1,
  p_page_size integer default 50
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
      case when p_page_size = any (array[25, 50, 100]) then p_page_size else 50 end as page_size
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
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', name,
        'presentations', presentations,
        'otc', otc,
        'prescription', prescription
      ) order by presentations desc, name)
      from (
        select * from grouped
        order by presentations desc, name
        offset (select (page - 1) * page_size from params)
        limit (select page_size from params)
      ) page
    ), '[]'::jsonb)
  );
$$;

create or replace function public.ff_catalog_master_generic_types()
returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'name', generic_product_type
  ) order by id), '[]'::jsonb)
  from public.ff_master_catalog_products;
$$;

create table if not exists public.ff_isolated_staff_accounts (
  profile_id uuid primary key references public.profiles (id),
  email text not null,
  password_hash text not null,
  full_name text not null,
  constraint ff_isolated_staff_email_chk check (position('@' in lower(email)) > 1)
);

create unique index if not exists ff_isolated_staff_email_uidx
  on public.ff_isolated_staff_accounts (lower(email));

revoke all on table public.ff_isolated_staff_accounts from public;
revoke all on table public.ff_isolated_staff_accounts from authenticated;

create or replace function public.ff_isolated_staff_lookup(p_email text)
returns table (
  profile_id uuid,
  password_hash text,
  full_name text,
  email text,
  is_superadmin boolean
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select
    account.profile_id,
    account.password_hash,
    account.full_name,
    account.email,
    exists (
      select 1
      from public.platform_user_roles assignment
      join public.platform_roles role on role.id = assignment.platform_role_id
      where assignment.profile_id = account.profile_id
        and role.key = 'PLATFORM_SUPERADMIN'
    )
  from public.ff_isolated_staff_accounts account
  where lower(account.email) = lower(btrim(p_email));
$$;

create or replace function public.ff_isolated_staff_session(p_profile_id uuid)
returns table (
  profile_id uuid,
  full_name text,
  email text,
  is_superadmin boolean
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select
    account.profile_id,
    account.full_name,
    account.email,
    exists (
      select 1
      from public.platform_user_roles assignment
      join public.platform_roles role on role.id = assignment.platform_role_id
      where assignment.profile_id = account.profile_id
        and role.key = 'PLATFORM_SUPERADMIN'
    )
  from public.ff_isolated_staff_accounts account
  where account.profile_id = p_profile_id;
$$;

revoke all on function public.ff_isolated_staff_lookup(text) from public;
revoke all on function public.ff_isolated_staff_session(uuid) from public;
revoke all on function public.ff_isolated_staff_lookup(text) from authenticated;
revoke all on function public.ff_isolated_staff_session(uuid) from authenticated;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'ff_catalog_app') then
    create role ff_catalog_app login nobypassrls;
  end if;
  execute 'grant authenticated to ff_catalog_app';
  execute 'grant usage on schema public to ff_catalog_app';
  execute 'grant execute on function public.ff_isolated_staff_lookup(text) to ff_catalog_app';
  execute 'grant execute on function public.ff_isolated_staff_session(uuid) to ff_catalog_app';
end $$;

grant select on table public.ff_master_catalog_products to authenticated;

revoke all on function public.ff_catalog_storage_bytes() from public;
revoke all on function public.ff_catalog_master_indicators() from public;
revoke all on function public.ff_catalog_master_search(
  text, text, text, text, text, text, text, text, text, integer, integer
) from public;
revoke all on function public.ff_catalog_master_sheet(uuid) from public;
revoke all on function public.ff_catalog_master_activity() from public;
revoke all on function public.ff_catalog_master_sources() from public;
revoke all on function public.ff_catalog_master_laboratories(text, integer, integer) from public;
revoke all on function public.ff_catalog_master_generic_types() from public;

grant execute on function public.ff_catalog_storage_bytes() to authenticated;
grant execute on function public.ff_catalog_master_indicators() to authenticated;
grant execute on function public.ff_catalog_master_search(
  text, text, text, text, text, text, text, text, text, integer, integer
) to authenticated;
grant execute on function public.ff_catalog_master_sheet(uuid) to authenticated;
grant execute on function public.ff_catalog_master_activity() to authenticated;
grant execute on function public.ff_catalog_master_sources() to authenticated;
grant execute on function public.ff_catalog_master_laboratories(text, integer, integer) to authenticated;
grant execute on function public.ff_catalog_master_generic_types() to authenticated;
