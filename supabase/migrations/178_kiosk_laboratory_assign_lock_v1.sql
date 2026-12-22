-- 178_kiosk_laboratory_assign_lock_v1.sql
-- Un kiosko de laboratorio no se asigna al inventario comercial.
-- No modifica 177. No toca KSK-0001. No crea dispositivos en producción.

create or replace function public.ff_kiosk_inventory_assign_v1(
  p_asset_id uuid,
  p_pharmacy_id uuid,
  p_device_id uuid default null,
  p_notes text default null,
  p_shipped_at date default null,
  p_installed_at date default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid uuid := auth.uid();
  v_asset public.kiosk_assets%rowtype;
  v_open_id uuid;
  v_shipped date;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'unauthenticated');
  end if;
  if not public.ff_has_platform_permission('platform.kiosk_inventory.write') then
    return jsonb_build_object('status', 'forbidden');
  end if;
  if p_asset_id is null or p_pharmacy_id is null then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  if not exists (select 1 from public.pharmacies where id = p_pharmacy_id) then
    return jsonb_build_object('status', 'pharmacy_not_found');
  end if;

  select * into v_asset from public.kiosk_assets where id = p_asset_id for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_asset.status = 'retired' then
    return jsonb_build_object('status', 'retired');
  end if;
  if v_asset.status = 'laboratory' or v_asset.device_kind = 'laboratory' then
    return jsonb_build_object('status', 'laboratory_locked');
  end if;

  if p_device_id is not null then
    if not exists (
      select 1 from public.pharmacy_devices d
      where d.id = p_device_id
        and d.pharmacy_id = p_pharmacy_id
        and d.status = 'active'
    ) then
      return jsonb_build_object('status', 'device_mismatch');
    end if;
  end if;

  v_shipped := coalesce(p_shipped_at, current_date);
  if p_installed_at is not null and p_installed_at < v_shipped then
    return jsonb_build_object('status', 'invalid_dates');
  end if;

  select id into v_open_id
  from public.kiosk_asset_assignments
  where asset_id = p_asset_id and ended_at is null
  for update;

  if v_open_id is not null then
    update public.kiosk_asset_assignments
    set ended_at = pg_catalog.now(),
        end_reason = 'reassigned'
    where id = v_open_id;
  end if;

  insert into public.kiosk_asset_assignments (
    asset_id, pharmacy_id, pharmacy_device_id, shipped_at, installed_at, created_by
  )
  values (p_asset_id, p_pharmacy_id, p_device_id, v_shipped, p_installed_at, v_uid);

  update public.kiosk_assets
  set
    status = 'assigned',
    current_pharmacy_id = p_pharmacy_id,
    paired_device_id = coalesce(p_device_id, paired_device_id),
    notes = case
      when p_notes is null or btrim(p_notes) = '' then notes
      else btrim(p_notes)
    end,
    updated_by = v_uid,
    updated_at = pg_catalog.now()
  where id = p_asset_id;

  if p_device_id is not null then
    update public.pharmacy_devices
    set kiosk_asset_id = p_asset_id
    where id = p_device_id;
  end if;

  insert into public.kiosk_asset_status_events (
    asset_id, from_status, to_status, reason, created_by
  ) values (
    p_asset_id, v_asset.status, 'assigned',
    nullif(btrim(coalesce(p_notes, '')), ''),
    v_uid
  );

  insert into public.audit_logs (
    actor_profile_id, pharmacy_id, action, entity_type, entity_id, metadata
  ) values (
    v_uid,
    p_pharmacy_id,
    'kiosk_inventory.assign',
    'kiosk_assets',
    p_asset_id::text,
    jsonb_build_object(
      'pharmacy_id', p_pharmacy_id,
      'device_id', p_device_id,
      'previous_open_closed', v_open_id is not null
    )
  );

  return jsonb_build_object('status', 'ok', 'asset_id', p_asset_id);
end;
$$;
