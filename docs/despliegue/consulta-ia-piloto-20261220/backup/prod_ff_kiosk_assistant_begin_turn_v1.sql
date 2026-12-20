[prod-psql] OK: target=production ref=gsnohwsvjxpjfcsstnfd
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
$function$

