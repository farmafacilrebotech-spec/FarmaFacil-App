-- 177_kiosk_laboratory_device_v1.sql
-- Kiosko de laboratorio: código KSK-LAB-…, estado laboratory, fuera del
-- inventario disponible para clientes. No modifica activos comerciales.
-- No crea dispositivos en producción. No toca KSK-0001.
-- 161 queda reservada al buscador. 162–176 son el Maestro.

alter table public.kiosk_assets
  drop constraint if exists kiosk_assets_code_format_chk;

alter table public.kiosk_assets
  add constraint kiosk_assets_code_format_chk check (
    asset_code ~ '^KSK-[0-9]{4,}$'
    or asset_code ~ '^KSK-LAB-[0-9]{3,}$'
  );

alter table public.kiosk_assets
  drop constraint if exists kiosk_assets_status_chk;

alter table public.kiosk_assets
  add constraint kiosk_assets_status_chk check (
    status = any (array[
      'pending_identification',
      'warehouse',
      'assigned',
      'exhibition',
      'repair',
      'retired',
      'laboratory'
    ])
  );

alter table public.kiosk_assets
  add column if not exists device_kind text not null default 'commercial';

alter table public.kiosk_assets
  drop constraint if exists kiosk_assets_device_kind_chk;

alter table public.kiosk_assets
  add constraint kiosk_assets_device_kind_chk check (
    device_kind = any (array['commercial', 'laboratory'])
  );

alter table public.kiosk_assets
  drop constraint if exists kiosk_assets_laboratory_kind_chk;

alter table public.kiosk_assets
  add constraint kiosk_assets_laboratory_kind_chk check (
    (status = 'laboratory' and device_kind = 'laboratory')
    or (status is distinct from 'laboratory' and device_kind = 'commercial')
  );

comment on column public.kiosk_assets.device_kind IS
  'commercial = kiosko de cliente; laboratory = tablet de pruebas internas, excluida del inventario disponible.';

comment on column public.kiosk_assets.status IS
  'pending_identification|warehouse=recibido disponible; assigned; exhibition; repair; retired; laboratory=pruebas internas, no disponible para clientes.';

create or replace function public.ff_kiosk_inventory_set_status_v1(
  p_asset_id uuid,
  p_status text,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid uuid := auth.uid();
  v_asset public.kiosk_assets%rowtype;
  v_note text := nullif(btrim(coalesce(p_notes, '')), '');
  v_notes_next text;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'unauthenticated');
  end if;
  if not public.ff_has_platform_permission('platform.kiosk_inventory.write') then
    return jsonb_build_object('status', 'forbidden');
  end if;
  if p_status is null or p_status not in (
    'pending_identification', 'warehouse', 'assigned', 'exhibition',
    'repair', 'retired', 'laboratory'
  ) then
    return jsonb_build_object('status', 'invalid_status');
  end if;

  select * into v_asset from public.kiosk_assets where id = p_asset_id for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if v_asset.status = 'laboratory' and p_status not in ('laboratory', 'retired') then
    return jsonb_build_object('status', 'laboratory_locked');
  end if;

  if p_status = 'laboratory' and v_asset.asset_code !~ '^KSK-LAB-[0-9]{3,}$' then
    return jsonb_build_object('status', 'laboratory_code_required');
  end if;

  if p_status = 'assigned' and v_asset.current_pharmacy_id is null then
    return jsonb_build_object('status', 'needs_assignment');
  end if;

  if v_note is null then
    v_notes_next := v_asset.notes;
  elsif v_asset.notes is null or btrim(v_asset.notes) = '' then
    v_notes_next := v_note;
  else
    v_notes_next := btrim(v_asset.notes) || E'\n' || v_note;
  end if;

  if p_status in (
       'warehouse', 'pending_identification', 'repair', 'retired', 'exhibition'
     )
     and v_asset.current_pharmacy_id is not null then
    update public.kiosk_asset_assignments
    set ended_at = pg_catalog.now(),
        end_reason = 'status:' || p_status
    where asset_id = p_asset_id and ended_at is null;

    update public.pharmacy_devices
    set kiosk_asset_id = null
    where kiosk_asset_id = p_asset_id;

    update public.kiosk_assets
    set
      status = p_status,
      device_kind = case when p_status = 'laboratory' then 'laboratory' else 'commercial' end,
      current_pharmacy_id = null,
      paired_device_id = null,
      notes = v_notes_next,
      updated_by = v_uid,
      updated_at = pg_catalog.now()
    where id = p_asset_id;
  else
    update public.kiosk_assets
    set
      status = p_status,
      device_kind = case when p_status = 'laboratory' then 'laboratory' else device_kind end,
      notes = v_notes_next,
      updated_by = v_uid,
      updated_at = pg_catalog.now()
    where id = p_asset_id;
  end if;

  insert into public.kiosk_asset_status_events (
    asset_id, from_status, to_status, reason, created_by
  ) values (
    p_asset_id, v_asset.status, p_status, v_note, v_uid
  );

  insert into public.audit_logs (
    actor_profile_id, pharmacy_id, action, entity_type, entity_id, metadata
  ) values (
    v_uid,
    v_asset.current_pharmacy_id,
    'kiosk_inventory.set_status',
    'kiosk_assets',
    p_asset_id::text,
    jsonb_build_object('from', v_asset.status, 'to', p_status, 'note', v_note)
  );

  return jsonb_build_object('status', 'ok', 'asset_id', p_asset_id);
end;
$$;

-- Alta del activo de laboratorio solo en STAGING. Producción no recibe fila.
do $$
declare
  v_pharmacy uuid;
begin
  if not exists (
    select 1 from public.ff_catalog_environment where kind = 'staging'
  ) then
    raise notice 'kiosk_lab_skip_insert_outside_staging';
    return;
  end if;

  select id into v_pharmacy
  from public.pharmacies
  where id = 'f55f94af-2d0f-424b-81d3-a4f687abd495'
     or name = 'Farmacia Piloto Integral'
  order by case when id = 'f55f94af-2d0f-424b-81d3-a4f687abd495' then 0 else 1 end
  limit 1;

  if v_pharmacy is null then
    raise exception 'kiosk_lab_staging_pharmacy_missing';
  end if;

  insert into public.kiosk_assets (
    asset_code, model, vendor, status, device_kind, current_pharmacy_id, notes
  ) values (
    'KSK-LAB-001',
    'Tablet Android convencional',
    'FarmaFácil laboratorio',
    'laboratory',
    'laboratory',
    v_pharmacy,
    'Kiosko de laboratorio STAGING. Sin impresora física. Sin facturación. No disponible para clientes. No depende de KSK-0001.'
  )
  on conflict (asset_code) do update
    set status = 'laboratory',
        device_kind = 'laboratory',
        current_pharmacy_id = excluded.current_pharmacy_id,
        notes = excluded.notes,
        model = excluded.model,
        vendor = excluded.vendor,
        updated_at = pg_catalog.now();
end $$;
