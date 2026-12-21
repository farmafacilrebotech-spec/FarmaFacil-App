-- =============================================================================
-- 160_trial_activate_ai_consult_flag_v1.sql
-- El piloto IA personalizado no podía arrancar: activate es SECURITY INVOKER
-- y llamaba al helper interno ff_sync_pharmacy_assistant_consult_flag_v1,
-- cuyo EXECUTE está reservado al propietario.
-- Esta migración conserva INVOKER, RLS y los permisos de SuperAdmin.
-- No concede EXECUTE del helper a anon, authenticated ni PUBLIC.
-- Independiente de Cartera, Maestro CIMA y de las migraciones 158/159 de pedidos.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.ff_commercial_trial_activate_v1(
  p_pharmacy_id uuid,
  p_trial_plan_sku text
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_now timestamptz := pg_catalog.now();
  v_end timestamptz;
  v_ph public.pharmacies%ROWTYPE;
  v_trial public.pharmacy_commercial_trials%ROWTYPE;
  v_sub_id uuid;
  v_assistant jsonb := NULL;
  v_ready jsonb;
  v_sku text := lower(btrim(coalesce(p_trial_plan_sku, '')));
  v_effects jsonb;
  v_plan_id uuid;
  v_tech_key text;
  v_mode text;
  v_attach jsonb := NULL;
  v_assistant_module_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.ff_has_platform_permission('platform.commercial_trials.manage') THEN
    RAISE EXCEPTION 'forbidden_commercial_trials' USING ERRCODE = '42501';
  END IF;
  IF NOT public.ff_has_platform_permission('platform.subscriptions.manage') THEN
    RAISE EXCEPTION 'forbidden_subscriptions_manage' USING ERRCODE = '42501';
  END IF;
  IF NOT public.ff_has_platform_permission('platform.pharmacies.write') THEN
    RAISE EXCEPTION 'forbidden_pharmacies_write' USING ERRCODE = '42501';
  END IF;
  IF NOT public.ff_has_platform_permission('platform.entitlements.manage') THEN
    RAISE EXCEPTION 'forbidden_entitlements_manage' USING ERRCODE = '42501';
  END IF;

  IF v_sku NOT IN ('general', 'personalized', 'ai_personalized') THEN
    RAISE EXCEPTION 'commercial_trial_invalid_plan'
      USING ERRCODE = '23514',
            MESSAGE = 'Plan de piloto inválido. Use general, personalized o ai_personalized.';
  END IF;

  v_effects := public.ff_commercial_sku_effects_v1(v_sku);
  v_tech_key := v_effects->>'technical_plan_key';
  v_mode := v_effects->>'catalog_mode';

  SELECT id INTO v_plan_id
  FROM public.plans
  WHERE key = v_tech_key AND is_active = true;
  IF v_plan_id IS NULL THEN
    RAISE EXCEPTION 'technical_plan_missing: %', v_tech_key USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_ph FROM public.pharmacies WHERE id = p_pharmacy_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'pharmacy_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_trial
  FROM public.pharmacy_commercial_trials t
  WHERE t.pharmacy_id = p_pharmacy_id
    AND t.status = ANY (ARRAY['ready', 'active', 'extended'])
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'commercial_trial_not_ready' USING ERRCODE = 'P0002';
  END IF;

  IF v_trial.status IN ('active', 'extended') THEN
    RETURN jsonb_build_object(
      'status', 'ok',
      'idempotent', true,
      'trial_id', v_trial.id,
      'trial_status', v_trial.status,
      'trial_plan_sku', v_trial.trial_plan_sku,
      'ends_at', v_trial.ends_at,
      'subscription_id', v_trial.subscription_id
    );
  END IF;

  -- Perfil entitlements del plan elegido (sin plaza promo)
  UPDATE public.pharmacies
  SET plan_id = v_plan_id, updated_by = v_uid
  WHERE id = p_pharmacy_id;

  UPDATE public.pharmacy_entitlements pe
  SET status = 'cancelled', ends_at = v_now, updated_by = v_uid
  WHERE pe.pharmacy_id = p_pharmacy_id
    AND pe.source = 'plan'
    AND pe.status IS DISTINCT FROM 'cancelled'
    AND NOT EXISTS (
      SELECT 1
      FROM public.plan_modules pm
      INNER JOIN public.modules m ON m.id = pm.module_id
      WHERE pm.plan_id = v_plan_id
        AND pm.module_id = pe.module_id
        AND m.is_active = true
    );

  INSERT INTO public.pharmacy_entitlements (
    pharmacy_id, module_id, status, source, source_plan_id,
    limits, config, starts_at, ends_at, created_by, updated_by
  )
  SELECT
    p_pharmacy_id, pm.module_id, 'active', 'plan', v_plan_id,
    COALESCE(pm.default_limits, '{}'::jsonb), '{}'::jsonb,
    v_now, NULL, v_uid, v_uid
  FROM public.plan_modules pm
  INNER JOIN public.modules m ON m.id = pm.module_id
  WHERE pm.plan_id = v_plan_id
    AND m.is_active = true
  ON CONFLICT (pharmacy_id, module_id) DO UPDATE
  SET
    status = 'active',
    source_plan_id = EXCLUDED.source_plan_id,
    limits = EXCLUDED.limits,
    ends_at = NULL,
    updated_by = EXCLUDED.updated_by
  WHERE public.pharmacy_entitlements.source = 'plan';

  PERFORM public.ff_set_pharmacy_catalog_mode_v1(p_pharmacy_id, coalesce(v_mode, 'generic'));
  IF coalesce((v_effects->>'attach_master')::boolean, false) THEN
    v_attach := public.ff_attach_master_catalog_v1(p_pharmacy_id);
  END IF;

  v_ready := public.ff_commercial_trial_readiness_v1(p_pharmacy_id);
  IF coalesce((v_ready->>'ready')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'commercial_trial_not_ready_checklist'
      USING ERRCODE = '23514',
            MESSAGE = 'Faltan condiciones obligatorias para activar el piloto.',
            DETAIL = v_ready::text;
  END IF;

  v_end := v_now + interval '15 days';

  IF v_sku = 'ai_personalized' OR v_effects->>'assistant_action' IN ('activate_demo', 'activate_contracted') THEN
    v_assistant := public.ff_set_pharmacy_assistant_entitlement_v1(
      p_pharmacy_id,
      'activate_demo',
      50,
      v_end,
      false,
      'commercial_trial_activate_with_plan_v1'
    );
    IF coalesce((v_assistant->>'ok')::boolean, false) IS NOT TRUE THEN
      RAISE EXCEPTION 'commercial_trial_assistant_demo_failed'
        USING ERRCODE = 'P0001',
              MESSAGE = 'No se pudo habilitar el asistente del piloto.',
              DETAIL = coalesce(v_assistant::text, 'null');
    END IF;
  END IF;

  INSERT INTO public.subscriptions (
    pharmacy_id, plan_id, status, provider,
    trial_start, trial_end, current_period_start, current_period_end,
    created_by, updated_by
  ) VALUES (
    p_pharmacy_id, v_plan_id, 'trialing', 'manual',
    v_now, v_end, v_now, v_end, v_uid, v_uid
  )
  RETURNING id INTO v_sub_id;

  UPDATE public.pharmacies
  SET status = 'active', plan_id = v_plan_id, updated_by = v_uid
  WHERE id = p_pharmacy_id;

  UPDATE public.pharmacy_commercial_trials
  SET
    status = 'active',
    trial_plan_sku = v_sku,
    activated_at = v_now,
    original_ends_at = v_end,
    ends_at = v_end,
    subscription_id = v_sub_id,
    updated_by = v_uid
  WHERE id = v_trial.id
  RETURNING * INTO v_trial;

  PERFORM public.ff_write_audit_log(
    'commercial.trial.activate', p_pharmacy_id, 'pharmacy_commercial_trial',
    v_trial.id::text,
    jsonb_build_object(
      'subscription_id', v_sub_id,
      'ends_at', v_end,
      'trial_plan_sku', v_sku,
      'technical_plan_key', v_tech_key,
      'assistant', v_assistant,
      'master_catalog_attach', v_attach,
      'launch_seat', 'untouched'
    ),
    NULL, NULL
  );

  -- El helper interno sigue reservado al propietario. SuperAdmin ya acreditado
  -- actualiza el flag con RLS (platform.entitlements.manage).
  IF v_sku = 'ai_personalized' THEN
    SELECT m.id INTO v_assistant_module_id
    FROM public.modules m
    WHERE m.key = 'assistant_ai'
    LIMIT 1;

    IF v_assistant_module_id IS NOT NULL THEN
      UPDATE public.pharmacy_entitlements pe
      SET
        config = coalesce(pe.config, '{}'::jsonb) || jsonb_build_object(
          'pharmacist_consult_enabled', true
        ),
        updated_at = v_now,
        updated_by = v_uid
      WHERE pe.pharmacy_id = p_pharmacy_id
        AND pe.module_id = v_assistant_module_id;

      INSERT INTO public.pharmacy_assistant_settings (pharmacy_id, updated_by)
      VALUES (p_pharmacy_id, v_uid)
      ON CONFLICT (pharmacy_id) DO NOTHING;

      UPDATE public.pharmacy_assistant_settings s
      SET
        pharmacist_consult_enabled = true,
        updated_by = v_uid,
        updated_at = v_now
      WHERE s.pharmacy_id = p_pharmacy_id;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'status', 'ok',
    'idempotent', false,
    'trial_id', v_trial.id,
    'trial_status', 'active',
    'trial_plan_sku', v_sku,
    'subscription_id', v_sub_id,
    'activated_at', v_now,
    'ends_at', v_end,
    'assistant', v_assistant
  );
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'pharmacy_has_current_subscription'
      USING ERRCODE = '23505',
            MESSAGE = 'Conflicto de concurrencia: ya existe suscripción corriente.';
END;
$function$;

COMMENT ON FUNCTION public.ff_commercial_trial_activate_v1(uuid, text) IS
  '160: activa piloto 15d. En ai_personalized habilita consultas al farmacéutico sin EXECUTE del helper interno.';

REVOKE ALL ON FUNCTION public.ff_commercial_trial_activate_v1(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_commercial_trial_activate_v1(uuid, text) TO authenticated;

-- El helper interno no es una RPC de aplicación.
REVOKE ALL ON FUNCTION public.ff_sync_pharmacy_assistant_consult_flag_v1(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ff_sync_pharmacy_assistant_consult_flag_v1(uuid, boolean) FROM anon, authenticated, service_role;
