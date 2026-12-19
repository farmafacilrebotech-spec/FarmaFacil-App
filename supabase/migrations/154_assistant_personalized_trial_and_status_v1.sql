-- =============================================================================
-- 154_assistant_personalized_trial_and_status_v1.sql
-- Prueba del plan Asistente IA personalizado: funciones reales durante la
-- vigencia, sin convertirla en contratación (no usa activate_contracted).
-- Distingue piloto vencido. No modifica fechas, cupos, pagos ni filas
-- existentes de entitlements. El runtime interpreta el piloto ai_personalized
-- vigente; al vencer o cancelarse deja de conceder acceso.
-- Un piloto personalizado vencido o cancelado no vuelve a demo ni consume
-- OpenAI, salvo entitlement contratado válido e independiente.
-- Aplicación inicial en STAGING. Producción autorizada el 19/12/2026
-- junto con el bloque A, sin reescribir entitlements ni fechas.
-- Independiente de 155 (búsqueda de catálogo). 155 ya está aplicada en STAGING.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.ff_assistant_effective_mode_v1(
  p_pharmacy_id uuid,
  p_status text,
  p_ends_at timestamptz,
  p_config jsonb
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_mode text := coalesce(nullif(p_config->>'mode', ''), 'demo');
BEGIN
  IF v_mode = 'contracted' AND p_status = 'active' THEN
    RETURN 'contracted';
  END IF;

  IF p_status = 'trial'
     AND (p_ends_at IS NULL OR p_ends_at > now())
     AND EXISTS (
       SELECT 1
       FROM public.pharmacy_commercial_trials t
       WHERE t.pharmacy_id = p_pharmacy_id
         AND t.trial_plan_sku = 'ai_personalized'
         AND t.status = ANY (ARRAY['active', 'extended'])
         AND (t.ends_at IS NULL OR t.ends_at > now())
     ) THEN
    RETURN 'trial_personalized';
  END IF;

  RETURN 'demo';
END;
$$;

REVOKE ALL ON FUNCTION public.ff_assistant_effective_mode_v1(uuid, text, timestamptz, jsonb) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.ff_assistant_personalized_trial_exhausted_v1(
  p_pharmacy_id uuid,
  p_ent_status text,
  p_config jsonb
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_mode text := coalesce(nullif(p_config->>'mode', ''), 'demo');
BEGIN
  IF v_mode = 'contracted' AND p_ent_status = 'active' THEN
    RETURN false;
  END IF;

  IF p_ent_status IS DISTINCT FROM 'trial' THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.pharmacy_commercial_trials t
    WHERE t.pharmacy_id = p_pharmacy_id
      AND t.trial_plan_sku = 'ai_personalized'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM public.pharmacy_commercial_trials t
    WHERE t.pharmacy_id = p_pharmacy_id
      AND t.trial_plan_sku = 'ai_personalized'
      AND t.status = ANY (ARRAY['active', 'extended'])
      AND (t.ends_at IS NULL OR t.ends_at > now())
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ff_assistant_personalized_trial_exhausted_v1(uuid, text, jsonb) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.ff_customer_assistant_runtime_status_v1(
  p_public_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_res record;
  v_ent record;
  v_settings public.pharmacy_assistant_settings%ROWTYPE;
  v_mode text;
  v_limit integer;
  v_period text := to_char(timezone('utc', now()), 'YYYY-MM');
  v_usage public.pharmacy_assistant_usage_monthly%ROWTYPE;
  v_personalized boolean;
BEGIN
  SELECT * INTO v_res FROM public.ff_customer_assistant_resolve_public_(p_public_id);
  IF v_res.out_status IS DISTINCT FROM 'ok' THEN
    RETURN jsonb_build_object('status', v_res.out_status);
  END IF;

  SELECT pe.status, pe.ends_at, pe.limits, pe.config
  INTO v_ent
  FROM public.pharmacy_entitlements pe
  INNER JOIN public.modules m ON m.id = pe.module_id
  WHERE pe.pharmacy_id = v_res.out_pharmacy_id
    AND m.key = 'assistant_ai'
  LIMIT 1;

  IF v_ent.status IS NULL THEN
    RETURN jsonb_build_object(
      'status', 'module_disabled',
      'pharmacy_id', v_res.out_pharmacy_id
    );
  END IF;

  IF v_ent.status NOT IN ('active', 'trial')
     OR (v_ent.ends_at IS NOT NULL AND v_ent.ends_at <= now())
     OR NOT public.ff_pharmacy_has_module(v_res.out_pharmacy_id, 'assistant_ai') THEN
    RETURN jsonb_build_object(
      'status', CASE
        WHEN v_ent.status IN ('trial', 'expired')
          OR (v_ent.ends_at IS NOT NULL AND v_ent.ends_at <= now())
        THEN 'trial_expired'
        ELSE 'module_disabled'
      END,
      'pharmacy_id', v_res.out_pharmacy_id
    );
  END IF;

  IF public.ff_assistant_personalized_trial_exhausted_v1(
    v_res.out_pharmacy_id, v_ent.status, v_ent.config
  ) THEN
    RETURN jsonb_build_object(
      'status', 'trial_expired',
      'pharmacy_id', v_res.out_pharmacy_id
    );
  END IF;

  v_mode := public.ff_assistant_effective_mode_v1(
    v_res.out_pharmacy_id, v_ent.status, v_ent.ends_at, v_ent.config
  );
  v_personalized := v_mode IN ('contracted', 'trial_personalized');

  v_limit := coalesce(nullif(v_ent.limits->>'monthly_request_limit', '')::integer, 50);
  IF v_limit < 1 THEN v_limit := 50; END IF;

  SELECT * INTO v_usage
  FROM public.pharmacy_assistant_usage_monthly u
  WHERE u.pharmacy_id = v_res.out_pharmacy_id AND u.period_ym = v_period;

  SELECT * INTO v_settings
  FROM public.pharmacy_assistant_settings s
  WHERE s.pharmacy_id = v_res.out_pharmacy_id;

  RETURN jsonb_build_object(
    'status', 'ok',
    'pharmacy_id', v_res.out_pharmacy_id,
    'pharmacy_name', v_res.out_pharmacy_name,
    'device_id', 'customer_portal',
    'mode', v_mode,
    'catalog_access', v_personalized,
    'pharmacist_consult_enabled',
      CASE
        WHEN v_mode = 'trial_personalized' THEN coalesce(
          v_settings.pharmacist_consult_enabled,
          (v_ent.config->>'pharmacist_consult_enabled')::boolean,
          false
        )
        WHEN v_personalized THEN coalesce(
          (v_ent.config->>'pharmacist_consult_enabled')::boolean,
          coalesce(v_settings.pharmacist_consult_enabled, false)
        )
        ELSE false
      END,
    'monthly_request_limit', v_limit,
    'request_count', coalesce(v_usage.request_count, 0),
    'period_ym', v_period,
    'settings', CASE
      WHEN NOT v_personalized THEN jsonb_build_object(
        'assistant_name', 'Asistente FarmaFácil (demo)',
        'welcome_message', '',
        'custom_instructions', '',
        'faqs', '[]'::jsonb,
        'services_info', '',
        'hours_info', ''
      )
      WHEN v_settings.pharmacy_id IS NULL THEN jsonb_build_object(
        'assistant_name', 'Asistente FarmaFácil',
        'welcome_message', '',
        'custom_instructions', '',
        'faqs', '[]'::jsonb,
        'services_info', '',
        'hours_info', ''
      )
      ELSE jsonb_build_object(
        'assistant_name', v_settings.assistant_name,
        'welcome_message', v_settings.welcome_message,
        'custom_instructions', v_settings.custom_instructions,
        'faqs', v_settings.faqs,
        'services_info', v_settings.services_info,
        'hours_info', v_settings.hours_info
      )
    END
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.ff_customer_assistant_begin_turn_v1(
  p_public_id text,
  p_channel text DEFAULT 'customer_portal'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_channel text := lower(btrim(coalesce(p_channel, 'customer_portal')));
  v_res record;
  v_ent record;
  v_settings public.pharmacy_assistant_settings%ROWTYPE;
  v_mode text;
  v_limit integer;
  v_period text := to_char(timezone('utc', now()), 'YYYY-MM');
  v_usage public.pharmacy_assistant_usage_monthly%ROWTYPE;
  v_status jsonb;
  v_personalized boolean;
BEGIN
  IF v_channel IS DISTINCT FROM 'customer_portal' THEN
    RETURN jsonb_build_object('status', 'invalid_channel');
  END IF;

  v_status := public.ff_customer_assistant_runtime_status_v1(p_public_id);
  IF (v_status->>'status') IS DISTINCT FROM 'ok' THEN
    RETURN v_status;
  END IF;

  SELECT * INTO v_res FROM public.ff_customer_assistant_resolve_public_(p_public_id);

  SELECT pe.status, pe.ends_at, pe.limits, pe.config
  INTO v_ent
  FROM public.pharmacy_entitlements pe
  INNER JOIN public.modules m ON m.id = pe.module_id
  WHERE pe.pharmacy_id = v_res.out_pharmacy_id
    AND m.key = 'assistant_ai'
  LIMIT 1;

  IF public.ff_assistant_personalized_trial_exhausted_v1(
    v_res.out_pharmacy_id, v_ent.status, v_ent.config
  ) THEN
    RETURN jsonb_build_object(
      'status', 'trial_expired',
      'pharmacy_id', v_res.out_pharmacy_id
    );
  END IF;

  v_mode := public.ff_assistant_effective_mode_v1(
    v_res.out_pharmacy_id, v_ent.status, v_ent.ends_at, v_ent.config
  );
  v_personalized := v_mode IN ('contracted', 'trial_personalized');
  v_limit := coalesce(nullif(v_ent.limits->>'monthly_request_limit', '')::integer, 50);
  IF v_limit < 1 THEN v_limit := 50; END IF;

  INSERT INTO public.pharmacy_assistant_usage_monthly AS u (
    pharmacy_id, period_ym, request_count, prompt_tokens, completion_tokens, estimated_cost_cents
  ) VALUES (
    v_res.out_pharmacy_id, v_period, 0, 0, 0, 0
  )
  ON CONFLICT (pharmacy_id, period_ym) DO NOTHING;

  SELECT * INTO v_usage
  FROM public.pharmacy_assistant_usage_monthly u
  WHERE u.pharmacy_id = v_res.out_pharmacy_id AND u.period_ym = v_period
  FOR UPDATE;

  IF v_usage.request_count >= v_limit THEN
    RETURN jsonb_build_object(
      'status', 'limit_exceeded',
      'pharmacy_id', v_res.out_pharmacy_id,
      'mode', v_mode,
      'period_ym', v_period,
      'request_count', v_usage.request_count,
      'monthly_request_limit', v_limit
    );
  END IF;

  UPDATE public.pharmacy_assistant_usage_monthly u
  SET
    request_count = u.request_count + 1,
    requests_customer_portal = u.requests_customer_portal + 1,
    updated_at = now()
  WHERE u.pharmacy_id = v_res.out_pharmacy_id AND u.period_ym = v_period
  RETURNING * INTO v_usage;

  SELECT * INTO v_settings
  FROM public.pharmacy_assistant_settings s
  WHERE s.pharmacy_id = v_res.out_pharmacy_id;

  RETURN jsonb_build_object(
    'status', 'ok',
    'pharmacy_id', v_res.out_pharmacy_id,
    'pharmacy_name', v_res.out_pharmacy_name,
    'device_id', 'customer_portal',
    'mode', v_mode,
    'catalog_access', v_personalized,
    'pharmacist_consult_enabled',
      CASE
        WHEN v_mode = 'trial_personalized' THEN coalesce(
          v_settings.pharmacist_consult_enabled,
          (v_ent.config->>'pharmacist_consult_enabled')::boolean,
          false
        )
        WHEN v_personalized THEN coalesce(
          (v_ent.config->>'pharmacist_consult_enabled')::boolean,
          coalesce(v_settings.pharmacist_consult_enabled, false)
        )
        ELSE false
      END,
    'monthly_request_limit', v_limit,
    'request_count', v_usage.request_count,
    'period_ym', v_period,
    'settings', CASE
      WHEN NOT v_personalized THEN jsonb_build_object(
        'assistant_name', 'Asistente FarmaFácil (demo)',
        'welcome_message', '',
        'custom_instructions', '',
        'faqs', '[]'::jsonb,
        'services_info', '',
        'hours_info', ''
      )
      WHEN v_settings.pharmacy_id IS NULL THEN jsonb_build_object(
        'assistant_name', 'Asistente FarmaFácil',
        'welcome_message', '',
        'custom_instructions', '',
        'faqs', '[]'::jsonb,
        'services_info', '',
        'hours_info', ''
      )
      ELSE jsonb_build_object(
        'assistant_name', v_settings.assistant_name,
        'welcome_message', v_settings.welcome_message,
        'custom_instructions', v_settings.custom_instructions,
        'faqs', v_settings.faqs,
        'services_info', v_settings.services_info,
        'hours_info', v_settings.hours_info
      )
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ff_customer_assistant_runtime_status_v1(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_customer_assistant_runtime_status_v1(text)
  TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.ff_customer_assistant_begin_turn_v1(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_customer_assistant_begin_turn_v1(text, text)
  TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.ff_kiosk_assistant_runtime_status_v1(
  p_credential_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_sess record;
  v_ent record;
  v_settings public.pharmacy_assistant_settings%ROWTYPE;
  v_mode text;
  v_limit integer;
  v_period text := to_char(timezone('utc', now()), 'YYYY-MM');
  v_count integer := 0;
BEGIN
  SELECT * INTO v_sess
  FROM public.ff_kiosk_assistant_resolve_session_(p_credential_hash);

  IF v_sess.out_status = 'commercially_blocked' THEN
    RETURN jsonb_build_object('status', 'commercially_blocked');
  END IF;
  IF v_sess.out_status IS DISTINCT FROM 'ok' THEN
    RETURN jsonb_build_object('status', 'session_invalid');
  END IF;

  SELECT pe.status, pe.ends_at, pe.limits, pe.config
  INTO v_ent
  FROM public.pharmacy_entitlements pe
  INNER JOIN public.modules m ON m.id = pe.module_id
  WHERE pe.pharmacy_id = v_sess.out_pharmacy_id
    AND m.key = 'assistant_ai'
  LIMIT 1;

  IF v_ent.status IS NULL THEN
    RETURN jsonb_build_object(
      'status', 'module_disabled',
      'pharmacy_id', v_sess.out_pharmacy_id
    );
  END IF;

  IF v_ent.status NOT IN ('active', 'trial')
     OR (v_ent.ends_at IS NOT NULL AND v_ent.ends_at <= now())
     OR NOT public.ff_pharmacy_has_module(v_sess.out_pharmacy_id, 'assistant_ai') THEN
    RETURN jsonb_build_object(
      'status', CASE
        WHEN v_ent.status IN ('trial', 'expired')
          OR (v_ent.ends_at IS NOT NULL AND v_ent.ends_at <= now())
        THEN 'trial_expired'
        ELSE 'module_disabled'
      END,
      'pharmacy_id', v_sess.out_pharmacy_id
    );
  END IF;

  IF public.ff_assistant_personalized_trial_exhausted_v1(
    v_sess.out_pharmacy_id, v_ent.status, v_ent.config
  ) THEN
    RETURN jsonb_build_object(
      'status', 'trial_expired',
      'pharmacy_id', v_sess.out_pharmacy_id
    );
  END IF;

  v_mode := public.ff_assistant_effective_mode_v1(
    v_sess.out_pharmacy_id, v_ent.status, v_ent.ends_at, v_ent.config
  );

  v_limit := coalesce(nullif(v_ent.limits->>'monthly_request_limit', '')::integer, 50);
  IF v_limit < 1 THEN
    v_limit := 50;
  END IF;

  SELECT coalesce(u.request_count, 0) INTO v_count
  FROM public.pharmacy_assistant_usage_monthly u
  WHERE u.pharmacy_id = v_sess.out_pharmacy_id AND u.period_ym = v_period;

  v_count := coalesce(v_count, 0);

  IF v_count >= v_limit THEN
    RETURN jsonb_build_object(
      'status', 'limit_exceeded',
      'pharmacy_id', v_sess.out_pharmacy_id,
      'mode', v_mode,
      'period_ym', v_period,
      'request_count', v_count,
      'monthly_request_limit', v_limit
    );
  END IF;

  SELECT * INTO v_settings
  FROM public.pharmacy_assistant_settings s
  WHERE s.pharmacy_id = v_sess.out_pharmacy_id;

  -- DEMO: no exponer configuración privada de la farmacia al kiosko.
  RETURN jsonb_build_object(
    'status', 'ok',
    'pharmacy_id', v_sess.out_pharmacy_id,
    'device_id', v_sess.out_device_id,
    'mode', v_mode,
    'catalog_access', (v_mode IN ('contracted', 'trial_personalized')),
    'pharmacist_consult_enabled',
      CASE
        WHEN v_mode = 'trial_personalized' THEN coalesce(
          v_settings.pharmacist_consult_enabled,
          (v_ent.config->>'pharmacist_consult_enabled')::boolean,
          false
        )
        WHEN v_mode = 'contracted' THEN coalesce(
          (v_ent.config->>'pharmacist_consult_enabled')::boolean,
          coalesce(v_settings.pharmacist_consult_enabled, false)
        )
        ELSE false
      END,
    'monthly_request_limit', v_limit,
    'request_count', v_count,
    'period_ym', v_period,
    'settings', CASE
      WHEN v_mode NOT IN ('contracted', 'trial_personalized') THEN jsonb_build_object(
        'assistant_name', 'Asistente FarmaFácil (demo)',
        'welcome_message', '',
        'custom_instructions', '',
        'faqs', '[]'::jsonb,
        'services_info', '',
        'hours_info', ''
      )
      WHEN v_settings.pharmacy_id IS NULL THEN jsonb_build_object(
        'assistant_name', 'Asistente FarmaFácil',
        'welcome_message', '',
        'custom_instructions', '',
        'faqs', '[]'::jsonb,
        'services_info', '',
        'hours_info', ''
      )
      ELSE jsonb_build_object(
        'assistant_name', v_settings.assistant_name,
        'welcome_message', v_settings.welcome_message,
        'custom_instructions', v_settings.custom_instructions,
        'faqs', v_settings.faqs,
        'services_info', v_settings.services_info,
        'hours_info', v_settings.hours_info
      )
    END
  );
END;
$$;

COMMENT ON FUNCTION public.ff_kiosk_assistant_runtime_status_v1(text) IS
  'Kiosko: estado del módulo assistant_ai + settings. No incrementa consumo. Informa limit_exceeded.';

REVOKE ALL ON FUNCTION public.ff_kiosk_assistant_runtime_status_v1(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_kiosk_assistant_runtime_status_v1(text)
  TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.ff_kiosk_assistant_begin_turn_v1(
  p_credential_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_sess record;
  v_ent record;
  v_settings public.pharmacy_assistant_settings%ROWTYPE;
  v_mode text;
  v_limit integer;
  v_period text := to_char(timezone('utc', now()), 'YYYY-MM');
  v_usage public.pharmacy_assistant_usage_monthly%ROWTYPE;
BEGIN
  SELECT * INTO v_sess
  FROM public.ff_kiosk_assistant_resolve_session_(p_credential_hash);

  IF v_sess.out_status = 'commercially_blocked' THEN
    RETURN jsonb_build_object('status', 'commercially_blocked');
  END IF;
  IF v_sess.out_status IS DISTINCT FROM 'ok' THEN
    RETURN jsonb_build_object('status', 'session_invalid');
  END IF;

  SELECT pe.status, pe.ends_at, pe.limits, pe.config
  INTO v_ent
  FROM public.pharmacy_entitlements pe
  INNER JOIN public.modules m ON m.id = pe.module_id
  WHERE pe.pharmacy_id = v_sess.out_pharmacy_id
    AND m.key = 'assistant_ai'
  LIMIT 1;

  IF v_ent.status IS NULL THEN
    RETURN jsonb_build_object(
      'status', 'module_disabled',
      'pharmacy_id', v_sess.out_pharmacy_id
    );
  END IF;

  IF v_ent.status NOT IN ('active', 'trial')
     OR (v_ent.ends_at IS NOT NULL AND v_ent.ends_at <= now())
     OR NOT public.ff_pharmacy_has_module(v_sess.out_pharmacy_id, 'assistant_ai') THEN
    RETURN jsonb_build_object(
      'status', CASE
        WHEN v_ent.status IN ('trial', 'expired')
          OR (v_ent.ends_at IS NOT NULL AND v_ent.ends_at <= now())
        THEN 'trial_expired'
        ELSE 'module_disabled'
      END,
      'pharmacy_id', v_sess.out_pharmacy_id
    );
  END IF;

  IF public.ff_assistant_personalized_trial_exhausted_v1(
    v_sess.out_pharmacy_id, v_ent.status, v_ent.config
  ) THEN
    RETURN jsonb_build_object(
      'status', 'trial_expired',
      'pharmacy_id', v_sess.out_pharmacy_id
    );
  END IF;

  v_mode := public.ff_assistant_effective_mode_v1(
    v_sess.out_pharmacy_id, v_ent.status, v_ent.ends_at, v_ent.config
  );

  v_limit := coalesce(nullif(v_ent.limits->>'monthly_request_limit', '')::integer, 50);
  IF v_limit < 1 THEN
    v_limit := 50;
  END IF;

  INSERT INTO public.pharmacy_assistant_usage_monthly AS u (
    pharmacy_id, period_ym, request_count, prompt_tokens, completion_tokens, estimated_cost_cents
  ) VALUES (
    v_sess.out_pharmacy_id, v_period, 0, 0, 0, 0
  )
  ON CONFLICT (pharmacy_id, period_ym) DO NOTHING;

  SELECT * INTO v_usage
  FROM public.pharmacy_assistant_usage_monthly u
  WHERE u.pharmacy_id = v_sess.out_pharmacy_id AND u.period_ym = v_period
  FOR UPDATE;

  IF v_usage.request_count >= v_limit THEN
    RETURN jsonb_build_object(
      'status', 'limit_exceeded',
      'pharmacy_id', v_sess.out_pharmacy_id,
      'mode', v_mode,
      'period_ym', v_period,
      'request_count', v_usage.request_count,
      'monthly_request_limit', v_limit
    );
  END IF;

  UPDATE public.pharmacy_assistant_usage_monthly u
  SET
    request_count = u.request_count + 1,
    updated_at = now()
  WHERE u.pharmacy_id = v_sess.out_pharmacy_id AND u.period_ym = v_period
  RETURNING * INTO v_usage;

  SELECT * INTO v_settings
  FROM public.pharmacy_assistant_settings s
  WHERE s.pharmacy_id = v_sess.out_pharmacy_id;

  RETURN jsonb_build_object(
    'status', 'ok',
    'pharmacy_id', v_sess.out_pharmacy_id,
    'device_id', v_sess.out_device_id,
    'mode', v_mode,
    'catalog_access', (v_mode IN ('contracted', 'trial_personalized')),
    'pharmacist_consult_enabled',
      CASE
        WHEN v_mode = 'trial_personalized' THEN coalesce(
          v_settings.pharmacist_consult_enabled,
          (v_ent.config->>'pharmacist_consult_enabled')::boolean,
          false
        )
        WHEN v_mode = 'contracted' THEN coalesce(
          (v_ent.config->>'pharmacist_consult_enabled')::boolean,
          coalesce(v_settings.pharmacist_consult_enabled, false)
        )
        ELSE false
      END,
    'monthly_request_limit', v_limit,
    'request_count', v_usage.request_count,
    'period_ym', v_period,
    'settings', CASE
      WHEN v_mode NOT IN ('contracted', 'trial_personalized') THEN jsonb_build_object(
        'assistant_name', 'Asistente FarmaFácil (demo)',
        'welcome_message', '',
        'custom_instructions', '',
        'faqs', '[]'::jsonb,
        'services_info', '',
        'hours_info', ''
      )
      WHEN v_settings.pharmacy_id IS NULL THEN jsonb_build_object(
        'assistant_name', 'Asistente FarmaFácil',
        'welcome_message', '',
        'custom_instructions', '',
        'faqs', '[]'::jsonb,
        'services_info', '',
        'hours_info', ''
      )
      ELSE jsonb_build_object(
        'assistant_name', v_settings.assistant_name,
        'welcome_message', v_settings.welcome_message,
        'custom_instructions', v_settings.custom_instructions,
        'faqs', v_settings.faqs,
        'services_info', v_settings.services_info,
        'hours_info', v_settings.hours_info
      )
    END
  );
END;
$$;


REVOKE ALL ON FUNCTION public.ff_kiosk_assistant_runtime_status_v1(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_kiosk_assistant_runtime_status_v1(text)
  TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.ff_kiosk_assistant_begin_turn_v1(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_kiosk_assistant_begin_turn_v1(text)
  TO anon, authenticated, service_role;
