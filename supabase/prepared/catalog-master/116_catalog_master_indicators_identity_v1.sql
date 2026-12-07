-- Preparada desde supabase/migrations/116_catalog_master_indicators_identity_v1.sql
-- La migración original no se modifica. Sigue siendo el registro aplicado en farmafacil_cima_a1.
-- Esta copia no entra en supabase/migrations. Su número definitivo se asigna al elegir la rama de integración.
-- Rechaza producción, STAGING y la base histórica. Exige la autorización de sesión «preparado».

-- =============================================================================
-- 116_catalog_master_indicators_identity_v1.sql
-- Indicadores del maestro y decisiones de identidad del importador.
-- No publica, no descarga fotografías y no altera las referencias.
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
    'totalRefs', (select count(*) from public.ff_catalog_commercial_refs),
    'commercialRefs', (
      select count(*) from public.ff_catalog_commercial_refs where medicine_id is not null
    ),
    'medicines', (select count(*) from public.ff_catalog_medicines),
    'medicinesOtc', (select count(*) from public.ff_catalog_medicines where receta is false),
    'medicinesPrescription', (select count(*) from public.ff_catalog_medicines where receta is true),
    'presentations', (
      select count(*) from public.ff_catalog_commercial_refs where medicine_id is not null
    ),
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
    'snsAccessories', (
      select count(*) from public.ff_catalog_commercial_refs where regulatory_class = 'SNS_ACCESSORY'
    ),
    'withPhoto', (
      select count(*) from public.ff_catalog_commercial_refs ref
      where ref.medicine_id is not null
        and exists (
          select 1 from public.ff_catalog_media media
          where media.commercial_ref_id = ref.id or media.medicine_id = ref.medicine_id
        )
    ),
    'withoutPhoto', (
      select count(*) from public.ff_catalog_commercial_refs ref
      where ref.medicine_id is not null
        and not exists (
          select 1 from public.ff_catalog_media media
          where media.commercial_ref_id = ref.id or media.medicine_id = ref.medicine_id
        )
    ),
    'photosAuthorized', (
      select count(*) from public.ff_catalog_media where license_status = 'commercial_cleared'
    ),
    'photosBySource', coalesce((
      select jsonb_agg(jsonb_build_object(
        'source', grouped.source_name,
        'kind', grouped.kind_label,
        'available', grouped.available,
        'authorized', grouped.authorized
      ) order by grouped.available desc)
      from (
        select
          s.name as source_name,
          case m.kind
            when 'formafarmac' then 'Forma farmacéutica'
            when 'materialas' then 'Material de acondicionamiento'
            else m.kind
          end as kind_label,
          count(*)::int as available,
          count(*) filter (where m.license_status = 'commercial_cleared')::int as authorized
        from public.ff_catalog_media m
        join public.ff_catalog_sources s
          on s.code = case when m.medicine_id is not null then 'cima' else 'other' end
        group by s.name, kind_label
      ) grouped
    ), '[]'::jsonb),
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

alter table public.ff_catalog_import_review_rows
  drop constraint if exists ff_catalog_review_decision_chk;

alter table public.ff_catalog_import_review_rows
  add constraint ff_catalog_review_decision_chk check (
    decision = any (array[
      'rejected', 'duplicate', 'conflict', 'identity_conflict', 'identity_pending',
      'existing_cima', 'existing_accessory', 'exact', 'name_review',
      'declared_parapharmacy', 'new'
    ])
  );

do $$
declare
  def text;
  approval text;
  next text;
begin
  def := pg_get_functiondef(
    'public.ff_catalog_confirm_universal_import(uuid, text[], integer[], integer[])'::regprocedure
  );
  approval := replace(
    def,
    '''rejected'', ''duplicate'', ''conflict'', ''name_review''',
    '''rejected'', ''duplicate'', ''conflict'', ''identity_conflict'', ''identity_pending'', ''name_review'''
  );
  if approval = def then
    raise exception 'confirm_approval_list_not_patched';
  end if;
  next := replace(
    approval,
    'v_row.decision = any (array[''conflict'', ''name_review''])',
    'v_row.decision = any (array[''conflict'', ''identity_conflict'', ''identity_pending'', ''name_review''])'
  );
  if next = approval then
    raise exception 'confirm_conflict_list_not_patched';
  end if;
  execute next;
end $$;
