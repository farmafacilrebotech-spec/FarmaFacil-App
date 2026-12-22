-- Preparada desde supabase/migrations/108_catalog_cima_import_v1.sql
-- La migración original no se modifica. Sigue siendo el registro aplicado en farmafacil_cima_a1.
-- Esta copia no entra en supabase/migrations. Su número definitivo se asigna al elegir la rama de integración.
-- Rechaza producción, STAGING y la base histórica. Exige la autorización de sesión «preparado».

-- =============================================================================
-- 108_catalog_cima_import_v1.sql
-- Importador CIMA/AEMPS sobre la identidad comercial de la migración 107.
-- No crea otro maestro, no publica medicamentos y no programa sincronizaciones.
--
-- Ejecutar solo contra farmafacil_cima_a1 en 127.0.0.1:54540.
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

alter table public.ff_catalog_medicines
  add column if not exists receta boolean;

alter table public.ff_catalog_medicines
  add column if not exists administration_routes text;

alter table public.ff_catalog_medicines
  add column if not exists has_safety_notes boolean;

alter table public.ff_catalog_commercial_refs
  add column if not exists authorization_status text not null default 'unknown';

alter table public.ff_catalog_commercial_refs
  add column if not exists supply_flag boolean;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'ff_catalog_ref_auth_status_chk'
  ) then
    alter table public.ff_catalog_commercial_refs
      add constraint ff_catalog_ref_auth_status_chk check (
        authorization_status = any (array[
          'unknown', 'authorized', 'suspended', 'revoked', 'not_authorized'
        ])
      );
  end if;
end $$;

create table if not exists public.ff_catalog_import_runs (
  id uuid primary key default gen_random_uuid(),
  source_code text not null default 'cima',
  status text not null default 'running',
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  checkpoint jsonb not null default '{}'::jsonb,
  stats jsonb not null default '{}'::jsonb,
  last_error text,
  constraint ff_catalog_import_runs_status_chk check (
    status = any (array['running', 'completed', 'failed', 'interrupted'])
  )
);

create index if not exists ff_catalog_import_runs_status_idx
  on public.ff_catalog_import_runs (status, started_at desc);

create table if not exists public.ff_catalog_import_errors (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.ff_catalog_import_runs (id) on delete cascade,
  external_key text,
  phase text,
  message text not null,
  detail jsonb,
  created_at timestamptz not null default now()
);

create index if not exists ff_catalog_import_errors_run_idx
  on public.ff_catalog_import_errors (run_id);

create table if not exists public.ff_catalog_source_payloads (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.ff_catalog_sources (id),
  entity_type text not null,
  entity_key text not null,
  payload jsonb not null,
  payload_hash text not null,
  fetched_at timestamptz not null default now(),
  constraint ff_catalog_source_payloads_hash_uidx unique (source_id, entity_type, entity_key, payload_hash)
);

create index if not exists ff_catalog_source_payloads_key_idx
  on public.ff_catalog_source_payloads (entity_type, entity_key);

create or replace function public.ff_catalog_cima_ts(p_value text)
returns timestamptz
language sql
immutable
set search_path = pg_catalog, public
as $$
  select case
    when p_value is null or btrim(p_value) = '' then null
    else p_value::timestamptz
  end
$$;

create or replace function public.ff_catalog_cima_date(p_value text)
returns date
language sql
immutable
set search_path = pg_catalog, public
as $$
  select case
    when p_value is null or btrim(p_value) = '' then null
    else p_value::date
  end
$$;

create or replace function public.ff_catalog_cima_apply(p_run uuid, p jsonb)
returns text
language plpgsql
set search_path = pg_catalog, public
as $fn$
declare
  v_kind text := p->>'kind';
  v_source uuid;
  v_key text;
  v_hash text := p->>'contentHash';
  v_cn text := nullif(btrim(coalesce(p->>'cn', '')), '');
  v_nreg text := nullif(btrim(coalesce(p->>'nregistro', '')), '');
  v_name text;
  v_class text := p->>'regulatoryClass';
  v_auth text := coalesce(nullif(p->>'authorizationStatus', ''), 'unknown');
  v_comerc text := coalesce(nullif(p->>'commercializationStatus', ''), 'unknown');
  v_receta boolean;
  v_notes boolean;
  v_supply_flag boolean;
  v_medicine uuid;
  v_ref uuid;
  v_old_receta boolean;
  v_old_auth text;
  v_old_comerc text;
  v_validation text;
  v_existing_name text;
  v_existing_class text;
  v_existing_medicine uuid;
  v_contradiction text := nullif(p->>'contradiction', '');
  v_conflict boolean := false;
  v_inserted boolean := false;
  v_medicine_missing boolean := false;
  v_action text;
  v_photo jsonb;
  v_photo_kind text;
  v_rows int := 0;
