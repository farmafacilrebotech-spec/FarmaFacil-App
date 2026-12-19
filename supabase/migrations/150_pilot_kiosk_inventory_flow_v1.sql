-- 150: kiosko en prueba sincronizado con el piloto y vínculo de inventario
-- sin duplicar el dispositivo ni registrar envíos ficticios.
-- No reinicia pilotos, no crea suscripciones de pago y no mueve dinero.

ALTER TABLE public.kiosk_asset_assignments
  ADD COLUMN IF NOT EXISTS assignment_kind text;

ALTER TABLE public.kiosk_asset_assignments
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;

ALTER TABLE public.kiosk_asset_assignments
  ADD COLUMN IF NOT EXISTS deposit_status text;

ALTER TABLE public.kiosk_asset_assignments
  ADD COLUMN IF NOT EXISTS physical_condition text;

ALTER TABLE public.kiosk_asset_assignments
  ADD COLUMN IF NOT EXISTS received_back_at timestamptz;

ALTER TABLE public.kiosk_assets
  ADD COLUMN IF NOT EXISTS current_assignment_kind text;

ALTER TABLE public.kiosk_assets
  ADD COLUMN IF NOT EXISTS current_expires_at timestamptz;

ALTER TABLE public.kiosk_assets
  ADD COLUMN IF NOT EXISTS current_deposit_status text;

ALTER TABLE public.kiosk_asset_assignments
  DROP CONSTRAINT IF EXISTS kiosk_asset_assignments_kind_chk;
ALTER TABLE public.kiosk_asset_assignments
  ADD CONSTRAINT kiosk_asset_assignments_kind_chk
  CHECK (
    assignment_kind IS NULL
    OR assignment_kind = ANY (ARRAY['pilot_loan', 'definitive', 'internal_test'])
  );

ALTER TABLE public.kiosk_asset_assignments
  DROP CONSTRAINT IF EXISTS kiosk_asset_assignments_deposit_chk;
ALTER TABLE public.kiosk_asset_assignments
  ADD CONSTRAINT kiosk_asset_assignments_deposit_chk
  CHECK (
    deposit_status IS NULL
    OR deposit_status = ANY (ARRAY['held', 'refund_due', 'applied', 'none'])
  );

CREATE OR REPLACE FUNCTION public.ff_sync_pilot_kiosk_trial_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_scope text;
  v_internal boolean := false;
  v_module uuid;
  v_source text;
