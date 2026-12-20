[assert-staging] OK: target=staging env=.env.staging.local
[assert-staging] OK: supabase project ref=dazfdcjscnpfvhcyjddt (≠ producción)
CREATE OR REPLACE FUNCTION public.ff_set_pharmacy_assistant_entitlement_v1(p_pharmacy_id uuid, p_action text, p_monthly_request_limit integer DEFAULT NULL::integer, p_ends_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_pharmacist_consult_enabled boolean DEFAULT NULL::boolean, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_now timestamptz := pg_catalog.now();
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_reason text := NULLIF(btrim(coalesce(p_reason, '')), '');
  v_module_id uuid;
  v_entitlement_id uuid;
  v_prev_status text;
  v_prev_config jsonb;
  v_prev_limits jsonb;
  v_new_status text;
  v_new_source text;
  v_new_ends_at timestamptz;
  v_new_config jsonb;
  v_new_limits jsonb;
  v_mode text;
  v_limit integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '28000', MESSAGE = 'Debes iniciar sesión.';
  END IF;
  IF p_pharmacy_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Farmacia no válida.';
  END IF;
  IF NOT public.ff_has_platform_permission('platform.entitlements.manage') THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = 'No tienes permiso para gestionar entitlements de farmacia.';
  END IF;
  IF NOT public.ff_has_platform_permission('platform.pharmacies.write') THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = 'No tienes permiso de plataforma para auditar cambios de farmacia.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.pharmacies ph WHERE ph.id = p_pharmacy_id) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Farmacia no encontrada.';
  END IF;

  SELECT m.id INTO v_module_id
  FROM public.modules m
  WHERE m.key = 'assistant_ai' AND m.is_active = true
  LIMIT 1;

  IF v_module_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Módulo assistant_ai no encontrado.';
  END IF;

  SELECT pe.id, pe.status, pe.config, pe.limits
  INTO v_entitlement_id, v_prev_status, v_prev_config, v_prev_limits
  FROM public.pharmacy_entitlements pe
  WHERE pe.pharmacy_id = p_pharmacy_id AND pe.module_id = v_module_id
  LIMIT 1;

  v_prev_config := coalesce(v_prev_config, '{}'::jsonb);
  v_prev_limits := coalesce(v_prev_limits, '{}'::jsonb);

  IF v_action = 'activate_demo' THEN
    v_new_status := 'trial';
    v_new_source := 'addon';
    v_new_ends_at := coalesce(p_ends_at, v_now + interval '30 days');
    IF v_new_ends_at <= v_now THEN
      RAISE EXCEPTION USING ERRCODE = '22023',
        MESSAGE = 'La demo requiere una fecha de vencimiento futura.';
    END IF;
    v_limit := coalesce(p_monthly_request_limit, 50);
    IF v_limit < 1 OR v_limit > 100000 THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Límite mensual no válido.';
    END IF;
    v_mode := 'demo';
    v_new_config := jsonb_build_object(
      'mode', 'demo',
      'pharmacist_consult_enabled', false
    );
    v_new_limits := jsonb_build_object('monthly_request_limit', v_limit);

  ELSIF v_action = 'activate_contracted' THEN
    v_new_status := 'active';
    v_new_source := 'addon';
    v_new_ends_at := NULL;
    v_limit := coalesce(p_monthly_request_limit, 1000);
    IF v_limit < 1 OR v_limit > 1000000 THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Límite mensual no válido.';
    END IF;
    v_mode := 'contracted';
    v_new_config := jsonb_build_object(
      'mode', 'contracted',
      'pharmacist_consult_enabled', coalesce(p_pharmacist_consult_enabled, false)
    );
    v_new_limits := jsonb_build_object('monthly_request_limit', v_limit);

  ELSIF v_action = 'update_limits' THEN
    IF v_entitlement_id IS NULL OR v_prev_status NOT IN ('active', 'trial') THEN
      RAISE EXCEPTION USING ERRCODE = '22023',
        MESSAGE = 'Solo se pueden actualizar límites de un asistente activo o en demo.';
    END IF;
    v_limit := coalesce(p_monthly_request_limit,
      nullif(v_prev_limits->>'monthly_request_limit', '')::integer);
    IF v_limit IS NULL OR v_limit < 1 OR v_limit > 1000000 THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Límite mensual no válido.';
    END IF;
    v_new_status := v_prev_status;
    v_new_source := 'addon';
    v_new_ends_at := NULL; -- se conserva abajo
    v_new_config := v_prev_config;
    IF p_pharmacist_consult_enabled IS NOT NULL
       AND coalesce(v_prev_config->>'mode', '') = 'contracted' THEN
      v_new_config := v_new_config || jsonb_build_object(
        'pharmacist_consult_enabled', p_pharmacist_consult_enabled
      );
    END IF;
    v_new_limits := jsonb_build_object('monthly_request_limit', v_limit);
    v_mode := coalesce(v_prev_config->>'mode', 'demo');

  ELSIF v_action = 'suspend' THEN
    IF v_entitlement_id IS NULL OR v_prev_status NOT IN ('active', 'trial') THEN
      RAISE EXCEPTION USING ERRCODE = '22023',
        MESSAGE = 'Solo se puede suspender un asistente activo o en demo.';
    END IF;
    v_new_status := 'suspended';
    v_new_source := 'addon';
    v_new_ends_at := v_now;
    v_new_config := v_prev_config;
    v_new_limits := v_prev_limits;
    v_mode := coalesce(v_prev_config->>'mode', 'demo');

  ELSIF v_action = 'reactivate' THEN
    IF v_entitlement_id IS NULL OR v_prev_status IS DISTINCT FROM 'suspended' THEN
      RAISE EXCEPTION USING ERRCODE = '22023',
        MESSAGE = 'Solo se puede reactivar un asistente suspendido.';
    END IF;
    v_mode := coalesce(v_prev_config->>'mode', 'demo');
    IF v_mode = 'contracted' THEN
      v_new_status := 'active';
      v_new_ends_at := NULL;
    ELSE
      v_new_status := 'trial';
      v_new_ends_at := coalesce(p_ends_at, v_now + interval '30 days');
      IF v_new_ends_at <= v_now THEN
        RAISE EXCEPTION USING ERRCODE = '22023',
          MESSAGE = 'La reactivación demo requiere vencimiento futuro.';
      END IF;
    END IF;
    v_new_source := 'addon';
    v_new_config := v_prev_config;
    v_new_limits := v_prev_limits;

  ELSIF v_action = 'cancel' THEN
    IF v_entitlement_id IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '22023',
        MESSAGE = 'No hay entitlement de asistente que cancelar.';
    END IF;
    IF v_prev_status = 'cancelled' THEN
      RAISE EXCEPTION USING ERRCODE = '22023',
        MESSAGE = 'El asistente ya está cancelado.';
    END IF;
    v_new_status := 'cancelled';
    v_new_source := 'addon';
    v_new_ends_at := v_now;
    v_new_config := v_prev_config;
    v_new_limits := v_prev_limits;
    v_mode := coalesce(v_prev_config->>'mode', 'demo');

  ELSE
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Acción de asistente no reconocida.';
  END IF;

  IF v_entitlement_id IS NULL THEN
    INSERT INTO public.pharmacy_entitlements (
      pharmacy_id, module_id, status, source, limits, config,
      starts_at, ends_at, created_by, updated_by
    ) VALUES (
      p_pharmacy_id, v_module_id, v_new_status, v_new_source,
      v_new_limits, v_new_config, v_now, v_new_ends_at, v_uid, v_uid
    )
    RETURNING id INTO v_entitlement_id;
  ELSE
    UPDATE public.pharmacy_entitlements pe
    SET
      status = v_new_status,
      source = v_new_source,
      limits = v_new_limits,
      config = v_new_config,
      ends_at = CASE
        WHEN v_action = 'update_limits' THEN pe.ends_at
        ELSE v_new_ends_at
      END,
      updated_by = v_uid,
      updated_at = v_now
    WHERE pe.id = v_entitlement_id;
  END IF;

  -- Asegura fila de settings (no inventa FAQs comerciales)
  INSERT INTO public.pharmacy_assistant_settings (pharmacy_id, updated_by)
  VALUES (p_pharmacy_id, v_uid)
  ON CONFLICT (pharmacy_id) DO NOTHING;

  IF v_action IN ('activate_contracted', 'update_limits')
     AND p_pharmacist_consult_enabled IS NOT NULL THEN
    UPDATE public.pharmacy_assistant_settings s
    SET
      pharmacist_consult_enabled = CASE
        WHEN coalesce((SELECT config->>'mode' FROM public.pharmacy_entitlements WHERE id = v_entitlement_id), '') = 'contracted'
          THEN p_pharmacist_consult_enabled
        ELSE false
      END,
      updated_by = v_uid,
      updated_at = v_now
    WHERE s.pharmacy_id = p_pharmacy_id;
  END IF;

  IF v_action = 'activate_demo' THEN
    UPDATE public.pharmacy_assistant_settings s
    SET pharmacist_consult_enabled = false, updated_by = v_uid, updated_at = v_now
    WHERE s.pharmacy_id = p_pharmacy_id;
  END IF;

  -- Firma real: ff_write_audit_log(p_action, p_pharmacy_id uuid, p_entity_type, p_entity_id, p_metadata, ...)
  PERFORM public.ff_write_audit_log(
    'pharmacy.assistant_entitlement.' || v_action,
    p_pharmacy_id,
    'pharmacy_entitlement',
    v_entitlement_id::text,
    jsonb_build_object(
      'pharmacy_id', p_pharmacy_id,
      'mode', v_mode,
      'status', v_new_status,
      'limits', v_new_limits,
      'reason', v_reason
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'status', v_new_status,
    'mode', v_mode,
    'ends_at', (
      SELECT ends_at FROM public.pharmacy_entitlements WHERE id = v_entitlement_id
    ),
    'limits', v_new_limits,
    'module_active_now', public.ff_pharmacy_has_module(p_pharmacy_id, 'assistant_ai')
  );
END;
$function$

