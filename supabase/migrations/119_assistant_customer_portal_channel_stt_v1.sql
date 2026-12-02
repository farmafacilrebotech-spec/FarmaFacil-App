-- =============================================================================
-- 119 · Asistente multicanal (customer_portal) + metering canal/STT
-- =============================================================================
-- Base: checkpoint bloques 1+2 (e979db0). NO renumerar 105–108 aplicadas.
-- Estrategia numeración: 109–118 reservados para CIMA (rama aislada); este
-- trabajo usa 119+ para evitar colisiones con feature/catalogo-maestro-cima.
-- NO aplicar en remoto sin autorización explícita.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Desglose de uso (cupo total sigue siendo request_count compartido)
-- -----------------------------------------------------------------------------
ALTER TABLE public.pharmacy_assistant_usage_monthly
  ADD COLUMN IF NOT EXISTS requests_kiosk integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS requests_customer_portal integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS transcription_seconds integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS transcription_cost_cents numeric(12, 4) NOT NULL DEFAULT 0;

ALTER TABLE public.pharmacy_assistant_usage_monthly
  DROP CONSTRAINT IF EXISTS pharmacy_assistant_usage_channel_nonneg_chk;

ALTER TABLE public.pharmacy_assistant_usage_monthly
  ADD CONSTRAINT pharmacy_assistant_usage_channel_nonneg_chk
  CHECK (
    requests_kiosk >= 0
    AND requests_customer_portal >= 0
    AND transcription_seconds >= 0
    AND transcription_cost_cents >= 0
  );

COMMENT ON COLUMN public.pharmacy_assistant_usage_monthly.requests_kiosk IS
  'Peticiones chat canal kiosk (informativo; el tope es request_count).';
COMMENT ON COLUMN public.pharmacy_assistant_usage_monthly.requests_customer_portal IS
  'Peticiones chat canal customer_portal (informativo; el tope es request_count).';

