-- 176_catalog_master_operational_fields_v1.sql
-- Campos operativos del Maestro común. Sin precios de venta ni stock.
-- No publica medicamentos. No cambia la visibilidad del catálogo público.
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

alter table public.ff_catalog_commercial_refs
  add column if not exists description text,
  add column if not exists synonyms text[] not null default '{}',
  add column if not exists search_tags text[] not null default '{}',
  add column if not exists origin_supplier text,
  add column if not exists text_reuse_rights text not null default 'unreviewed',
  add column if not exists image_reuse_rights text not null default 'unreviewed';

alter table public.ff_catalog_commercial_refs
  drop constraint if exists ff_catalog_ref_text_rights_chk;
alter table public.ff_catalog_commercial_refs
  add constraint ff_catalog_ref_text_rights_chk check (
    text_reuse_rights = any (array[
      'unreviewed', 'internal_only_attribution_required',
      'tenant_owned', 'tenant_supplied', 'commercial_cleared'
    ])
  );

alter table public.ff_catalog_commercial_refs
  drop constraint if exists ff_catalog_ref_image_rights_chk;
alter table public.ff_catalog_commercial_refs
  add constraint ff_catalog_ref_image_rights_chk check (
    image_reuse_rights = any (array[
      'unreviewed', 'internal_only_attribution_required',
      'tenant_owned', 'tenant_supplied', 'commercial_cleared',
      'not_commercially_cleared'
    ])
  );

create table if not exists public.ff_catalog_ref_history (
  id uuid primary key default gen_random_uuid(),
  commercial_ref_id uuid not null references public.ff_catalog_commercial_refs (id) on delete cascade,
  changed_at timestamptz not null default now(),
  changed_by uuid,
  field_name text not null,
  old_value text,
  new_value text
);

create index if not exists ff_catalog_ref_history_ref_idx
  on public.ff_catalog_ref_history (commercial_ref_id, changed_at desc);

alter table public.ff_catalog_ref_history enable row level security;

drop policy if exists ff_catalog_ref_history_select on public.ff_catalog_ref_history;
create policy ff_catalog_ref_history_select on public.ff_catalog_ref_history
  for select to authenticated
  using (public.ff_catalog_platform_read());

drop policy if exists ff_catalog_ref_history_write on public.ff_catalog_ref_history;
create policy ff_catalog_ref_history_write on public.ff_catalog_ref_history
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

grant select, insert on table public.ff_catalog_ref_history to authenticated;

comment on column public.pharmacy_products.availability_status is
  'available=Disponible físicamente; on_request=Disponible bajo pedido; confirm_with_pharmacy=Consultar disponibilidad; unavailable=No comercializado. Precio y stock permanecen en el catálogo de cada farmacia.';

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
    'description', r.description,
    'synonyms', to_jsonb(r.synonyms),
    'searchTags', to_jsonb(r.search_tags),
    'originSupplier', r.origin_supplier,
    'textReuseRights', r.text_reuse_rights,
    'imageReuseRights', r.image_reuse_rights,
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
    ), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object(
        'changedAt', h.changed_at,
        'field', h.field_name,
        'oldValue', h.old_value,
        'newValue', h.new_value
      ) order by h.changed_at desc)
      from public.ff_catalog_ref_history h
      where h.commercial_ref_id = r.id
    ), '[]'::jsonb)
  )
  from public.ff_catalog_commercial_refs r
  left join public.ff_catalog_medicines m on m.id = r.medicine_id
  left join public.ff_catalog_identifiers cn
    on cn.commercial_ref_id = r.id and cn.scheme = 'cn'
  left join public.ff_catalog_sources src on src.id = cn.source_id
  where r.id = p_id;
$$;
