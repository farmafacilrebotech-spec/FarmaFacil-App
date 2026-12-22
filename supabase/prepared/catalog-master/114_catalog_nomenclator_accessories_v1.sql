-- Preparada desde supabase/migrations/114_catalog_nomenclator_accessories_v1.sql
-- La migración original no se modifica. Sigue siendo el registro aplicado en farmafacil_cima_a1.
-- Esta copia no entra en supabase/migrations. Su número definitivo se asigna al elegir la rama de integración.
-- Rechaza producción, STAGING y la base histórica. Exige la autorización de sesión «preparado».

-- =============================================================================
-- 114_catalog_nomenclator_accessories_v1.sql
-- Efectos y accesorios en alta del Nomenclátor de Facturación.
-- No importa medicamentos, no publica y no toca staging ni producción.
-- La revisión jurídica definitiva sigue pendiente. La fuente exige atribución.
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

alter table public.ff_catalog_sources
  drop constraint if exists ff_catalog_sources_code_chk;

alter table public.ff_catalog_sources
  add constraint ff_catalog_sources_code_chk check (
    code = any (array[
      'cima', 'excel', 'pharmacy', 'laboratory', 'distributor',
      'medipim', 'pharmadb', 'bot_plus', 'aecoc', 'nomenclator_sns', 'other'
    ])
  );

insert into public.ff_catalog_sources (code, name, priority, reuse_rights)
values (
  'nomenclator_sns',
  'Nomenclátor del Ministerio de Sanidad',
  15,
  'internal_only_attribution_required'
)
on conflict (code) do update
set name = excluded.name,
    priority = excluded.priority,
    reuse_rights = excluded.reuse_rights;

alter table public.ff_catalog_commercial_refs
  drop constraint if exists ff_catalog_ref_class_chk;

alter table public.ff_catalog_commercial_refs
  add constraint ff_catalog_ref_class_chk check (
    regulatory_class = any (array[
      'PARAPHARMACY', 'OTC', 'PRESCRIPTION', 'UNKNOWN', 'SNS_ACCESSORY'
    ])
  );