begin
  if p ? 'ean' or p ? 'gtin' then
    raise exception 'ean_forbidden';
  end if;
  if v_class = 'PARAPHARMACY' then
    raise exception 'parapharmacy_forbidden_from_cima';
  end if;
  if v_hash is null or length(v_hash) < 32 then
    raise exception 'content_hash_required';
  end if;
  if v_class is null or v_class not in ('OTC', 'PRESCRIPTION', 'UNKNOWN') then
    v_class := 'UNKNOWN';
  end if;

  v_receta := case
    when jsonb_typeof(p->'receta') = 'boolean' then (p->>'receta')::boolean
    else null
  end;
  v_notes := case
    when jsonb_typeof(p->'hasSafetyNotes') = 'boolean' then (p->>'hasSafetyNotes')::boolean
    else null
  end;
  v_supply_flag := case
    when jsonb_typeof(p->'supplyFlag') = 'boolean' then (p->>'supplyFlag')::boolean
    else null
  end;

  select id into v_source from public.ff_catalog_sources where code = 'cima';
  if v_source is null then
    raise exception 'cima_source_missing';
  end if;

  if v_kind = 'presentation' or v_kind = 'supply' then
    if v_cn is null or v_cn !~ '^[0-9]{6,7}$' then
      raise exception 'cn_invalid';
    end if;
    if v_nreg is not null and v_cn = v_nreg then
      raise exception 'cn_equals_nregistro';
    end if;
  end if;

  if v_kind = 'presentation' then
    v_key := 'cn:' || v_cn;
  elsif v_kind = 'supply' then
    v_key := 'supply:' || v_cn;
  elsif v_kind = 'note' then
    if v_nreg is null then
      raise exception 'nregistro_required';
    end if;
    v_key := 'note:' || v_nreg || ':' || v_hash;
  elsif v_kind = 'medicine' then
    if v_nreg is null then
      raise exception 'nregistro_required';
    end if;
    v_key := 'nreg:' || v_nreg;
  else
    raise exception 'unknown_kind';
  end if;

  if exists (
    select 1
    from public.ff_catalog_source_payloads
    where source_id = v_source
      and entity_type = v_kind
      and entity_key = v_key
      and payload_hash = v_hash
  ) then
    return case v_kind
      when 'presentation' then 'ref_unchanged'
      when 'medicine' then 'medicine_unchanged'
      when 'supply' then 'supply_unchanged'
      else 'note_unchanged'
    end;
  end if;

  insert into public.ff_catalog_source_payloads (source_id, entity_type, entity_key, payload, payload_hash)
  values (v_source, v_kind, v_key, coalesce(p->'raw', '{}'::jsonb), v_hash);

  if v_kind = 'note' then
    select id into v_medicine from public.ff_catalog_medicines where nregistro = v_nreg;
    if v_medicine is null then
      raise exception 'note_without_medicine';
    end if;
    if exists (
      select 1
      from public.ff_catalog_alerts
      where medicine_id = v_medicine
        and alert_type = coalesce(nullif(p->>'alertType', ''), 'note')
        and summary = p->>'alertSummary'
    ) then
      return 'note_unchanged';
    end if;
    insert into public.ff_catalog_alerts (medicine_id, source_id, alert_type, summary, remote_url, observed_at)
    values (
      v_medicine,
      v_source,
      coalesce(nullif(p->>'alertType', ''), 'note'),
      p->>'alertSummary',
      nullif(p->>'alertUrl', ''),
      coalesce(public.ff_catalog_cima_ts(p->>'alertObservedAt'), now())
    );
    return 'note_inserted';
  end if;

  if v_kind = 'supply' then
    select commercial_ref_id into v_ref
    from public.ff_catalog_identifiers
    where scheme = 'cn' and value = v_cn;
    if v_ref is null then
      raise exception 'supply_without_presentation';
    end if;
    insert into public.ff_catalog_supply_issues (
      commercial_ref_id, source_id, active, note, started_on, expected_end_on
    ) values (
      v_ref,
      v_source,
      coalesce((p->>'supplyActive')::boolean, false),
      nullif(p->>'supplyNote', ''),
      public.ff_catalog_cima_date(p->>'supplyStartedOn'),
      public.ff_catalog_cima_date(p->>'supplyExpectedEndOn')
    );
    update public.ff_catalog_commercial_refs
    set supply_flag = true, updated_at = now()
    where id = v_ref;
    return 'supply_inserted';
  end if;

  if v_kind = 'medicine' or (v_kind = 'presentation' and v_nreg is not null) then
    select id, receta, authorization_status, commercialization_status
    into v_medicine, v_old_receta, v_old_auth, v_old_comerc
    from public.ff_catalog_medicines
    where nregistro = v_nreg;

    if v_medicine is null then
      v_medicine_missing := true;
      insert into public.ff_catalog_medicines (
        nregistro, active_ingredients, dose, pharmaceutical_form, atc_code, atc_name,
        prescription_conditions, authorization_status, authorization_at, suspension_at, revocation_at,
        commercialization_status, leaflet_url, leaflet_updated_at, technical_sheet_url, technical_sheet_updated_at,
        receta, administration_routes, has_safety_notes
      ) values (
        v_nreg,
        nullif(p->>'activeIngredients', ''),
        nullif(p->>'dose', ''),
        nullif(p->>'pharmaceuticalForm', ''),
        nullif(p->>'atcCode', ''),
        nullif(p->>'atcName', ''),
        nullif(p->>'prescriptionText', ''),
        v_auth,
        public.ff_catalog_cima_ts(p->>'authorizationAt'),
        public.ff_catalog_cima_ts(p->>'suspensionAt'),
        public.ff_catalog_cima_ts(p->>'revocationAt'),
        v_comerc,
        nullif(p->>'leafletUrl', ''),
        public.ff_catalog_cima_ts(p->>'leafletUpdatedAt'),
        nullif(p->>'technicalSheetUrl', ''),
        public.ff_catalog_cima_ts(p->>'technicalSheetUpdatedAt'),
        v_receta,
        nullif(p->>'routes', ''),
        v_notes
      )
      returning id into v_medicine;
    elsif v_kind = 'medicine' then
      update public.ff_catalog_medicines
      set
        active_ingredients = coalesce(nullif(p->>'activeIngredients', ''), active_ingredients),
        dose = coalesce(nullif(p->>'dose', ''), dose),
        pharmaceutical_form = coalesce(nullif(p->>'pharmaceuticalForm', ''), pharmaceutical_form),
        atc_code = coalesce(nullif(p->>'atcCode', ''), atc_code),
        atc_name = coalesce(nullif(p->>'atcName', ''), atc_name),
        prescription_conditions = coalesce(nullif(p->>'prescriptionText', ''), prescription_conditions),
        authorization_status = case
          when v_auth = 'unknown' then authorization_status
          else v_auth
        end,
        authorization_at = coalesce(public.ff_catalog_cima_ts(p->>'authorizationAt'), authorization_at),
        suspension_at = coalesce(public.ff_catalog_cima_ts(p->>'suspensionAt'), suspension_at),
        revocation_at = coalesce(public.ff_catalog_cima_ts(p->>'revocationAt'), revocation_at),
        commercialization_status = case
          when v_comerc = 'unknown' then commercialization_status
          else v_comerc
        end,
        leaflet_url = coalesce(nullif(p->>'leafletUrl', ''), leaflet_url),
        leaflet_updated_at = coalesce(public.ff_catalog_cima_ts(p->>'leafletUpdatedAt'), leaflet_updated_at),
        technical_sheet_url = coalesce(nullif(p->>'technicalSheetUrl', ''), technical_sheet_url),
        technical_sheet_updated_at = coalesce(public.ff_catalog_cima_ts(p->>'technicalSheetUpdatedAt'), technical_sheet_updated_at),
        receta = coalesce(v_receta, receta),
        administration_routes = coalesce(nullif(p->>'routes', ''), administration_routes),
        has_safety_notes = coalesce(v_notes, has_safety_notes),
        updated_at = now()
      where id = v_medicine;

      if v_old_receta is not null and v_receta is not null and v_old_receta is distinct from v_receta then
        update public.ff_catalog_commercial_refs
        set regulatory_class = 'UNKNOWN',
            validation_status = case
              when validation_status = 'confirmed' then validation_status
              else 'conflict'
            end,
            updated_at = now()
        where medicine_id = v_medicine
          and validation_status is distinct from 'confirmed';
        insert into public.ff_catalog_conflicts (commercial_ref_id, field_name, candidates)
        select r.id, 'receta', jsonb_build_object('previous', v_old_receta, 'medicine', v_receta)
        from public.ff_catalog_commercial_refs r
        where r.medicine_id = v_medicine
          and not exists (
            select 1 from public.ff_catalog_conflicts c
            where c.commercial_ref_id = r.id and c.field_name = 'receta' and c.status = 'open'
          );
        get diagnostics v_rows = row_count;
        if v_rows > 0 then
          v_conflict := true;
        end if;
      end if;
    else
      if v_receta is not null and v_old_receta is not null and v_old_receta is distinct from v_receta then
        v_class := 'UNKNOWN';
        v_contradiction := 'receta';
      end if;
      update public.ff_catalog_medicines
      set
        active_ingredients = coalesce(nullif(p->>'activeIngredients', ''), active_ingredients),
        dose = coalesce(nullif(p->>'dose', ''), dose),
        pharmaceutical_form = coalesce(nullif(p->>'pharmaceuticalForm', ''), pharmaceutical_form),
        atc_code = coalesce(nullif(p->>'atcCode', ''), atc_code),
        atc_name = coalesce(nullif(p->>'atcName', ''), atc_name),
        prescription_conditions = coalesce(nullif(p->>'prescriptionText', ''), prescription_conditions),
        leaflet_url = coalesce(nullif(p->>'leafletUrl', ''), leaflet_url),
        leaflet_updated_at = coalesce(public.ff_catalog_cima_ts(p->>'leafletUpdatedAt'), leaflet_updated_at),
        technical_sheet_url = coalesce(nullif(p->>'technicalSheetUrl', ''), technical_sheet_url),
        technical_sheet_updated_at = coalesce(public.ff_catalog_cima_ts(p->>'technicalSheetUpdatedAt'), technical_sheet_updated_at),
        administration_routes = coalesce(nullif(p->>'routes', ''), administration_routes),
        has_safety_notes = coalesce(v_notes, has_safety_notes),
        updated_at = now()
      where id = v_medicine;
    end if;

    if not exists (
      select 1 from public.ff_catalog_identifiers
      where scheme = 'aemps_nregistro' and value = v_nreg
    ) then
      insert into public.ff_catalog_identifiers (medicine_id, scheme, value, source_id)
      values (v_medicine, 'aemps_nregistro', v_nreg, v_source);
    elsif exists (
      select 1 from public.ff_catalog_identifiers
      where scheme = 'aemps_nregistro'
        and value = v_nreg
        and medicine_id is distinct from v_medicine
    ) then
      raise exception 'nregistro_identity_conflict';
    end if;
  end if;

  if v_kind = 'medicine' then
    for v_photo in
      select value from jsonb_array_elements(coalesce(p->'photos', '[]'::jsonb))
    loop
      v_photo_kind := case
        when v_photo->>'kind' in ('materialas', 'formafarmac') then v_photo->>'kind'
        else 'other'
      end;
      if nullif(v_photo->>'url', '') is not null and not exists (
        select 1 from public.ff_catalog_media
        where remote_url = v_photo->>'url'
          and kind = v_photo_kind
          and medicine_id is not distinct from v_medicine
          and commercial_ref_id is null
      ) then
        insert into public.ff_catalog_media (medicine_id, kind, remote_url, source_updated_at, license_status)
        values (
          v_medicine,
          v_photo_kind,
          v_photo->>'url',
          public.ff_catalog_cima_ts(v_photo->>'updatedAt'),
          'not_commercially_cleared'
        );
      end if;
    end loop;

    insert into public.ff_catalog_source_facts (
      medicine_id, source_id, field_name, value_json, payload_hash
    ) values (
      v_medicine, v_source, 'cima_medicine', p - 'raw', v_hash
    );

    if v_medicine_missing and v_conflict then
      return 'medicine_inserted_conflict';
    end if;
    if v_medicine_missing then
      return 'medicine_inserted';
    end if;
    if v_conflict then
      return 'medicine_updated_conflict';
    end if;
    return 'medicine_updated';
  end if;

  v_name := coalesce(
    nullif(btrim(coalesce(p->>'presentationName', '')), ''),
    nullif(btrim(coalesce(p->>'medicineName', '')), '')
  );
  if v_name is null then
    raise exception 'name_required';
  end if;

  select r.id, r.validation_status, r.display_name, r.regulatory_class, r.medicine_id
  into v_ref, v_validation, v_existing_name, v_existing_class, v_existing_medicine
  from public.ff_catalog_identifiers i
  join public.ff_catalog_commercial_refs r on r.id = i.commercial_ref_id
  where i.scheme = 'cn' and i.value = v_cn;

  if v_existing_medicine is not null and v_medicine is not null and v_existing_medicine is distinct from v_medicine then
    raise exception 'cn_medicine_conflict';
  end if;

  if v_ref is null then
    insert into public.ff_catalog_commercial_refs (
      medicine_id, display_name, laboratory_name, regulatory_class, validation_status,
      publication_status, commercialization_status, authorization_status,
      legal_publication_grant, supply_flag
    ) values (
      v_medicine,
      v_name,
      nullif(p->>'laboratory', ''),
      v_class,
      case when v_contradiction is not null then 'conflict' else 'pending' end,
      'internal',
      v_comerc,
      v_auth,
      false,
      v_supply_flag
    )
    returning id into v_ref;
    insert into public.ff_catalog_identifiers (commercial_ref_id, scheme, value, source_id)
    values (v_ref, 'cn', v_cn, v_source);
    v_inserted := true;
  elsif v_validation = 'confirmed' then
    if v_existing_class is distinct from v_class or v_existing_name is distinct from v_name then
      v_contradiction := coalesce(v_contradiction, 'validated_field');
      v_conflict := true;
    end if;
    update public.ff_catalog_commercial_refs
    set laboratory_name = coalesce(nullif(p->>'laboratory', ''), laboratory_name),
        commercialization_status = case when v_comerc = 'unknown' then commercialization_status else v_comerc end,
        authorization_status = case when v_auth = 'unknown' then authorization_status else v_auth end,
        supply_flag = coalesce(v_supply_flag, supply_flag),
        updated_at = now()
    where id = v_ref;
  else
    update public.ff_catalog_commercial_refs
    set medicine_id = coalesce(v_medicine, medicine_id),
        display_name = v_name,
        laboratory_name = coalesce(nullif(p->>'laboratory', ''), laboratory_name),
        regulatory_class = v_class,
        validation_status = case
          when v_contradiction is not null then 'conflict'
          else validation_status
        end,
        commercialization_status = case when v_comerc = 'unknown' then commercialization_status else v_comerc end,
        authorization_status = case when v_auth = 'unknown' then authorization_status else v_auth end,
        supply_flag = coalesce(v_supply_flag, supply_flag),
        updated_at = now()
    where id = v_ref;
  end if;

  if v_contradiction is not null and not exists (
    select 1 from public.ff_catalog_conflicts
    where commercial_ref_id = v_ref and field_name = v_contradiction and status = 'open'
  ) then
    insert into public.ff_catalog_conflicts (commercial_ref_id, field_name, candidates)
    values (
      v_ref,
      v_contradiction,
      jsonb_build_object('cn', v_cn, 'nregistro', v_nreg, 'detail', p->>'contradiction')
    );
    v_conflict := true;
  end if;

  if v_medicine is not null and v_old_auth is not null and v_old_auth <> 'unknown' and v_auth <> 'unknown' and v_old_auth is distinct from v_auth then
    if not exists (
      select 1 from public.ff_catalog_conflicts
      where commercial_ref_id = v_ref and field_name = 'authorization_status' and status = 'open'
    ) then
      insert into public.ff_catalog_conflicts (commercial_ref_id, field_name, candidates)
      values (v_ref, 'authorization_status', jsonb_build_object('medicine', v_old_auth, 'presentation', v_auth));
    end if;
    v_conflict := true;
  end if;

  if v_medicine is not null and v_old_comerc is not null and v_old_comerc <> 'unknown' and v_comerc <> 'unknown' and v_old_comerc is distinct from v_comerc then
    if not exists (
      select 1 from public.ff_catalog_conflicts
      where commercial_ref_id = v_ref and field_name = 'commercialization_status' and status = 'open'
    ) then
      insert into public.ff_catalog_conflicts (commercial_ref_id, field_name, candidates)
      values (v_ref, 'commercialization_status', jsonb_build_object('medicine', v_old_comerc, 'presentation', v_comerc));
    end if;
    v_conflict := true;
  end if;

  for v_photo in
    select value from jsonb_array_elements(coalesce(p->'photos', '[]'::jsonb))
  loop
    v_photo_kind := case
      when v_photo->>'kind' in ('materialas', 'formafarmac') then v_photo->>'kind'
      else 'other'
    end;
    if nullif(v_photo->>'url', '') is not null and not exists (
      select 1 from public.ff_catalog_media
      where remote_url = v_photo->>'url'
        and kind = v_photo_kind
        and commercial_ref_id is not distinct from v_ref
    ) then
      insert into public.ff_catalog_media (
        medicine_id, commercial_ref_id, kind, remote_url, source_updated_at, license_status
      ) values (
        v_medicine,
        v_ref,
        v_photo_kind,
        v_photo->>'url',
        public.ff_catalog_cima_ts(v_photo->>'updatedAt'),
        'not_commercially_cleared'
      );
    end if;
  end loop;

  insert into public.ff_catalog_import_errors (run_id, external_key, phase, message, detail)
  select p_run, v_cn, 'photo', value->>'reason', value
  from jsonb_array_elements(coalesce(p->'rejectedPhotos', '[]'::jsonb))
  where coalesce(value->>'reason', '') <> '';

  insert into public.ff_catalog_source_facts (
    commercial_ref_id, medicine_id, source_id, field_name, value_json, payload_hash
  ) values (
    v_ref, v_medicine, v_source, 'cima_presentation', p - 'raw', v_hash
  );

  v_action := case when v_inserted then 'ref_inserted' else 'ref_updated' end;
  if v_conflict or v_contradiction is not null then
    v_action := v_action || '_conflict';
  end if;
  return v_action;
