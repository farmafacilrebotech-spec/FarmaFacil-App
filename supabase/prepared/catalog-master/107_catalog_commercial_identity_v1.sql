-- Preparada desde supabase/migrations/107_catalog_commercial_identity_v1.sql
-- La migración original no se modifica. Sigue siendo el registro aplicado en farmafacil_cima_a1.
-- Esta copia no entra en supabase/migrations. Su número definitivo se asigna al elegir la rama de integración.
-- Rechaza producción, STAGING y la base histórica. Exige la autorización de sesión «preparado».

-- =============================================================================
-- 107_catalog_commercial_identity_v1.sql
-- Capa de identidad comercial del catálogo. No sustituye FF-GEN ni
-- pharmacy_products. No publica medicamentos. No toca permisos de rol.
--
-- Aplicar solo en una base aislada hasta autorización expresa.
-- No altera ff_master_catalog_products ni pharmacy_products.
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

-- -----------------------------------------------------------------------------
-- Fuentes
-- -----------------------------------------------------------------------------

create table if not exists public.ff_catalog_sources (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  -- Número menor = más prioridad cuando el campo es regulatorio.
  priority integer not null,
  reuse_rights text not null,
  created_at timestamptz not null default now(),
  constraint ff_catalog_sources_code_chk check (
    code = any (array[
      'cima', 'excel', 'pharmacy', 'laboratory', 'distributor',
      'medipim', 'pharmadb', 'bot_plus', 'aecoc', 'other'
    ])
  ),
  constraint ff_catalog_sources_reuse_chk check (
    reuse_rights = any (array[
      'internal_only_attribution_required',
      'tenant_owned',
      'tenant_supplied',
      'unreviewed',
      'commercial_cleared'
    ])
  )
);

insert into public.ff_catalog_sources (code, name, priority, reuse_rights)
values
  ('cima', 'CIMA/AEMPS', 10, 'internal_only_attribution_required'),
  ('pharmacy', 'Farmacia', 20, 'tenant_owned'),
  ('laboratory', 'Laboratorio o fabricante', 30, 'unreviewed'),
  ('distributor', 'Distribuidor', 40, 'unreviewed'),
  ('excel', 'Importación Excel', 50, 'tenant_supplied'),
  ('medipim', 'Medipim', 60, 'unreviewed'),
  ('pharmadb', 'PharmaDB', 60, 'unreviewed'),
  ('bot_plus', 'BOT PLUS', 60, 'unreviewed'),
  ('aecoc', 'AECOC', 60, 'unreviewed'),
  ('other', 'Otro proveedor', 100, 'unreviewed')
on conflict (code) do nothing;

-- CIMA no queda marcada como licencia comercial.
update public.ff_catalog_sources
set reuse_rights = 'internal_only_attribution_required'
where code = 'cima'
  and reuse_rights = 'commercial_cleared';

-- -----------------------------------------------------------------------------
-- Medicamento AEMPS (padre). El nregistro no es el Código Nacional.
-- -----------------------------------------------------------------------------

create table if not exists public.ff_catalog_medicines (
  id uuid primary key default gen_random_uuid(),
  nregistro text not null,
  active_ingredients text,
  dose text,
  pharmaceutical_form text,
  atc_code text,
  atc_name text,
  prescription_conditions text,
  authorization_status text not null default 'unknown',
  authorization_at timestamptz,
  suspension_at timestamptz,
  revocation_at timestamptz,
  commercialization_status text not null default 'unknown',
  leaflet_url text,
  leaflet_updated_at timestamptz,
  technical_sheet_url text,
  technical_sheet_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ff_catalog_medicines_nregistro_chk check (length(btrim(nregistro)) > 0),
  constraint ff_catalog_medicines_auth_chk check (
    authorization_status = any (array[
      'unknown', 'authorized', 'suspended', 'revoked', 'not_authorized'
    ])
  ),
  constraint ff_catalog_medicines_comerc_chk check (
    commercialization_status = any (array[
      'unknown', 'commercialized', 'not_commercialized', 'suspended', 'revoked'
    ])
  )
);

create unique index if not exists ff_catalog_medicines_nregistro_uidx
  on public.ff_catalog_medicines (nregistro);

-- -----------------------------------------------------------------------------
-- Referencia comercial (presentación / unidad vendible)
-- -----------------------------------------------------------------------------