create or replace function public.ff_catalog_register_nomenclator_accessory(
  p_cn text,
  p_name text,
  p_generic_name text,
  p_laboratory_code text,
  p_laboratory_name text,
  p_listed_on date,
  p_contribution text,
  p_pvp text,
  p_reference_price text,
  p_edition text
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_existing uuid;
  v_class text;
  v_medicine uuid;
  v_source uuid;
  v_ref uuid;
  v_hash text;
begin
  if current_database() ~* '(dazfdcjscnpfvhcyjddt|gsnohwsvjxpjfcsstnfd)'
     or current_database() = 'farmafacil_cima_a1' then
    raise exception 'nomenclator_refuses_unexpected_database' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.ff_catalog_environment
    where id and kind = 'prepared-local'
  ) then
    raise exception 'catalog_environment_not_authorized' using errcode = '42501';
  end if;
  if session_user <> 'postgres'
     and not public.ff_has_platform_permission('platform.pharmacies.write') then
    raise exception 'catalog_master_write_forbidden' using errcode = '42501';
  end if;
  if p_cn is null or p_cn !~ '^[0-9]{6,7}$' then
    raise exception 'cn_format' using errcode = '23514';
  end if;
  if nullif(btrim(coalesce(p_name, '')), '') is null
     or nullif(btrim(coalesce(p_laboratory_name, '')), '') is null then
    raise exception 'accessory_incomplete' using errcode = '23514';
  end if;

  select s.id into v_source
  from public.ff_catalog_sources s
  where s.code = 'nomenclator_sns';
  if v_source is null then
    raise exception 'unknown_catalog_source' using errcode = '23503';
  end if;

  select i.commercial_ref_id into v_existing
  from public.ff_catalog_identifiers i
  where i.scheme = 'cn' and i.value = p_cn;

  if v_existing is not null then
    select r.regulatory_class, r.medicine_id
      into v_class, v_medicine
    from public.ff_catalog_commercial_refs r
    where r.id = v_existing;
    if v_medicine is not null or v_class is distinct from 'SNS_ACCESSORY' then
      raise exception 'cn_already_classified' using errcode = '23505';
    end if;
    return v_existing;
  end if;

  insert into public.ff_catalog_commercial_refs (
    display_name, brand, laboratory_name, format_label, family_label,
    regulatory_class, validation_status, publication_status,
    commercialization_status, legal_publication_grant
  ) values (
    btrim(p_name), null, btrim(p_laboratory_name), null, nullif(btrim(coalesce(p_generic_name, '')), ''),
    'SNS_ACCESSORY', 'pending', 'internal',
    'unknown', false
  )
  returning id into v_ref;

  insert into public.ff_catalog_identifiers (
    commercial_ref_id, scheme, value, source_id
  ) values (
    v_ref, 'cn', p_cn, v_source
  );

  v_hash := md5(
    'nomenclator_sns|' || p_edition || '|' || p_cn || '|' || btrim(p_name)
    || '|' || coalesce(btrim(p_generic_name), '')
    || '|' || coalesce(btrim(p_laboratory_code), '')
    || '|' || btrim(p_laboratory_name)
    || '|' || coalesce(p_listed_on::text, '')
  );

  insert into public.ff_catalog_source_facts (
    commercial_ref_id, source_id, field_name, value_json, payload_hash
  ) values (
    v_ref,
    v_source,
    'nomenclator_accessory',
    jsonb_build_object(
      'edition', p_edition,
      'source_title', 'Nomenclátor de Facturación de NOVIEMBRE -2026',
      'source_url', 'https://www.sanidad.gob.es/profesionales/nomenclator.do',
      'legal_notice_url', 'https://www.sanidad.gob.es/avisoLegal/',
      'legal_notice_checked_on', '2026-11-27',
      'attribution', 'Ministerio de Sanidad. Nomenclátor de Facturación de noviembre de 2026.',
      'cn', p_cn,
      'official_name', btrim(p_name),
      'generic_accessory', nullif(btrim(coalesce(p_generic_name, '')), ''),
      'laboratory_code', nullif(btrim(coalesce(p_laboratory_code, '')), ''),
      'laboratory_name', btrim(p_laboratory_name),
      'nomenclator_status', 'ALTA',
      'listed_on', p_listed_on,
      'stage', 'identified',
      'financing_not_pharmacy_price', jsonb_build_object(
        'beneficiary_contribution', nullif(btrim(coalesce(p_contribution, '')), ''),
        'pvp_with_vat', nullif(btrim(coalesce(p_pvp, '')), ''),
        'reference_price', nullif(btrim(coalesce(p_reference_price, '')), '')
      )
    ),
    v_hash
  );

  return v_ref;
end;
$$;

comment on function public.ff_catalog_register_nomenclator_accessory(
  text, text, text, text, text, date, text, text, text, text
) is
  'Alta idempotente de un efecto o accesorio en alta. No escribe EAN ni precio de farmacia.';

revoke all on function public.ff_catalog_register_nomenclator_accessory(
  text, text, text, text, text, date, text, text, text, text
) from public;

grant execute on function public.ff_catalog_register_nomenclator_accessory(
  text, text, text, text, text, date, text, text, text, text
) to postgres;

create or replace function public.ff_catalog_master_indicators()
returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  select jsonb_build_object(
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

do $$
declare
  def text;
  next text;
begin
  def := pg_get_functiondef(
    'public.ff_catalog_master_search(text,text,text,text,text,text,text,text,text,integer,integer,text,text)'::regprocedure
  );
  next := replace(
    def,
    '''UNKNOWN'']) then p_class',
    '''UNKNOWN'', ''SNS_ACCESSORY'']) then p_class'
  );
  if next = def then
    raise exception 'search_whitelist_not_patched';
  end if;
  execute next;

  def := pg_get_functiondef(
    'public.ff_catalog_master_laboratories(text,integer,integer,text,text)'::regprocedure
  );
  next := replace(
    def,
    'btrim(laboratory_name) <> ''''',
    'btrim(laboratory_name) <> '''' and regulatory_class <> ''SNS_ACCESSORY'''
  );
  if next = def then
    raise exception 'laboratory_rollup_not_patched';
  end if;
  execute next;
end $$;
