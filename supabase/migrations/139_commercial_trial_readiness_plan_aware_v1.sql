-- =============================================================================
-- 139_commercial_trial_readiness_plan_aware_v1.sql
-- Readiness de piloto adaptado al plan en prueba / catalog_mode:
--   - general  → exige catálogo genérico (≥100)
--   - personalized / ai_personalized → exige catálogo propio (≥1 activo)
--     y NO exige 100 genéricos
--   - ai_personalized → asistente bloqueante; en G/P es informativo
-- Conserva gates de seguridad: OWNER activo, QR, trial ready, orders,
-- sin suscripción corriente, sin kiosk, sin assistant contracted.
-- STAGING only. NO APLICAR en producción sin autorización.
-- =============================================================================

DO $guard$
BEGIN
  IF lower(COALESCE(current_setting('app.ff_environment', true), '')) = 'production' THEN
    RAISE EXCEPTION '139: migración solo para STAGING (app.ff_environment=production).';
  END IF;
END
$guard$;

CREATE OR REPLACE FUNCTION public.ff_pharmacy_own_catalog_active_count(p_pharmacy_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
  SELECT count(*)::integer
  FROM public.pharmacy_products pp
  WHERE pp.pharmacy_id = p_pharmacy_id
    AND pp.is_active = true
    AND NOT (
      (pp.source = 'generic' AND pp.source_ref LIKE 'ff_master_v1:FF-GEN-%')
      OR (pp.source = 'demo' AND pp.source_ref LIKE 'farmafacil_demo_v1:%')
    );
$$;

COMMENT ON FUNCTION public.ff_pharmacy_own_catalog_active_count(uuid) IS
  '139: productos activos propios (excluye maestro genérico y demo legacy).';

REVOKE ALL ON FUNCTION public.ff_pharmacy_own_catalog_active_count(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_pharmacy_own_catalog_active_count(uuid)
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.ff_commercial_trial_readiness_v1(
  p_pharmacy_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_ph public.pharmacies%ROWTYPE;
  v_trial public.pharmacy_commercial_trials%ROWTYPE;
  v_checks jsonb := '[]'::jsonb;
  v_ok boolean := true;
  v_ep_ok boolean;
  v_owner_ok boolean;
  v_generic_count integer;
  v_own_count integer;
  v_orders_ok boolean;
  v_assistant_module_ok boolean;
  v_assistant_settings_ok boolean;
  v_min_generic integer := public.ff_commercial_pilot_min_demo_products();
  v_min_own integer := 1;
  v_catalog_mode text;
  v_trial_sku text;
  v_expect_own boolean;
  v_require_assistant boolean;
BEGIN
  SELECT * INTO v_ph FROM public.pharmacies WHERE id = p_pharmacy_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ready', false,
      'checks', jsonb_build_array(
        jsonb_build_object(
          'key', 'pharmacy',
          'ok', false,
          'severity', 'blocking',
          'detail', 'not_found'
        )
      )
    );
  END IF;

  v_catalog_mode := public.ff_pharmacy_catalog_mode(p_pharmacy_id);

  v_checks := v_checks || jsonb_build_array(
    jsonb_build_object(
      'key', 'pharmacy_status',
      'ok', v_ph.status = 'pending_setup',
      'severity', 'blocking',
      'detail', v_ph.status,
      'required', 'pending_setup'
    )
  );
  IF v_ph.status IS DISTINCT FROM 'pending_setup' THEN
    v_ok := false;
  END IF;

  SELECT * INTO v_trial
  FROM public.pharmacy_commercial_trials t
  WHERE t.pharmacy_id = p_pharmacy_id
    AND t.status = ANY (ARRAY['draft', 'ready', 'active', 'extended'])
  ORDER BY t.created_at DESC
  LIMIT 1;

  v_trial_sku := CASE
    WHEN FOUND THEN lower(btrim(coalesce(v_trial.trial_plan_sku, '')))
    ELSE ''
  END;

  v_checks := v_checks || jsonb_build_array(
    jsonb_build_object(
      'key', 'trial_ready',
      'ok', FOUND AND v_trial.status = 'ready',
      'severity', 'blocking',
      'detail', CASE WHEN FOUND THEN v_trial.status ELSE 'missing' END
    )
  );
  IF NOT (FOUND AND v_trial.status = 'ready') THEN
    v_ok := false;
  END IF;

  -- Plan en prueba manda; si aún no hay SKU, usa catalog_mode.
  IF v_trial_sku IN ('personalized', 'ai_personalized') THEN
    v_expect_own := true;
  ELSIF v_trial_sku = 'general' THEN
    v_expect_own := false;
  ELSE
    v_expect_own := (v_catalog_mode = 'own');
  END IF;
  v_require_assistant := (v_trial_sku = 'ai_personalized');

  v_checks := v_checks || jsonb_build_array(
    jsonb_build_object(
      'key', 'trial_plan',
      'ok', v_trial_sku IN ('general', 'personalized', 'ai_personalized'),
      'severity', 'blocking',
      'detail', CASE
        WHEN v_trial_sku = '' THEN 'missing'
        ELSE v_trial_sku
      END,
      'catalog_mode', v_catalog_mode,
      'expect_own', v_expect_own
    )
  );
  IF v_trial_sku NOT IN ('general', 'personalized', 'ai_personalized') THEN
    v_ok := false;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.public_entrypoints pe
    WHERE pe.pharmacy_id = p_pharmacy_id
      AND pe.purpose = 'pharmacy_home'
      AND pe.is_active = true
      AND pe.public_id IS NOT NULL
  ) INTO v_ep_ok;

  v_checks := v_checks || jsonb_build_array(
    jsonb_build_object(
      'key', 'qr_entrypoint',
      'ok', v_ep_ok,
      'severity', 'blocking'
    )
  );
  IF NOT v_ep_ok THEN v_ok := false; END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.pharmacy_memberships pm
    INNER JOIN public.roles r ON r.id = pm.role_id
    WHERE pm.pharmacy_id = p_pharmacy_id
      AND r.key = 'PHARMACY_OWNER'
      AND pm.status = 'active'
  ) INTO v_owner_ok;

  v_checks := v_checks || jsonb_build_array(
    jsonb_build_object(
      'key', 'owner_active',
      'ok', v_owner_ok,
      'severity', 'blocking',
      'detail', 'Requiere titular con acceso activo'
    )
  );
  IF NOT v_owner_ok THEN v_ok := false; END IF;

  v_generic_count := public.ff_pharmacy_generic_catalog_active_count(p_pharmacy_id);
  v_own_count := public.ff_pharmacy_own_catalog_active_count(p_pharmacy_id);

  IF v_expect_own THEN
    v_checks := v_checks || jsonb_build_array(
      jsonb_build_object(
        'key', 'own_catalog',
        'ok', v_own_count >= v_min_own,
        'severity', 'blocking',
        'detail', format('%s/%s productos propios activos', v_own_count, v_min_own),
        'count', v_own_count,
        'required_count', v_min_own
      ),
      jsonb_build_object(
        'key', 'generic_catalog',
        'ok', true,
        'severity', 'na',
        'detail', format(
          'No aplica con catálogo propio (%s genéricos presentes; no exigidos)',
          v_generic_count
        ),
        'count', v_generic_count,
        'required_count', 0
      )
    );
    IF v_own_count < v_min_own THEN
      v_ok := false;
    END IF;
    IF v_own_count > 0 AND v_own_count < 10 THEN
      v_checks := v_checks || jsonb_build_array(
        jsonb_build_object(
          'key', 'own_catalog_size_hint',
          'ok', false,
          'severity', 'recommendation',
          'detail', format(
            'Solo %s productos propios. Se recomienda ampliar el catálogo antes del piloto.',
            v_own_count
          )
        )
      );
    END IF;
  ELSE
    v_checks := v_checks || jsonb_build_array(
      jsonb_build_object(
        'key', 'generic_catalog',
        'ok', v_generic_count >= v_min_generic,
        'severity', 'blocking',
        'detail', format(
          '%s/%s productos genéricos activos',
          v_generic_count,
          v_min_generic
        ),
        'count', v_generic_count,
        'required_count', v_min_generic
      ),
      jsonb_build_object(
        'key', 'own_catalog',
        'ok', true,
        'severity', 'na',
        'detail', 'No aplica con plan General (catálogo genérico FarmaFácil)',
        'count', v_own_count,
        'required_count', 0
      )
    );
    IF v_generic_count < v_min_generic THEN
      v_ok := false;
    END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.pharmacy_entitlements pe
    INNER JOIN public.modules m ON m.id = pe.module_id
    WHERE pe.pharmacy_id = p_pharmacy_id
      AND m.key = 'orders'
      AND m.is_active = true
      AND pe.status = 'active'
  ) INTO v_orders_ok;

  v_checks := v_checks || jsonb_build_array(
    jsonb_build_object(
      'key', 'orders_entitlement',
      'ok', v_orders_ok,
      'severity', 'blocking'
    )
  );
  IF NOT v_orders_ok THEN v_ok := false; END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.modules m
    WHERE m.key = 'assistant_ai' AND m.is_active = true
  ) INTO v_assistant_module_ok;

  SELECT EXISTS (
    SELECT 1 FROM public.pharmacy_assistant_settings s
    WHERE s.pharmacy_id = p_pharmacy_id
  ) INTO v_assistant_settings_ok;

  IF v_require_assistant THEN
    v_checks := v_checks || jsonb_build_array(
      jsonb_build_object(
        'key', 'assistant_module',
        'ok', v_assistant_module_ok,
        'severity', 'blocking'
      ),
      jsonb_build_object(
        'key', 'assistant_settings_prepared',
        'ok', v_assistant_settings_ok,
        'severity', 'blocking',
        'detail', 'Configuración del asistente preparada para el plan IA'
      )
    );
    IF NOT v_assistant_module_ok OR NOT v_assistant_settings_ok THEN
      v_ok := false;
    END IF;
  ELSE
    v_checks := v_checks || jsonb_build_array(
      jsonb_build_object(
        'key', 'assistant_module',
        'ok', v_assistant_module_ok,
        'severity', 'na',
        'detail', 'No bloquea en plan General / Personalizado'
      ),
      jsonb_build_object(
        'key', 'assistant_settings_prepared',
        'ok', v_assistant_settings_ok,
        'severity', CASE
          WHEN v_assistant_settings_ok THEN 'na'
          ELSE 'recommendation'
        END,
        'detail', CASE
          WHEN v_assistant_settings_ok THEN 'Preparada (opcional en este plan)'
          ELSE 'Opcional: puedes preparar el asistente más adelante'
        END
      )
    );
  END IF;

  v_checks := v_checks || jsonb_build_array(
    jsonb_build_object(
      'key', 'no_current_subscription',
      'ok', NOT public.ff_pharmacy_has_current_subscription(p_pharmacy_id),
      'severity', 'blocking'
    ),
    jsonb_build_object(
      'key', 'no_kiosk_entitlement',
      'ok', NOT EXISTS (
        SELECT 1
        FROM public.pharmacy_entitlements pe
        INNER JOIN public.modules m ON m.id = pe.module_id
        WHERE pe.pharmacy_id = p_pharmacy_id
          AND m.key = 'kiosk'
          AND pe.status IN ('active', 'trial')
      ),
      'severity', 'blocking'
    ),
    jsonb_build_object(
      'key', 'no_assistant_contracted',
      'ok', NOT EXISTS (
        SELECT 1
        FROM public.pharmacy_entitlements pe
        INNER JOIN public.modules m ON m.id = pe.module_id
        WHERE pe.pharmacy_id = p_pharmacy_id
          AND m.key = 'assistant_ai'
          AND pe.status IN ('active', 'trial')
          AND coalesce(pe.config->>'mode', '') = 'contracted'
      ),
      'severity', 'blocking'
    )
  );

  IF public.ff_pharmacy_has_current_subscription(p_pharmacy_id) THEN
    v_ok := false;
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.pharmacy_entitlements pe
    INNER JOIN public.modules m ON m.id = pe.module_id
    WHERE pe.pharmacy_id = p_pharmacy_id
      AND m.key = 'kiosk'
      AND pe.status IN ('active', 'trial')
  ) THEN
    v_ok := false;
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.pharmacy_entitlements pe
    INNER JOIN public.modules m ON m.id = pe.module_id
    WHERE pe.pharmacy_id = p_pharmacy_id
      AND m.key = 'assistant_ai'
      AND pe.status IN ('active', 'trial')
      AND coalesce(pe.config->>'mode', '') = 'contracted'
  ) THEN
    v_ok := false;
  END IF;

  RETURN jsonb_build_object(
    'ready', v_ok,
    'pharmacy_id', p_pharmacy_id,
    'trial_plan_sku', NULLIF(v_trial_sku, ''),
    'catalog_mode', v_catalog_mode,
    'expect_own', v_expect_own,
    'min_demo_products', v_min_generic,
    'min_generic_products', v_min_generic,
    'min_own_products', v_min_own,
    'checks', v_checks
  );
END;
$$;

COMMENT ON FUNCTION public.ff_commercial_trial_readiness_v1(uuid) IS
  '139: checklist piloto plan-aware (generic vs own + asistente IA). SECURITY INVOKER.';

REVOKE ALL ON FUNCTION public.ff_commercial_trial_readiness_v1(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_commercial_trial_readiness_v1(uuid) TO authenticated;