-- -----------------------------------------------------------------------------
-- 2) Resolver public_id → farmacia (activo)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_customer_assistant_resolve_public_(
  p_public_id text
)
RETURNS TABLE (
  out_status text,
  out_pharmacy_id uuid,
  out_pharmacy_name text,
  out_public_id text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_id text := lower(btrim(COALESCE(p_public_id, '')));
  v_ep record;
BEGIN
  IF v_id IS NULL OR length(v_id) < 8 THEN
    out_status := 'not_found';
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT pe.pharmacy_id, pe.public_id, pe.is_active, pe.expires_at,
         p.name, ps.visible_name
  INTO v_ep
  FROM public.public_entrypoints pe
  INNER JOIN public.pharmacies p ON p.id = pe.pharmacy_id
  LEFT JOIN public.pharmacy_settings ps ON ps.pharmacy_id = pe.pharmacy_id
  WHERE pe.public_id = v_id
    AND pe.purpose = 'pharmacy_home'
  LIMIT 1;

  IF NOT FOUND THEN
    out_status := 'not_found';
    RETURN NEXT;
    RETURN;
  END IF;

  IF v_ep.is_active IS NOT TRUE
     OR (v_ep.expires_at IS NOT NULL AND v_ep.expires_at <= pg_catalog.now()) THEN
    out_status := 'inactive';
    out_pharmacy_id := v_ep.pharmacy_id;
    out_public_id := v_ep.public_id;
    RETURN NEXT;
    RETURN;
  END IF;

  out_status := 'ok';
  out_pharmacy_id := v_ep.pharmacy_id;
  out_pharmacy_name := coalesce(
    nullif(btrim(v_ep.visible_name), ''),
    nullif(btrim(v_ep.name), ''),
    'Tu farmacia'
  );
  out_public_id := v_ep.public_id;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.ff_customer_assistant_resolve_public_(text) FROM PUBLIC;

-- -----------------------------------------------------------------------------
-- 3) Runtime status / begin / release / finalize (canal customer_portal)
-- -----------------------------------------------------------------------------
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

  IF v_ent.status IS NULL
     OR v_ent.status NOT IN ('active', 'trial')
     OR (v_ent.ends_at IS NOT NULL AND v_ent.ends_at <= now())
     OR NOT public.ff_pharmacy_has_module(v_res.out_pharmacy_id, 'assistant_ai') THEN
    RETURN jsonb_build_object(
      'status', 'module_disabled',
      'pharmacy_id', v_res.out_pharmacy_id
    );
  END IF;

  v_mode := coalesce(nullif(v_ent.config->>'mode', ''), 'demo');
  IF v_mode NOT IN ('demo', 'contracted') THEN
    v_mode := 'demo';
  END IF;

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
    'catalog_access', (v_mode = 'contracted'),
    'pharmacist_consult_enabled',
      CASE
        WHEN v_mode = 'contracted' THEN coalesce(
          (v_ent.config->>'pharmacist_consult_enabled')::boolean,
          coalesce(v_settings.pharmacist_consult_enabled, false)
        )
        ELSE false
      END,
    'monthly_request_limit', v_limit,
    'request_count', coalesce(v_usage.request_count, 0),
    'period_ym', v_period,
    'settings', CASE
      WHEN v_mode = 'demo' THEN jsonb_build_object(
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

  v_mode := coalesce(nullif(v_ent.config->>'mode', ''), 'demo');
  IF v_mode NOT IN ('demo', 'contracted') THEN v_mode := 'demo'; END IF;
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
    'catalog_access', (v_mode = 'contracted'),
    'pharmacist_consult_enabled',
      CASE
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
      WHEN v_mode = 'demo' THEN jsonb_build_object(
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

REVOKE ALL ON FUNCTION public.ff_customer_assistant_begin_turn_v1(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_customer_assistant_begin_turn_v1(text, text)
  TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.ff_customer_assistant_release_turn_v1(
  p_public_id text,
  p_channel text DEFAULT 'customer_portal'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_res record;
  v_period text := to_char(timezone('utc', now()), 'YYYY-MM');
  v_usage public.pharmacy_assistant_usage_monthly%ROWTYPE;
BEGIN
  SELECT * INTO v_res FROM public.ff_customer_assistant_resolve_public_(p_public_id);
  IF v_res.out_status IS DISTINCT FROM 'ok' THEN
    RETURN jsonb_build_object('status', v_res.out_status);
  END IF;

  SELECT * INTO v_usage
  FROM public.pharmacy_assistant_usage_monthly u
  WHERE u.pharmacy_id = v_res.out_pharmacy_id AND u.period_ym = v_period
  FOR UPDATE;

  IF NOT FOUND OR v_usage.request_count < 1 THEN
    RETURN jsonb_build_object('status', 'ok', 'released', false);
  END IF;

  UPDATE public.pharmacy_assistant_usage_monthly u
  SET
    request_count = u.request_count - 1,
    requests_customer_portal = greatest(u.requests_customer_portal - 1, 0),
    updated_at = now()
  WHERE u.pharmacy_id = v_res.out_pharmacy_id AND u.period_ym = v_period;

  RETURN jsonb_build_object('status', 'ok', 'released', true);
END;
$$;

REVOKE ALL ON FUNCTION public.ff_customer_assistant_release_turn_v1(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_customer_assistant_release_turn_v1(text, text)
  TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.ff_customer_assistant_finalize_turn_v1(
  p_public_id text,
  p_channel text DEFAULT 'customer_portal',
  p_prompt_tokens integer DEFAULT 0,
  p_completion_tokens integer DEFAULT 0,
  p_estimated_cost_cents numeric DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_res record;
  v_period text := to_char(timezone('utc', now()), 'YYYY-MM');
BEGIN
  SELECT * INTO v_res FROM public.ff_customer_assistant_resolve_public_(p_public_id);
  IF v_res.out_status IS DISTINCT FROM 'ok' THEN
    RETURN jsonb_build_object('status', v_res.out_status);
  END IF;

  UPDATE public.pharmacy_assistant_usage_monthly u
  SET
    prompt_tokens = u.prompt_tokens + greatest(coalesce(p_prompt_tokens, 0), 0),
    completion_tokens = u.completion_tokens + greatest(coalesce(p_completion_tokens, 0), 0),
    estimated_cost_cents = u.estimated_cost_cents + greatest(coalesce(p_estimated_cost_cents, 0), 0),
    updated_at = now()
  WHERE u.pharmacy_id = v_res.out_pharmacy_id
    AND u.period_ym = v_period;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'usage_missing');
  END IF;
  RETURN jsonb_build_object('status', 'ok');
END;
$$;

REVOKE ALL ON FUNCTION public.ff_customer_assistant_finalize_turn_v1(text, text, integer, integer, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_customer_assistant_finalize_turn_v1(text, text, integer, integer, numeric)
  TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.ff_customer_assistant_record_stt_v1(
  p_public_id text,
  p_channel text DEFAULT 'customer_portal',
  p_duration_seconds integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_res record;
  v_period text := to_char(timezone('utc', now()), 'YYYY-MM');
  v_secs integer := greatest(coalesce(p_duration_seconds, 0), 0);
BEGIN
  IF v_secs <= 0 OR v_secs > 120 THEN
    RETURN jsonb_build_object('status', 'invalid_duration');
  END IF;
  SELECT * INTO v_res FROM public.ff_customer_assistant_resolve_public_(p_public_id);
  IF v_res.out_status IS DISTINCT FROM 'ok' THEN
    RETURN jsonb_build_object('status', v_res.out_status);
  END IF;

  INSERT INTO public.pharmacy_assistant_usage_monthly AS u (
    pharmacy_id, period_ym, request_count, prompt_tokens, completion_tokens, estimated_cost_cents
  ) VALUES (
    v_res.out_pharmacy_id, v_period, 0, 0, 0, 0
  )
  ON CONFLICT (pharmacy_id, period_ym) DO NOTHING;

  UPDATE public.pharmacy_assistant_usage_monthly u
  SET
    transcription_seconds = u.transcription_seconds + v_secs,
    updated_at = now()
  WHERE u.pharmacy_id = v_res.out_pharmacy_id AND u.period_ym = v_period;

  RETURN jsonb_build_object('status', 'ok', 'seconds', v_secs);
END;
$$;

REVOKE ALL ON FUNCTION public.ff_customer_assistant_record_stt_v1(text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_customer_assistant_record_stt_v1(text, text, integer)
  TO anon, authenticated, service_role;

-- Incremento informativo kiosk al begin existente: trigger suave vía comment.
-- El contador requests_kiosk se actualizará en una follow-up si se desea
-- instrumentar ff_kiosk_assistant_begin_turn_v1 (fuera de este PR mínimo).

COMMENT ON FUNCTION public.ff_customer_assistant_begin_turn_v1(text, text) IS
  'Portal cliente: reserva 1 petición del cupo compartido (channel=customer_portal).';
