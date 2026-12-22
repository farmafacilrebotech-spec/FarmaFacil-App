-- Preparada desde supabase/migrations/115_catalog_universal_import_v1.sql
-- La migración original no se modifica. Sigue siendo el registro aplicado en farmafacil_cima_a1.
-- Esta copia no entra en supabase/migrations. Su número definitivo se asigna al elegir la rama de integración.
-- Rechaza producción, STAGING y la base histórica. Exige la autorización de sesión «preparado».

-- =============================================================================
-- 115_catalog_universal_import_v1.sql
-- Asistente universal de catálogos comerciales. Solo la base aislada.
-- Precio, stock y fotografías no entran en el maestro compartido.
-- Una cesión no acreditada permanece en el área de revisión.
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

create table if not exists public.ff_catalog_import_mappings (
  id uuid primary key default gen_random_uuid(),
  provider_name text not null,
  provider_type text not null,
  mapping jsonb not null,
  updated_at timestamptz not null default now(),
  constraint ff_catalog_import_mapping_provider_chk check (
    provider_type = any (array[
      'pharmacy', 'laboratory', 'manufacturer', 'distributor',
      'information_provider', 'pharmacy_software'
    ])
  ),
  constraint ff_catalog_import_mapping_name_chk check (length(btrim(provider_name)) > 0)
);

create unique index if not exists ff_catalog_import_mappings_provider_uidx
  on public.ff_catalog_import_mappings (lower(provider_name), provider_type);

create table if not exists public.ff_catalog_universal_imports (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'validated',
  source_name text not null,
  provider_type text not null,
  catalog_on date,
  origin text,
  reuse_rights text not null,
  restrictions text,
  file_name text not null,
  sheet_name text,
  headers jsonb not null,
  mapping jsonb not null,
  summary jsonb not null,
  result jsonb,
  actor_name text not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  confirmed_by uuid,
  constraint ff_catalog_universal_import_status_chk check (
    status = any (array['validated', 'cancelled', 'confirmed'])
  ),
  constraint ff_catalog_universal_import_provider_chk check (
    provider_type = any (array[
      'pharmacy', 'laboratory', 'manufacturer', 'distributor',
      'information_provider', 'pharmacy_software'
    ])
  ),
  constraint ff_catalog_universal_import_rights_chk check (
    reuse_rights = any (array[
      'unreviewed', 'tenant_owned', 'tenant_supplied',
      'internal_only_attribution_required', 'commercial_cleared'
    ])
  )
);

create table if not exists public.ff_catalog_import_review_rows (
  id uuid primary key default gen_random_uuid(),
  import_id uuid not null references public.ff_catalog_universal_imports (id) on delete cascade,
  row_index integer not null,
  decision text not null,
  group_key text not null,
  approval text not null default 'pending',
  match_ref_id uuid,
  issues jsonb not null default '[]'::jsonb,
  cn text,
  ean text,
  supplier_ref text,
  display_name text,
  brand text,
  manufacturer text,
  laboratory_name text,
  format_label text,
  family_label text,
  subfamily_label text,
  description text,
  declared_class text,
  price_text text,
  stock_text text,
  photo_url text,
  constraint ff_catalog_review_row_uidx unique (import_id, row_index),
  constraint ff_catalog_review_decision_chk check (
    decision = any (array[
      'rejected', 'duplicate', 'conflict', 'existing_cima', 'existing_accessory',
      'exact', 'name_review', 'declared_parapharmacy', 'new'
    ])
  ),
  constraint ff_catalog_review_approval_chk check (
    approval = any (array['pending', 'approved', 'rejected'])
  )
);

create index if not exists ff_catalog_review_rows_import_idx
  on public.ff_catalog_import_review_rows (import_id);

alter table public.ff_catalog_import_mappings enable row level security;
alter table public.ff_catalog_universal_imports enable row level security;
alter table public.ff_catalog_import_review_rows enable row level security;

drop policy if exists ff_catalog_import_mappings_write on public.ff_catalog_import_mappings;
create policy ff_catalog_import_mappings_write on public.ff_catalog_import_mappings
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_universal_imports_write on public.ff_catalog_universal_imports;
create policy ff_catalog_universal_imports_write on public.ff_catalog_universal_imports
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_review_rows_write on public.ff_catalog_import_review_rows;
create policy ff_catalog_review_rows_write on public.ff_catalog_import_review_rows
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

grant select, insert, update, delete on public.ff_catalog_import_mappings to authenticated;
grant select, insert, update, delete on public.ff_catalog_universal_imports to authenticated;
grant select, insert, update, delete on public.ff_catalog_import_review_rows to authenticated;