end;
$fn$;

create or replace function public.ff_catalog_cima_finish_page(
  p_run uuid,
  p_items jsonb,
  p_errors jsonb,
  p_checkpoint jsonb,
  p_phase text
) returns jsonb
language plpgsql
set search_path = pg_catalog, public
as $fn$
declare
  v_prev jsonb;
  v_item jsonb;
  v_error jsonb;
  v_action text;
  v_ref_ins int := 0;
  v_ref_upd int := 0;
  v_ref_same int := 0;
  v_med_ins int := 0;
  v_med_upd int := 0;
  v_med_same int := 0;
  v_supply_ins int := 0;
  v_supply_same int := 0;
  v_note_ins int := 0;
  v_note_same int := 0;
  v_rejected int := 0;
  v_conflicts int := 0;
  v_stats jsonb;
begin
  select stats into v_prev
  from public.ff_catalog_import_runs
  where id = p_run and status = 'running'
  for update;
  if not found then
    raise exception 'import_run_not_running';
  end if;

  for v_error in
    select value from jsonb_array_elements(coalesce(p_errors, '[]'::jsonb))
  loop
    insert into public.ff_catalog_import_errors (run_id, external_key, phase, message, detail)
    values (
      p_run,
      v_error->>'key',
      coalesce(p_phase, 'import'),
      coalesce(v_error->>'message', 'rejected'),
      coalesce(v_error->'detail', '{}'::jsonb)
    );
    v_rejected := v_rejected + 1;
  end loop;

  for v_item in
    select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb))
  loop
    begin
      v_action := public.ff_catalog_cima_apply(p_run, v_item);
      if v_action like '%conflict' then
        v_conflicts := v_conflicts + 1;
      end if;
      if v_action in ('ref_inserted', 'ref_inserted_conflict') then
        v_ref_ins := v_ref_ins + 1;
      elsif v_action in ('ref_updated', 'ref_updated_conflict') then
        v_ref_upd := v_ref_upd + 1;
      elsif v_action = 'ref_unchanged' then
        v_ref_same := v_ref_same + 1;
      elsif v_action in ('medicine_inserted', 'medicine_inserted_conflict') then
        v_med_ins := v_med_ins + 1;
      elsif v_action in ('medicine_updated', 'medicine_updated_conflict') then
        v_med_upd := v_med_upd + 1;
      elsif v_action = 'medicine_unchanged' then
        v_med_same := v_med_same + 1;
      elsif v_action = 'supply_inserted' then
        v_supply_ins := v_supply_ins + 1;
      elsif v_action = 'supply_unchanged' then
        v_supply_same := v_supply_same + 1;
      elsif v_action = 'note_inserted' then
        v_note_ins := v_note_ins + 1;
      elsif v_action = 'note_unchanged' then
        v_note_same := v_note_same + 1;
      else
        raise exception 'unknown_action:%', v_action;
      end if;
    exception
      when others then
        if sqlerrm like 'unknown_action%' then
          raise;
        end if;
        insert into public.ff_catalog_import_errors (run_id, external_key, phase, message, detail)
        values (
          p_run,
          coalesce(v_item->>'cn', v_item->>'nregistro'),
          coalesce(p_phase, v_item->>'kind'),
          sqlerrm,
          jsonb_build_object('kind', v_item->>'kind')
        );
        v_rejected := v_rejected + 1;
    end;
  end loop;

  v_stats := coalesce(v_prev, '{}'::jsonb) || jsonb_build_object(
    'refInserted', coalesce((v_prev->>'refInserted')::int, 0) + v_ref_ins,
    'refUpdated', coalesce((v_prev->>'refUpdated')::int, 0) + v_ref_upd,
    'refUnchanged', coalesce((v_prev->>'refUnchanged')::int, 0) + v_ref_same,
    'medicineInserted', coalesce((v_prev->>'medicineInserted')::int, 0) + v_med_ins,
    'medicineUpdated', coalesce((v_prev->>'medicineUpdated')::int, 0) + v_med_upd,
    'medicineUnchanged', coalesce((v_prev->>'medicineUnchanged')::int, 0) + v_med_same,
    'supplyInserted', coalesce((v_prev->>'supplyInserted')::int, 0) + v_supply_ins,
    'supplyUnchanged', coalesce((v_prev->>'supplyUnchanged')::int, 0) + v_supply_same,
    'noteInserted', coalesce((v_prev->>'noteInserted')::int, 0) + v_note_ins,
    'noteUnchanged', coalesce((v_prev->>'noteUnchanged')::int, 0) + v_note_same,
    'rejected', coalesce((v_prev->>'rejected')::int, 0) + v_rejected,
    'conflicts', coalesce((v_prev->>'conflicts')::int, 0) + v_conflicts,
    'fetched', coalesce((v_prev->>'fetched')::int, 0) + coalesce(jsonb_array_length(p_items), 0) + coalesce(jsonb_array_length(p_errors), 0)
  );

  update public.ff_catalog_import_runs
  set checkpoint = p_checkpoint,
      stats = v_stats
  where id = p_run;

  return v_stats;
