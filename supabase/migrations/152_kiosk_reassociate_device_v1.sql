-- =============================================================================
-- 152_kiosk_reassociate_device_v1.sql
-- Reasocia un KSK ya asignado al dispositivo activo de la misma farmacia.
-- Cierra la cesión anterior y abre otra: el dispositivo revocado queda en el
-- historial. No crea otro activo, no genera otro código KSK, no reempareja y
-- no modifica el piloto.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.ff_kiosk_link_existing_device_v1(
  p_asset_id uuid,
  p_pharmacy_id uuid,
  p_device_id uuid,
  p_assignment_kind text,
  p_identity_confirmed boolean,
  p_expires_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_asset public.kiosk_assets%ROWTYPE;
  v_open public.kiosk_asset_assignments%ROWTYPE;
  v_deposit text;
  v_kind text;
  v_expires timestamptz;
  v_previous_device uuid;
  v_reassociated boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;
  IF NOT public.ff_has_platform_permission('platform.kiosk_inventory.write')
     AND NOT public.ff_has_platform_permission('platform.commercial_trials.manage') THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;
  IF p_identity_confirmed IS NOT TRUE THEN
    RETURN jsonb_build_object('status', 'identity_required');
  END IF;
  IF p_assignment_kind IS NULL OR p_assignment_kind NOT IN ('pilot_loan', 'definitive', 'internal_test') THEN
    RETURN jsonb_build_object('status', 'invalid_kind');
  END IF;

  SELECT * INTO v_asset FROM public.kiosk_assets WHERE id = p_asset_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;
  IF v_asset.status = 'retired' THEN
    RETURN jsonb_build_object('status', 'retired');
  END IF;
  IF v_asset.equipment_serial IS NULL OR btrim(v_asset.equipment_serial) = '' THEN
    RETURN jsonb_build_object('status', 'serial_required');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.pharmacy_devices d
    WHERE d.id = p_device_id
      AND d.pharmacy_id = p_pharmacy_id
      AND d.status = 'active'
  ) THEN
    RETURN jsonb_build_object('status', 'device_mismatch');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.pharmacy_devices d
    WHERE d.id = p_device_id
      AND d.kiosk_asset_id IS NOT NULL
      AND d.kiosk_asset_id IS DISTINCT FROM p_asset_id
  ) THEN
    RETURN jsonb_build_object('status', 'device_already_linked');
  END IF;

  SELECT * INTO v_open
  FROM public.kiosk_asset_assignments
  WHERE asset_id = p_asset_id AND ended_at IS NULL
  FOR UPDATE;

  IF FOUND AND v_open.pharmacy_id IS DISTINCT FROM p_pharmacy_id THEN
    RETURN jsonb_build_object('status', 'assigned_elsewhere');
  END IF;

  v_kind := p_assignment_kind;
  v_expires := p_expires_at;
  v_deposit := CASE
    WHEN p_assignment_kind = 'internal_test' THEN 'none'
    WHEN p_assignment_kind = 'pilot_loan' THEN 'held'
    ELSE 'applied'
  END;

  IF NOT FOUND THEN
    INSERT INTO public.kiosk_asset_assignments (
      asset_id, pharmacy_id, pharmacy_device_id, assignment_kind, expires_at, deposit_status, created_by
    ) VALUES (
      p_asset_id, p_pharmacy_id, p_device_id, v_kind, v_expires, v_deposit, v_uid
    );
  ELSIF v_open.pharmacy_device_id IS NOT DISTINCT FROM p_device_id THEN
    -- Ya está asociado a este dispositivo. No se reescribe la cesión
    -- ni las condiciones económicas o fechas ya guardadas.
    v_kind := COALESCE(v_open.assignment_kind, v_kind);
    v_expires := v_open.expires_at;
    v_deposit := COALESCE(v_open.deposit_status, v_deposit);
  ELSE
    -- Reinstalación o cambio de dispositivo: se cierra la cesión anterior
    -- conservando su pharmacy_device_id y se abre otra con el mismo KSK.
    v_previous_device := v_open.pharmacy_device_id;
    v_kind := COALESCE(v_open.assignment_kind, p_assignment_kind);
    v_expires := v_open.expires_at;
    v_deposit := COALESCE(v_open.deposit_status, v_deposit);

    UPDATE public.kiosk_asset_assignments
    SET ended_at = pg_catalog.now(),
        end_reason = 'device_replaced'
    WHERE id = v_open.id;

    INSERT INTO public.kiosk_asset_assignments (
      asset_id, pharmacy_id, pharmacy_device_id, assignment_kind, expires_at, deposit_status, created_by
    ) VALUES (
      p_asset_id, p_pharmacy_id, p_device_id, v_kind, v_expires, v_deposit, v_uid
    );

    IF v_previous_device IS NOT NULL THEN
      UPDATE public.pharmacy_devices
      SET kiosk_asset_id = NULL
      WHERE id = v_previous_device
        AND kiosk_asset_id = p_asset_id;
    END IF;

    v_reassociated := true;
  END IF;

  UPDATE public.kiosk_assets
  SET status = 'assigned',
      current_pharmacy_id = p_pharmacy_id,
      paired_device_id = p_device_id,
      current_assignment_kind = v_kind,
      current_expires_at = v_expires,
      current_deposit_status = v_deposit,
      updated_by = v_uid
  WHERE id = p_asset_id;

  UPDATE public.pharmacy_devices
  SET kiosk_asset_id = p_asset_id
  WHERE id = p_device_id
    AND pharmacy_id = p_pharmacy_id;

  INSERT INTO public.audit_logs (
    actor_profile_id, pharmacy_id, action, entity_type, entity_id, metadata
  ) VALUES (
    v_uid, p_pharmacy_id,
    CASE WHEN v_reassociated THEN 'kiosk_inventory.reassociate_device' ELSE 'kiosk_inventory.link_device' END,
    'kiosk_assets', p_asset_id::text,
    jsonb_build_object(
      'device_id', p_device_id,
      'previous_device_id', v_previous_device,
      'assignment_kind', v_kind,
      'asset_code', v_asset.asset_code,
      'reassociated', v_reassociated,
      'shipped', false,
      'installed', false
    )
  );

  RETURN jsonb_build_object(
    'status', 'ok',
    'asset_code', v_asset.asset_code,
    'equipment_serial', v_asset.equipment_serial,
    'reassociated', v_reassociated
  );
END;
$$;

COMMENT ON FUNCTION public.ff_kiosk_link_existing_device_v1(uuid, uuid, uuid, text, boolean, timestamptz) IS
  'Asocia un KSK existente a un dispositivo activo. Si el KSK ya estaba en otro dispositivo de la misma farmacia, cierra esa cesión y abre otra. No crea activo, no cambia el código KSK y no reempareja.';