create table if not exists public.ff_catalog_commercial_refs (
  id uuid primary key default gen_random_uuid(),
  medicine_id uuid references public.ff_catalog_medicines (id) on delete restrict,
  generic_type_id text references public.ff_master_catalog_products (id) on delete restrict,
  display_name text not null,
  brand text,
  laboratory_name text,
  format_label text,
  family_label text,
  subfamily_label text,
  regulatory_class text not null default 'UNKNOWN',
  validation_status text not null default 'pending',
  publication_status text not null default 'internal',
  commercialization_status text not null default 'unknown',
  -- Reservado para un dictamen jurídico posterior. Esta migración lo deja en false.
  legal_publication_grant boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ff_catalog_ref_name_chk check (length(btrim(display_name)) > 0),
  constraint ff_catalog_ref_class_chk check (
    regulatory_class = any (array['PARAPHARMACY', 'OTC', 'PRESCRIPTION', 'UNKNOWN'])
  ),
  constraint ff_catalog_ref_validation_chk check (
    validation_status = any (array['pending', 'confirmed', 'conflict', 'rejected'])
  ),
  constraint ff_catalog_ref_publication_chk check (
    publication_status = any (array[
      'internal', 'blocked', 'pending_legal_review', 'published'
    ])
  ),
  constraint ff_catalog_ref_comerc_chk check (
    commercialization_status = any (array[
      'unknown', 'commercialized', 'not_commercialized', 'suspended', 'revoked'
    ])
  ),
  -- Un medicamento AEMPS no se reclasifica como parafarmacia.
  constraint ff_catalog_ref_medicine_not_parapharmacy_chk check (
    medicine_id is null
    or regulatory_class = any (array['OTC', 'PRESCRIPTION', 'UNKNOWN'])
  ),
  -- Aunque en el futuro se retire el candado, OTC, prescripción y desconocido
  -- siguen sin poder publicarse solo con esta regla.
  constraint ff_catalog_ref_publish_requires_grant_chk check (
    publication_status <> 'published'
    or (
      regulatory_class = 'PARAPHARMACY'
      and legal_publication_grant is true
    )
  ),
  constraint ff_catalog_ref_no_grant_for_medicine_or_unknown_chk check (
    regulatory_class = 'PARAPHARMACY'
    or legal_publication_grant is false
  ),
  -- Candado de la fase A.1: ninguna excepción de publicación queda habilitada.
  constraint ff_catalog_ref_publication_locked_chk check (
    publication_status <> 'published'
    and legal_publication_grant is false
  )
);

create index if not exists ff_catalog_ref_medicine_idx
  on public.ff_catalog_commercial_refs (medicine_id)
  where medicine_id is not null;

create index if not exists ff_catalog_ref_class_idx
  on public.ff_catalog_commercial_refs (regulatory_class);

-- -----------------------------------------------------------------------------
-- Identificadores externos. CN, EAN y nregistro no se sustituyen entre sí.
-- -----------------------------------------------------------------------------

create table if not exists public.ff_catalog_identifiers (
  id uuid primary key default gen_random_uuid(),
  commercial_ref_id uuid references public.ff_catalog_commercial_refs (id) on delete cascade,
  medicine_id uuid references public.ff_catalog_medicines (id) on delete cascade,
  scheme text not null,
  value text not null,
  issuer text,
  source_id uuid not null references public.ff_catalog_sources (id),
  created_at timestamptz not null default now(),
  constraint ff_catalog_identifier_scheme_chk check (
    scheme = any (array[
      'cn', 'ean', 'gtin', 'aemps_nregistro',
      'manufacturer_ref', 'distributor_ref', 'pms_ref'
    ])
  ),
  constraint ff_catalog_identifier_value_chk check (length(btrim(value)) > 0),
  constraint ff_catalog_identifier_owner_chk check (
    (scheme = 'aemps_nregistro' and medicine_id is not null)
    or (scheme <> 'aemps_nregistro' and commercial_ref_id is not null)
  )
);

-- Un CN pertenece a una sola referencia comercial.
create unique index if not exists ff_catalog_identifiers_cn_uidx
  on public.ff_catalog_identifiers (value)
  where scheme = 'cn';

-- El mismo código de barras no se repite como EAN y como GTIN.
create unique index if not exists ff_catalog_identifiers_barcode_uidx
  on public.ff_catalog_identifiers (value)
  where scheme = any (array['ean', 'gtin']);