end;
$fn$;

revoke all on function public.ff_catalog_cima_ts(text) from public;
revoke all on function public.ff_catalog_cima_date(text) from public;
revoke all on function public.ff_catalog_cima_apply(uuid, jsonb) from public;
revoke all on function public.ff_catalog_cima_finish_page(uuid, jsonb, jsonb, jsonb, text) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function public.ff_catalog_cima_apply(uuid, jsonb) from authenticated';
    execute 'revoke all on function public.ff_catalog_cima_finish_page(uuid, jsonb, jsonb, jsonb, text) from authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.ff_catalog_cima_apply(uuid, jsonb) from anon';
    execute 'revoke all on function public.ff_catalog_cima_finish_page(uuid, jsonb, jsonb, jsonb, text) from anon';
  end if;
end $$;

alter table public.ff_catalog_import_runs enable row level security;
alter table public.ff_catalog_import_errors enable row level security;
alter table public.ff_catalog_source_payloads enable row level security;

drop policy if exists ff_catalog_import_runs_select on public.ff_catalog_import_runs;
create policy ff_catalog_import_runs_select on public.ff_catalog_import_runs
  for select to authenticated
  using (public.ff_catalog_platform_read());

drop policy if exists ff_catalog_import_errors_select on public.ff_catalog_import_errors;
create policy ff_catalog_import_errors_select on public.ff_catalog_import_errors
  for select to authenticated
  using (public.ff_catalog_platform_read());

drop policy if exists ff_catalog_source_payloads_select on public.ff_catalog_source_payloads;
create policy ff_catalog_source_payloads_select on public.ff_catalog_source_payloads
  for select to authenticated
  using (public.ff_catalog_platform_read());

grant select on table
  public.ff_catalog_import_runs,
  public.ff_catalog_import_errors,
  public.ff_catalog_source_payloads
to authenticated;
