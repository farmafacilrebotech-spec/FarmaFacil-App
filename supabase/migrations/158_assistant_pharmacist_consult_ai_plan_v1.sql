-- =============================================================================
-- 158_assistant_pharmacist_consult_ai_plan_v1.sql
-- Consulta al farmacéutico en plan IA y piloto ai_personalized.
-- Independiente de 156 (cartera) y 157 (historial de catálogo).
-- No habilita el permiso en farmacias demo, genéricas ni contratos sin permiso.
-- Aurelia queda excluida de cualquier escritura de datos.
-- =============================================================================


CREATE OR REPLACE FUNCTION public.ff_pharmacy_has_current_ai_personalized_trial_v1(
  p_pharmacy_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.pharmacy_commercial_trials t
    WHERE t.pharmacy_id = p_pharmacy_id
      AND t.trial_plan_sku = 'ai_personalized'
      AND t.status = ANY (ARRAY['active', 'extended'])
      AND (t.ends_at IS NULL OR t.ends_at > now())
  );
$$;

REVOKE ALL ON FUNCTION public.ff_pharmacy_has_current_ai_personalized_trial_v1(uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.ff_sync_pharmacy_assistant_consult_flag_v1(
  p_pharmacy_id uuid,
  p_enabled boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_module_id uuid;
BEGIN
  IF p_pharmacy_id IS NULL THEN
    RETURN;
  END IF;

  SELECT m.id INTO v_module_id
  FROM public.modules m
  WHERE m.key = 'assistant_ai'
  LIMIT 1;

  IF v_module_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.pharmacy_entitlements pe
  SET
    config = coalesce(pe.config, '{}'::jsonb) || jsonb_build_object(
      'pharmacist_consult_enabled', coalesce(p_enabled, false)
    ),
    updated_at = now()
  WHERE pe.pharmacy_id = p_pharmacy_id
    AND pe.module_id = v_module_id;

  INSERT INTO public.pharmacy_assistant_settings (pharmacy_id)
  VALUES (p_pharmacy_id)
  ON CONFLICT (pharmacy_id) DO NOTHING;

  UPDATE public.pharmacy_assistant_settings s
  SET
    pharmacist_consult_enabled = coalesce(p_enabled, false),
    updated_at = now()
  WHERE s.pharmacy_id = p_pharmacy_id;
END;
$$;

REVOKE ALL ON FUNCTION public.ff_sync_pharmacy_assistant_consult_flag_v1(uuid, boolean) FROM PUBLIC;


CREATE OR REPLACE FUNCTION public.ff_pharmacy_assistant_consults_enabled(
  p_pharmacy_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_ent record;
  v_settings public.pharmacy_assistant_settings%ROWTYPE;
  v_mode text;
  v_flag boolean;
BEGIN
  IF p_pharmacy_id IS NULL THEN
    RETURN false;
  END IF;

  IF NOT public.ff_pharmacy_has_module(p_pharmacy_id, 'assistant_ai') THEN
    RETURN false;
  END IF;

  SELECT pe.status, pe.ends_at, pe.config
  INTO v_ent
  FROM public.pharmacy_entitlements pe
  INNER JOIN public.modules m ON m.id = pe.module_id
  WHERE pe.pharmacy_id = p_pharmacy_id
    AND m.key = 'assistant_ai'
  LIMIT 1;

  IF NOT FOUND OR v_ent.status NOT IN ('trial', 'active') THEN
    RETURN false;
  END IF;

  IF v_ent.ends_at IS NOT NULL AND v_ent.ends_at <= now() THEN
    RETURN false;
  END IF;

  v_mode := public.ff_assistant_effective_mode_v1(
    p_pharmacy_id, v_ent.status, v_ent.ends_at, v_ent.config
  );

  IF v_mode IS DISTINCT FROM 'contracted'
     AND v_mode IS DISTINCT FROM 'trial_personalized' THEN
    RETURN false;
  END IF;

  SELECT * INTO v_settings
  FROM public.pharmacy_assistant_settings s
  WHERE s.pharmacy_id = p_pharmacy_id;

  -- El entitlement es la fuente comercial. Settings es espejo: si el
  -- entitlement aún no trae la clave, se admite el espejo.
  v_flag := coalesce(
    (v_ent.config->>'pharmacist_consult_enabled')::boolean,
    coalesce(v_settings.pharmacist_consult_enabled, false)
  );

  RETURN v_flag IS TRUE;
END;
$$;


COMMENT ON FUNCTION public.ff_pharmacy_assistant_consults_enabled(uuid) IS
  'INTERNO: True si hay contrato activo o piloto ai_personalized vigente y el permiso de consulta está activo.';

REVOKE ALL ON FUNCTION public.ff_pharmacy_assistant_consults_enabled(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_pharmacy_assistant_consults_enabled(uuid)
  TO service_role;

CREATE OR REPLACE FUNCTION public.ff_pharmacy_assistant_settings_guard_commercial_()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.pharmacist_consult_enabled IS DISTINCT FROM false
       AND NOT public.ff_has_platform_permission('platform.entitlements.manage') THEN
      NEW.pharmacist_consult_enabled := false;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Guardar textos o personalizaciones no puede apagar ni encender el permiso.
    IF NEW.pharmacist_consult_enabled IS DISTINCT FROM OLD.pharmacist_consult_enabled
       AND NOT public.ff_has_platform_permission('platform.entitlements.manage') THEN
      NEW.pharmacist_consult_enabled := OLD.pharmacist_consult_enabled;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;


CREATE OR REPLACE FUNCTION public.ff_customer_assistant_runtime_status_v1(p_public_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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
      public.ff_pharmacy_assistant_consults_enabled(v_res.out_pharmacy_id),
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
$function$;

CREATE OR REPLACE FUNCTION public.ff_customer_assistant_begin_turn_v1(p_public_id text, p_channel text DEFAULT 'customer_portal'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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
      public.ff_pharmacy_assistant_consults_enabled(v_res.out_pharmacy_id),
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
$function$;

CREATE OR REPLACE FUNCTION public.ff_kiosk_assistant_runtime_status_v1(p_credential_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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
      public.ff_pharmacy_assistant_consults_enabled(v_sess.out_pharmacy_id),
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
$function$;

CREATE OR REPLACE FUNCTION public.ff_kiosk_assistant_begin_turn_v1(p_credential_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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
      public.ff_pharmacy_assistant_consults_enabled(v_sess.out_pharmacy_id),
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
$function$;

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
       AND (
         coalesce(v_prev_config->>'mode', '') = 'contracted'
         OR public.ff_assistant_effective_mode_v1(
              p_pharmacy_id, v_prev_status, (
                SELECT pe.ends_at FROM public.pharmacy_entitlements pe
                WHERE pe.id = v_entitlement_id
              ), v_prev_config
            ) = 'trial_personalized'
       ) THEN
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
          OR public.ff_assistant_effective_mode_v1(
               p_pharmacy_id,
               (SELECT pe.status FROM public.pharmacy_entitlements pe WHERE pe.id = v_entitlement_id),
               (SELECT pe.ends_at FROM public.pharmacy_entitlements pe WHERE pe.id = v_entitlement_id),
               (SELECT pe.config FROM public.pharmacy_entitlements pe WHERE pe.id = v_entitlement_id)
             ) = 'trial_personalized'
          THEN p_pharmacist_consult_enabled
        ELSE false
      END,
      updated_by = v_uid,
      updated_at = v_now
    WHERE s.pharmacy_id = p_pharmacy_id;
  END IF;

  IF v_action = 'activate_demo' THEN
    IF public.ff_pharmacy_has_current_ai_personalized_trial_v1(p_pharmacy_id) THEN
      PERFORM public.ff_sync_pharmacy_assistant_consult_flag_v1(p_pharmacy_id, true);
    ELSE
      UPDATE public.pharmacy_assistant_settings s
      SET pharmacist_consult_enabled = false, updated_by = v_uid, updated_at = v_now
      WHERE s.pharmacy_id = p_pharmacy_id;
    END IF;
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
$function$;

CREATE OR REPLACE FUNCTION public.ff_commercial_trial_activate_v1(p_pharmacy_id uuid, p_trial_plan_sku text)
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

  IF v_sku = 'ai_personalized' THEN
    PERFORM public.ff_sync_pharmacy_assistant_consult_flag_v1(p_pharmacy_id, true);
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


-- Respaldo reversible de las filas que esta migración puede modificar.
CREATE TABLE IF NOT EXISTS public._ff_158_consult_backup (
  pharmacy_id uuid PRIMARY KEY,
  entitlement_config jsonb,
  settings_consult boolean,
  backed_up_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON TABLE public._ff_158_consult_backup FROM PUBLIC, anon, authenticated;

INSERT INTO public._ff_158_consult_backup (pharmacy_id, entitlement_config, settings_consult)
SELECT
  t.pharmacy_id,
  pe.config,
  s.pharmacist_consult_enabled
FROM public.pharmacy_commercial_trials t
INNER JOIN public.modules m ON m.key = 'assistant_ai'
LEFT JOIN public.pharmacy_entitlements pe
  ON pe.pharmacy_id = t.pharmacy_id AND pe.module_id = m.id
LEFT JOIN public.pharmacy_assistant_settings s
  ON s.pharmacy_id = t.pharmacy_id
WHERE t.trial_plan_sku = 'ai_personalized'
  AND t.status = ANY (ARRAY['active', 'extended'])
  AND (t.ends_at IS NULL OR t.ends_at > now())
  AND t.pharmacy_id NOT IN (
    '82b2bfde-f7e2-4ae8-9ee0-6b11df24400e'::uuid,
    '16f7daa3-be3b-4572-a9a2-c480d8f896fe'::uuid
  )
ON CONFLICT (pharmacy_id) DO NOTHING;

-- Solo pilotos ai_personalized vigentes, nunca de forma indiscriminada.
-- El trigger comercial se pausa solo durante esta escritura de migración.
ALTER TABLE public.pharmacy_assistant_settings
  DISABLE TRIGGER pharmacy_assistant_settings_guard_commercial;

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT pharmacy_id FROM public._ff_158_consult_backup
  LOOP
    PERFORM public.ff_sync_pharmacy_assistant_consult_flag_v1(r.pharmacy_id, true);
  END LOOP;
END $$;

ALTER TABLE public.pharmacy_assistant_settings
  ENABLE TRIGGER pharmacy_assistant_settings_guard_commercial;