create unique index if not exists ff_catalog_identifiers_nregistro_uidx
  on public.ff_catalog_identifiers (value)
  where scheme = 'aemps_nregistro';

create unique index if not exists ff_catalog_identifiers_party_ref_uidx
  on public.ff_catalog_identifiers (scheme, coalesce(issuer, ''), value)
  where scheme = any (array['manufacturer_ref', 'distributor_ref', 'pms_ref']);

create index if not exists ff_catalog_identifiers_ref_idx
  on public.ff_catalog_identifiers (commercial_ref_id);

-- -----------------------------------------------------------------------------
-- Hechos, conflictos, medios, alertas y suministro
-- -----------------------------------------------------------------------------

create table if not exists public.ff_catalog_source_facts (
  id uuid primary key default gen_random_uuid(),
  commercial_ref_id uuid references public.ff_catalog_commercial_refs (id) on delete cascade,
  medicine_id uuid references public.ff_catalog_medicines (id) on delete cascade,
  source_id uuid not null references public.ff_catalog_sources (id),
  field_name text not null,
  value_json jsonb not null,
  observed_at timestamptz not null default now(),
  payload_hash text,
  constraint ff_catalog_fact_target_chk check (
    commercial_ref_id is not null or medicine_id is not null
  )
);

create unique index if not exists ff_catalog_source_facts_hash_uidx
  on public.ff_catalog_source_facts (
    source_id,
    field_name,
    coalesce(commercial_ref_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(medicine_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(payload_hash, '')
  );

create table if not exists public.ff_catalog_conflicts (
  id uuid primary key default gen_random_uuid(),
  commercial_ref_id uuid not null references public.ff_catalog_commercial_refs (id) on delete cascade,
  field_name text not null,
  status text not null default 'open',
  candidates jsonb not null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  constraint ff_catalog_conflict_status_chk check (
    status = any (array['open', 'resolved', 'dismissed'])
  )
);

create table if not exists public.ff_catalog_media (
  id uuid primary key default gen_random_uuid(),
  medicine_id uuid references public.ff_catalog_medicines (id) on delete cascade,
  commercial_ref_id uuid references public.ff_catalog_commercial_refs (id) on delete cascade,
  kind text not null,
  remote_url text not null,
  source_updated_at timestamptz,
  license_status text not null default 'not_commercially_cleared',
  created_at timestamptz not null default now(),
  constraint ff_catalog_media_kind_chk check (
    kind = any (array['materialas', 'formafarmac', 'other'])
  ),
  constraint ff_catalog_media_license_chk check (
    license_status = any (array[
      'not_commercially_cleared', 'attribution_only', 'commercial_cleared'
    ])
  ),
  -- Esta fase no da por licenciada ninguna imagen.
  constraint ff_catalog_media_license_locked_chk check (
    license_status <> 'commercial_cleared'
  )
);

create table if not exists public.ff_catalog_alerts (
  id uuid primary key default gen_random_uuid(),
  medicine_id uuid not null references public.ff_catalog_medicines (id) on delete cascade,
  source_id uuid not null references public.ff_catalog_sources (id),
  alert_type text not null,
  summary text not null,
  remote_url text,
  observed_at timestamptz not null default now()
);

create table if not exists public.ff_catalog_supply_issues (
  id uuid primary key default gen_random_uuid(),
  commercial_ref_id uuid not null references public.ff_catalog_commercial_refs (id) on delete cascade,
  source_id uuid not null references public.ff_catalog_sources (id),
  active boolean not null,
  note text,
  started_on date,
  expected_end_on date,
  observed_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Vínculo con la farmacia. Precio y stock siguen en pharmacy_products.
-- -----------------------------------------------------------------------------

create table if not exists public.ff_pharmacy_catalog_bindings (
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  commercial_ref_id uuid not null references public.ff_catalog_commercial_refs (id) on delete restrict,
  pharmacy_product_id uuid references public.pharmacy_products (id) on delete set null,
  internal_ref text,
  customer_visible boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (pharmacy_id, commercial_ref_id)
);

create index if not exists ff_pharmacy_catalog_bindings_product_idx
  on public.ff_pharmacy_catalog_bindings (pharmacy_product_id)
  where pharmacy_product_id is not null;

-- -----------------------------------------------------------------------------
-- Reglas de flujo comercial (carrito, pago, promoción, reserva)
-- -----------------------------------------------------------------------------

create or replace function public.ff_catalog_class_from_receta(p_receta boolean)
returns text
language sql
immutable
as $$
  select case
    when p_receta is true then 'PRESCRIPTION'
    when p_receta is false then 'OTC'
    else 'UNKNOWN'
  end;
$$;

comment on function public.ff_catalog_class_from_receta(boolean) is
  'OTC o PRESCRIPTION solo si CIMA informó receta. Null no es parafarmacia.';

create or replace function public.ff_catalog_commercial_flow_allowed(p_ref_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.ff_catalog_commercial_refs r
    where r.id = p_ref_id
      and r.regulatory_class = 'PARAPHARMACY'
      and r.publication_status = 'published'
      and r.legal_publication_grant is true
  );
$$;

comment on function public.ff_catalog_commercial_flow_allowed(uuid) is
  'True solo para parafarmacia publicada con concesión jurídica. En A.1 el candado deja esto en false.';

revoke all on function public.ff_catalog_commercial_flow_allowed(uuid) from public;
grant execute on function public.ff_catalog_commercial_flow_allowed(uuid)
  to authenticated, service_role;

create or replace function public.ff_catalog_reject_customer_visibility()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.customer_visible
     and not public.ff_catalog_commercial_flow_allowed(new.commercial_ref_id) then
    raise exception 'commercial_flow_blocked'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists ff_pharmacy_catalog_bindings_visibility
  on public.ff_pharmacy_catalog_bindings;
create trigger ff_pharmacy_catalog_bindings_visibility
  before insert or update on public.ff_pharmacy_catalog_bindings
  for each row
  execute function public.ff_catalog_reject_customer_visibility();

-- Alta idempotente por Código Nacional. No fabrica EAN.
create or replace function public.ff_catalog_register_by_cn(
  p_cn text,
  p_display_name text,
  p_regulatory_class text,
  p_nregistro text default null,
  p_source_code text default 'other',
  p_brand text default null,
  p_laboratory_name text default null,
  p_format_label text default null,
  p_commercialization_status text default 'unknown'
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_existing uuid;
  v_medicine uuid;
  v_ref uuid;
  v_source uuid;
begin
  if not public.ff_has_platform_permission('platform.pharmacies.write') then
    raise exception 'catalog_master_write_forbidden'
      using errcode = '42501';
  end if;

  if p_cn is null or btrim(p_cn) = '' then
    raise exception 'cn_required' using errcode = '23514';
  end if;

  if p_regulatory_class = any (array['PARAPHARMACY', 'OTC', 'PRESCRIPTION', 'UNKNOWN']) is not true then
    raise exception 'invalid_regulatory_class' using errcode = '23514';
  end if;

  select i.commercial_ref_id
    into v_existing
  from public.ff_catalog_identifiers i
  where i.scheme = 'cn'
    and i.value = btrim(p_cn);

  if v_existing is not null then
    return v_existing;
  end if;

  select s.id into v_source
  from public.ff_catalog_sources s
  where s.code = p_source_code;

  if v_source is null then
    raise exception 'unknown_catalog_source' using errcode = '23503';
  end if;

  if p_nregistro is not null and btrim(p_nregistro) <> '' then
    insert into public.ff_catalog_medicines (nregistro, commercialization_status)
    values (btrim(p_nregistro), p_commercialization_status)
    on conflict (nregistro) do update
      set updated_at = now()
    returning id into v_medicine;

    if v_medicine is null then
      select id into v_medicine
      from public.ff_catalog_medicines
      where nregistro = btrim(p_nregistro);
    end if;

    insert into public.ff_catalog_identifiers (medicine_id, scheme, value, source_id)
    values (v_medicine, 'aemps_nregistro', btrim(p_nregistro), v_source)
    on conflict (value) where scheme = 'aemps_nregistro' do nothing;
  end if;

  if v_medicine is not null and p_regulatory_class = 'PARAPHARMACY' then
    raise exception 'medicine_cannot_be_parapharmacy' using errcode = '23514';
  end if;

  insert into public.ff_catalog_commercial_refs (
    medicine_id, display_name, brand, laboratory_name, format_label,
    regulatory_class, commercialization_status
  ) values (
    v_medicine, btrim(p_display_name), p_brand, p_laboratory_name, p_format_label,
    p_regulatory_class, p_commercialization_status
  )
  returning id into v_ref;

  insert into public.ff_catalog_identifiers (
    commercial_ref_id, scheme, value, source_id
  ) values (
    v_ref, 'cn', btrim(p_cn), v_source
  );

  insert into public.ff_catalog_source_facts (
    commercial_ref_id, medicine_id, source_id, field_name, value_json, payload_hash
  ) values (
    v_ref,
    v_medicine,
    v_source,
    'regulatory_class',
    jsonb_build_object('class', p_regulatory_class, 'cn', btrim(p_cn)),
    md5(p_source_code || '|regulatory_class|' || btrim(p_cn) || '|' || p_regulatory_class)
  );

  return v_ref;
end;
$$;

comment on function public.ff_catalog_register_by_cn(text, text, text, text, text, text, text, text, text) is
  'Upsert por CN. El mismo CN devuelve la referencia existente. No escribe EAN.';

revoke all on function public.ff_catalog_register_by_cn(text, text, text, text, text, text, text, text, text) from public;
grant execute on function public.ff_catalog_register_by_cn(text, text, text, text, text, text, text, text, text)
  to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- RLS. No cambia las políticas de pharmacy_products ni la matriz de roles.
-- -----------------------------------------------------------------------------

alter table public.ff_catalog_sources enable row level security;
alter table public.ff_catalog_medicines enable row level security;
alter table public.ff_catalog_commercial_refs enable row level security;
alter table public.ff_catalog_identifiers enable row level security;
alter table public.ff_catalog_source_facts enable row level security;
alter table public.ff_catalog_conflicts enable row level security;
alter table public.ff_catalog_media enable row level security;
alter table public.ff_catalog_alerts enable row level security;
alter table public.ff_catalog_supply_issues enable row level security;
alter table public.ff_pharmacy_catalog_bindings enable row level security;

create or replace function public.ff_catalog_platform_read()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select
    public.ff_has_platform_permission('platform.pharmacies.read')
    or public.ff_has_platform_permission('platform.pharmacies.write');
$$;

revoke all on function public.ff_catalog_platform_read() from public;
grant execute on function public.ff_catalog_platform_read() to authenticated, service_role;

create or replace function public.ff_catalog_ref_visible_to_session(p_ref_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select
    public.ff_catalog_platform_read()
    or exists (
      select 1
      from public.ff_pharmacy_catalog_bindings b
      where b.commercial_ref_id = p_ref_id
        and public.ff_has_pharmacy_permission(b.pharmacy_id, 'catalog.view')
    );
$$;

revoke all on function public.ff_catalog_ref_visible_to_session(uuid) from public;
grant execute on function public.ff_catalog_ref_visible_to_session(uuid)
  to authenticated, service_role;

drop policy if exists ff_catalog_sources_select on public.ff_catalog_sources;
create policy ff_catalog_sources_select on public.ff_catalog_sources
  for select to authenticated
  using (public.ff_catalog_platform_read());

drop policy if exists ff_catalog_sources_write on public.ff_catalog_sources;
create policy ff_catalog_sources_write on public.ff_catalog_sources
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_medicines_select on public.ff_catalog_medicines;
create policy ff_catalog_medicines_select on public.ff_catalog_medicines
  for select to authenticated
  using (
    public.ff_catalog_platform_read()
    or exists (
      select 1
      from public.ff_catalog_commercial_refs r
      where r.medicine_id = ff_catalog_medicines.id
        and public.ff_catalog_ref_visible_to_session(r.id)
    )
  );

drop policy if exists ff_catalog_medicines_write on public.ff_catalog_medicines;
create policy ff_catalog_medicines_write on public.ff_catalog_medicines
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_refs_select on public.ff_catalog_commercial_refs;
create policy ff_catalog_refs_select on public.ff_catalog_commercial_refs
  for select to authenticated
  using (public.ff_catalog_ref_visible_to_session(id));

drop policy if exists ff_catalog_refs_write on public.ff_catalog_commercial_refs;
create policy ff_catalog_refs_write on public.ff_catalog_commercial_refs
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_identifiers_select on public.ff_catalog_identifiers;
create policy ff_catalog_identifiers_select on public.ff_catalog_identifiers
  for select to authenticated
  using (
    (commercial_ref_id is not null and public.ff_catalog_ref_visible_to_session(commercial_ref_id))
    or (
      medicine_id is not null
      and exists (
        select 1
        from public.ff_catalog_commercial_refs r
        where r.medicine_id = ff_catalog_identifiers.medicine_id
          and public.ff_catalog_ref_visible_to_session(r.id)
      )
    )
    or public.ff_catalog_platform_read()
  );

drop policy if exists ff_catalog_identifiers_write on public.ff_catalog_identifiers;
create policy ff_catalog_identifiers_write on public.ff_catalog_identifiers
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_facts_select on public.ff_catalog_source_facts;
create policy ff_catalog_facts_select on public.ff_catalog_source_facts
  for select to authenticated
  using (
    public.ff_catalog_platform_read()
    or (
      commercial_ref_id is not null
      and public.ff_catalog_ref_visible_to_session(commercial_ref_id)
    )
  );

drop policy if exists ff_catalog_facts_write on public.ff_catalog_source_facts;
create policy ff_catalog_facts_write on public.ff_catalog_source_facts
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_conflicts_select on public.ff_catalog_conflicts;
create policy ff_catalog_conflicts_select on public.ff_catalog_conflicts
  for select to authenticated
  using (public.ff_catalog_platform_read());

drop policy if exists ff_catalog_conflicts_write on public.ff_catalog_conflicts;
create policy ff_catalog_conflicts_write on public.ff_catalog_conflicts
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_media_select on public.ff_catalog_media;
create policy ff_catalog_media_select on public.ff_catalog_media
  for select to authenticated
  using (public.ff_catalog_platform_read());

drop policy if exists ff_catalog_media_write on public.ff_catalog_media;
create policy ff_catalog_media_write on public.ff_catalog_media
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_alerts_select on public.ff_catalog_alerts;
create policy ff_catalog_alerts_select on public.ff_catalog_alerts
  for select to authenticated
  using (public.ff_catalog_platform_read());

drop policy if exists ff_catalog_alerts_write on public.ff_catalog_alerts;
create policy ff_catalog_alerts_write on public.ff_catalog_alerts
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_supply_select on public.ff_catalog_supply_issues;
create policy ff_catalog_supply_select on public.ff_catalog_supply_issues
  for select to authenticated
  using (
    public.ff_catalog_platform_read()
    or public.ff_catalog_ref_visible_to_session(commercial_ref_id)
  );

drop policy if exists ff_catalog_supply_write on public.ff_catalog_supply_issues;
create policy ff_catalog_supply_write on public.ff_catalog_supply_issues
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_pharmacy_catalog_bindings_select on public.ff_pharmacy_catalog_bindings;
create policy ff_pharmacy_catalog_bindings_select on public.ff_pharmacy_catalog_bindings
  for select to authenticated
  using (
    public.ff_catalog_platform_read()
    or public.ff_has_pharmacy_permission(pharmacy_id, 'catalog.view')
  );

drop policy if exists ff_pharmacy_catalog_bindings_write on public.ff_pharmacy_catalog_bindings;
create policy ff_pharmacy_catalog_bindings_write on public.ff_pharmacy_catalog_bindings
  for insert to authenticated
  with check (
    public.ff_has_platform_permission('platform.pharmacies.write')
    or public.ff_has_pharmacy_permission(pharmacy_id, 'catalog.manage')
  );

drop policy if exists ff_pharmacy_catalog_bindings_update on public.ff_pharmacy_catalog_bindings;
create policy ff_pharmacy_catalog_bindings_update on public.ff_pharmacy_catalog_bindings
  for update to authenticated
  using (
    public.ff_has_platform_permission('platform.pharmacies.write')
    or public.ff_has_pharmacy_permission(pharmacy_id, 'catalog.manage')
  )
  with check (
    public.ff_has_platform_permission('platform.pharmacies.write')
    or public.ff_has_pharmacy_permission(pharmacy_id, 'catalog.manage')
  );

-- Sin policy DELETE: el vínculo no se borra en caliente desde el cliente.

grant select on table public.ff_catalog_sources to authenticated;
grant select, insert, update on table
  public.ff_catalog_medicines,
  public.ff_catalog_commercial_refs,
  public.ff_catalog_identifiers,
  public.ff_catalog_source_facts,
  public.ff_catalog_conflicts,
  public.ff_catalog_media,
  public.ff_catalog_alerts,
  public.ff_catalog_supply_issues,
  public.ff_pharmacy_catalog_bindings
to authenticated;

-- anon no recibe grants. El service role de Supabase no se entrega al cliente.