BEGIN
  IF NEW.status NOT IN ('active', 'extended') OR NEW.ends_at IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT extra->>'pilot_scope', coalesce((extra->>'internal_test')::boolean, false)
    INTO v_scope, v_internal
  FROM public.pharmacy_settings
  WHERE pharmacy_id = NEW.pharmacy_id;

  IF v_scope IS DISTINCT FROM 'app_kiosk' THEN
    RETURN NEW;
  END IF;

  SELECT id INTO v_module FROM public.modules WHERE key = 'kiosk';
  IF v_module IS NULL THEN
    RETURN NEW;
  END IF;

  -- No degrada un kiosko ya contratado y no crea suscripción ni complemento de pago.
  IF EXISTS (
    SELECT 1 FROM public.pharmacy_entitlements
    WHERE pharmacy_id = NEW.pharmacy_id
      AND module_id = v_module
      AND status = 'active'
  ) THEN
    RETURN NEW;
  END IF;

  v_source := CASE WHEN v_internal THEN 'internal' ELSE 'addon' END;

  INSERT INTO public.pharmacy_entitlements (
    pharmacy_id, module_id, status, source, starts_at, ends_at, created_by, updated_by
  ) VALUES (
    NEW.pharmacy_id, v_module, 'trial', v_source, coalesce(NEW.activated_at, pg_catalog.now()), NEW.ends_at, NEW.updated_by, NEW.updated_by
  )
  ON CONFLICT (pharmacy_id, module_id) DO UPDATE
  SET
    status = 'trial',
    source = EXCLUDED.source,
    ends_at = NEW.ends_at,
    updated_by = EXCLUDED.updated_by
  WHERE public.pharmacy_entitlements.status IS DISTINCT FROM 'active';

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pharmacy_commercial_trials_kiosk_sync ON public.pharmacy_commercial_trials;
CREATE TRIGGER pharmacy_commercial_trials_kiosk_sync
  AFTER INSERT OR UPDATE OF status, ends_at
  ON public.pharmacy_commercial_trials
  FOR EACH ROW
  EXECUTE FUNCTION public.ff_sync_pilot_kiosk_trial_v1();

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

  v_deposit := CASE
    WHEN p_assignment_kind = 'internal_test' THEN 'none'
    WHEN p_assignment_kind = 'pilot_loan' THEN 'held'
    ELSE 'applied'
  END;

  IF NOT FOUND THEN
    INSERT INTO public.kiosk_asset_assignments (
      asset_id, pharmacy_id, pharmacy_device_id, assignment_kind, expires_at, deposit_status, created_by
    ) VALUES (
      p_asset_id, p_pharmacy_id, p_device_id, p_assignment_kind, p_expires_at, v_deposit, v_uid
    );
  ELSE
    UPDATE public.kiosk_asset_assignments
    SET pharmacy_device_id = p_device_id,
        assignment_kind = p_assignment_kind,
        expires_at = coalesce(p_expires_at, expires_at),
        deposit_status = v_deposit
    WHERE id = v_open.id;
  END IF;

  UPDATE public.kiosk_assets
  SET status = 'assigned',
      current_pharmacy_id = p_pharmacy_id,
      paired_device_id = p_device_id,
      current_assignment_kind = p_assignment_kind,
      current_expires_at = p_expires_at,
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
    v_uid, p_pharmacy_id, 'kiosk_inventory.link_device', 'kiosk_assets', p_asset_id::text,
    jsonb_build_object(
      'device_id', p_device_id,
      'assignment_kind', p_assignment_kind,
      'shipped', false,
      'installed', false
    )
  );

  RETURN jsonb_build_object(
    'status', 'ok',
    'asset_code', v_asset.asset_code,
    'equipment_serial', v_asset.equipment_serial
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.ff_kiosk_convert_assignment_v1(
  p_asset_id uuid,
  p_assignment_kind text,
  p_deposit_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_open public.kiosk_asset_assignments%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;
  IF NOT public.ff_has_platform_permission('platform.commercial_trials.manage') THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;
  IF p_assignment_kind NOT IN ('definitive', 'pilot_loan', 'internal_test') THEN
    RETURN jsonb_build_object('status', 'invalid_kind');
  END IF;

  SELECT * INTO v_open
  FROM public.kiosk_asset_assignments
  WHERE asset_id = p_asset_id AND ended_at IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_assigned');
  END IF;

  UPDATE public.kiosk_asset_assignments
  SET assignment_kind = p_assignment_kind,
      deposit_status = coalesce(p_deposit_status, deposit_status),
      expires_at = CASE WHEN p_assignment_kind = 'definitive' THEN NULL ELSE expires_at END
  WHERE id = v_open.id;

  UPDATE public.kiosk_assets
  SET current_assignment_kind = p_assignment_kind,
      current_deposit_status = coalesce(p_deposit_status, current_deposit_status),
      current_expires_at = CASE WHEN p_assignment_kind = 'definitive' THEN NULL ELSE current_expires_at END,
      updated_by = v_uid
  WHERE id = p_asset_id;

  RETURN jsonb_build_object('status', 'ok');
END;
$$;

CREATE OR REPLACE FUNCTION public.ff_kiosk_receive_return_v1(
  p_asset_id uuid,
  p_physical_condition text,
  p_deposit_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_open public.kiosk_asset_assignments%ROWTYPE;
  v_device uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;
  IF NOT public.ff_has_platform_permission('platform.kiosk_inventory.write')
     AND NOT public.ff_has_platform_permission('platform.commercial_trials.manage') THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;
  IF p_physical_condition IS NULL OR btrim(p_physical_condition) = '' THEN
    RETURN jsonb_build_object('status', 'condition_required');
  END IF;

  SELECT * INTO v_open
  FROM public.kiosk_asset_assignments
  WHERE asset_id = p_asset_id AND ended_at IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_assigned');
  END IF;

  v_device := v_open.pharmacy_device_id;

  UPDATE public.kiosk_asset_assignments
  SET ended_at = pg_catalog.now(),
      end_reason = 'returned',
      physical_condition = btrim(p_physical_condition),
      received_back_at = pg_catalog.now(),
      deposit_status = coalesce(p_deposit_status, deposit_status)
  WHERE id = v_open.id;

  UPDATE public.kiosk_assets
  SET status = 'warehouse',
      current_pharmacy_id = NULL,
      paired_device_id = NULL,
      current_assignment_kind = NULL,
      current_expires_at = NULL,
      current_deposit_status = NULL,
      updated_by = v_uid
  WHERE id = p_asset_id;

  IF v_device IS NOT NULL THEN
    UPDATE public.pharmacy_devices
    SET kiosk_asset_id = NULL
    WHERE id = v_device;
  END IF;

  RETURN jsonb_build_object('status', 'ok');
END;
$$;

REVOKE ALL ON FUNCTION public.ff_kiosk_link_existing_device_v1(uuid, uuid, uuid, text, boolean, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_kiosk_link_existing_device_v1(uuid, uuid, uuid, text, boolean, timestamptz) TO authenticated;
REVOKE ALL ON FUNCTION public.ff_kiosk_convert_assignment_v1(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_kiosk_convert_assignment_v1(uuid, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.ff_kiosk_receive_return_v1(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_kiosk_receive_return_v1(uuid, text, text) TO authenticated;

COMMENT ON FUNCTION public.ff_kiosk_link_existing_device_v1(uuid, uuid, uuid, text, boolean, timestamptz) IS
  'Asocia un KSK existente a un dispositivo ya vinculado. No crea dispositivo, no reempareja y no registra envío ni instalación.';
