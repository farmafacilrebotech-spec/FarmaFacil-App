[prod-psql] OK: target=production ref=gsnohwsvjxpjfcsstnfd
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
$function$