create or replace function public.ff_catalog_cancel_universal_import(p_import_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if session_user <> 'postgres'
     and not public.ff_has_platform_permission('platform.pharmacies.write') then
    raise exception 'catalog_import_forbidden' using errcode = '42501';
  end if;
  update public.ff_catalog_universal_imports
  set status = 'cancelled'
  where id = p_import_id
    and status = 'validated';
  if not found then
    raise exception 'catalog_import_not_cancellable' using errcode = '55000';
  end if;
end;
$$;

create or replace function public.ff_catalog_confirm_universal_import(
  p_import_id uuid,
  p_groups text[],
  p_approve_rows integer[],
  p_reject_rows integer[]
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_import public.ff_catalog_universal_imports%rowtype;
  v_source uuid;
  v_actor uuid;
  v_allowed boolean;
  v_row public.ff_catalog_import_review_rows%rowtype;
  v_ref uuid;
  v_class text;
  v_medicine uuid;
  v_brand text;
  v_laboratory text;
  v_format text;
  v_changed boolean;
  v_scheme text;
  v_created integer := 0;
  v_updated integer := 0;
  v_linked integer := 0;
  v_rejected integer := 0;
  v_conflicts integer := 0;
  v_held integer := 0;
  v_errors integer := 0;
  v_skipped integer := 0;
  v_processed integer := 0;
  v_result jsonb;
begin
  if session_user <> 'postgres'
     and not public.ff_has_platform_permission('platform.pharmacies.write') then
    raise exception 'catalog_import_forbidden' using errcode = '42501';
  end if;

  select * into v_import
  from public.ff_catalog_universal_imports
  where id = p_import_id
  for update;
  if not found then
    raise exception 'catalog_import_missing' using errcode = '02000';
  end if;
  if v_import.status = 'confirmed' then
    return v_import.result;
  end if;
  if v_import.status <> 'validated' then
    raise exception 'catalog_import_not_confirmable' using errcode = '55000';
  end if;

  perform set_config('statement_timeout', '120000', true);
  v_allowed := v_import.reuse_rights = any (array['commercial_cleared', 'tenant_owned']);
  select id into v_source from public.ff_catalog_sources where code = 'excel';
  if v_source is null then
    raise exception 'unknown_catalog_source' using errcode = '23503';
  end if;
  begin
    v_actor := nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  exception when others then
    v_actor := null;
  end;

  update public.ff_catalog_import_review_rows row
  set approval = case
    when row.decision = any (array['rejected', 'duplicate', 'conflict', 'name_review']) then 'rejected'
    when row.row_index = any (coalesce(p_reject_rows, array[]::integer[])) then 'rejected'
    when row.row_index = any (coalesce(p_approve_rows, array[]::integer[])) then 'approved'
    when row.group_key = any (coalesce(p_groups, array[]::text[])) then 'approved'
    else 'pending'
  end
  where row.import_id = p_import_id;

  for v_row in
    select * from public.ff_catalog_import_review_rows
    where import_id = p_import_id
    order by row_index
  loop
    v_processed := v_processed + 1;
    if v_row.approval <> 'approved' then
      if v_row.decision = any (array['conflict', 'name_review']) then
        v_conflicts := v_conflicts + 1;
      elsif v_row.decision = any (array['rejected', 'duplicate']) or v_row.approval = 'rejected' then
        v_rejected := v_rejected + 1;
      else
        v_skipped := v_skipped + 1;
      end if;
      continue;
    end if;
    if not v_allowed then
      v_held := v_held + 1;
      continue;
    end if;

    if v_row.decision = any (array['existing_cima', 'existing_accessory', 'exact'])
       and v_row.match_ref_id is not null then
      select regulatory_class, medicine_id, brand, laboratory_name, format_label
        into v_class, v_medicine, v_brand, v_laboratory, v_format
      from public.ff_catalog_commercial_refs
      where id = v_row.match_ref_id;
      if v_medicine is null
         and v_class = any (array['UNKNOWN', 'PARAPHARMACY'])
         and v_row.decision = 'exact' then
        v_changed := (coalesce(btrim(v_brand), '') = '' and coalesce(btrim(v_row.brand), '') <> '')
          or (coalesce(btrim(v_laboratory), '') = '' and coalesce(btrim(v_row.laboratory_name), '') <> '')
          or (coalesce(btrim(v_format), '') = '' and coalesce(btrim(v_row.format_label), '') <> '');
        update public.ff_catalog_commercial_refs
        set brand = case
              when coalesce(btrim(brand), '') = '' then nullif(btrim(v_row.brand), '')
              else brand
            end,
            laboratory_name = case
              when coalesce(btrim(laboratory_name), '') = '' then nullif(btrim(v_row.laboratory_name), '')
              else laboratory_name
            end,
            format_label = case
              when coalesce(btrim(format_label), '') = '' then nullif(btrim(v_row.format_label), '')
              else format_label
            end,
            updated_at = now()
        where id = v_row.match_ref_id
          and medicine_id is null
          and regulatory_class = any (array['UNKNOWN', 'PARAPHARMACY'])
          and publication_status <> 'published'
          and legal_publication_grant is false;
        if v_changed then
          v_updated := v_updated + 1;
        else
          v_linked := v_linked + 1;
        end if;
      else
        v_linked := v_linked + 1;
      end if;
      begin
        insert into public.ff_catalog_source_facts (
          commercial_ref_id, source_id, field_name, value_json, payload_hash
        ) values (
          v_row.match_ref_id,
          v_source,
          'commercial_catalog_sighting',
          jsonb_build_object(
            'import_id', p_import_id,
            'provider_name', v_import.source_name,
            'provider_type', v_import.provider_type,
            'reuse_rights', v_import.reuse_rights,
            'cn', v_row.cn,
            'ean', v_row.ean,
            'official_fields_preserved', true,
            'photo_stored', false
          ),
          md5(p_import_id::text || '|' || v_row.match_ref_id::text || '|' || coalesce(v_row.cn, '') || '|' || coalesce(v_row.ean, ''))
        );
      exception when unique_violation then
        null;
      end;
      continue;
    end if;

    if v_row.decision = any (array['new', 'declared_parapharmacy']) then
      if coalesce(btrim(v_row.display_name), '') = '' then
        v_errors := v_errors + 1;
        continue;
      end if;
      if v_row.cn is not null and exists (
        select 1 from public.ff_catalog_identifiers
        where scheme = 'cn' and value = v_row.cn
      ) then
        v_conflicts := v_conflicts + 1;
        continue;
      end if;
      if v_row.ean is not null and exists (
        select 1 from public.ff_catalog_identifiers
        where scheme = any (array['ean', 'gtin']) and value = v_row.ean
      ) then
        v_conflicts := v_conflicts + 1;
        continue;
      end if;
      insert into public.ff_catalog_commercial_refs (
        display_name, brand, laboratory_name, format_label,
        regulatory_class, validation_status, publication_status,
        commercialization_status, legal_publication_grant
      ) values (
        btrim(v_row.display_name),
        nullif(btrim(coalesce(v_row.brand, '')), ''),
        nullif(btrim(coalesce(v_row.laboratory_name, '')), ''),
        nullif(btrim(coalesce(v_row.format_label, '')), ''),
        'UNKNOWN', 'pending', 'internal', 'unknown', false
      )
      returning id into v_ref;
      if v_row.cn is not null then
        insert into public.ff_catalog_identifiers (commercial_ref_id, scheme, value, source_id)
        values (v_ref, 'cn', v_row.cn, v_source);
      end if;
      if v_row.ean is not null then
        insert into public.ff_catalog_identifiers (commercial_ref_id, scheme, value, source_id)
        values (v_ref, 'ean', v_row.ean, v_source);
      end if;
      v_scheme := case v_import.provider_type
        when 'distributor' then 'distributor_ref'
        when 'pharmacy' then 'pms_ref'
        when 'pharmacy_software' then 'pms_ref'
        else 'manufacturer_ref'
      end;
      if coalesce(btrim(v_row.supplier_ref), '') <> '' then
        insert into public.ff_catalog_identifiers (
          commercial_ref_id, scheme, value, issuer, source_id
        ) values (
          v_ref, v_scheme, btrim(v_row.supplier_ref), v_import.source_name, v_source
        );
      end if;
      insert into public.ff_catalog_source_facts (
        commercial_ref_id, source_id, field_name, value_json, payload_hash
      ) values (
        v_ref,
        v_source,
        'commercial_catalog_import',
        jsonb_build_object(
          'import_id', p_import_id,
          'provider_name', v_import.source_name,
          'provider_type', v_import.provider_type,
          'catalog_on', v_import.catalog_on,
          'origin', v_import.origin,
          'reuse_rights', v_import.reuse_rights,
          'restrictions', v_import.restrictions,
          'manufacturer', v_row.manufacturer,
          'source_family', v_row.family_label,
          'source_subfamily', v_row.subfamily_label,
          'description', v_row.description,
          'declared_class', v_row.declared_class,
          'stage', 'identified',
          'regulatory_class_assigned', 'UNKNOWN',
          'photo_stored', false,
          'price_and_stock_kept_out_of_master', true
        ),
        md5('new|' || p_import_id::text || '|' || v_row.row_index::text)
      );
      v_created := v_created + 1;
      continue;
    end if;

    v_conflicts := v_conflicts + 1;
  end loop;

  v_result := jsonb_build_object(
    'processed', v_processed,
    'created', v_created,
    'updated', v_updated,
    'linked', v_linked,
    'rejected', v_rejected,
    'errors', v_errors,
    'conflicts', v_conflicts,
    'held', v_held,
    'skipped', v_skipped,
    'import_id', p_import_id,
    'confirmed_at', now(),
    'actor_name', v_import.actor_name
  );
  update public.ff_catalog_universal_imports
  set status = 'confirmed',
      confirmed_at = now(),
      confirmed_by = coalesce(v_actor, created_by),
      result = v_result
  where id = p_import_id;
  return v_result;
end;
$$;

revoke all on function public.ff_catalog_cancel_universal_import(uuid) from public;
revoke all on function public.ff_catalog_confirm_universal_import(uuid, text[], integer[], integer[]) from public;
grant execute on function public.ff_catalog_cancel_universal_import(uuid) to authenticated;
grant execute on function public.ff_catalog_confirm_universal_import(uuid, text[], integer[], integer[]) to authenticated;
