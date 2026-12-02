-- =============================================================================
-- 120 · Contexto público asistente + defaults idempotentes
-- =============================================================================
-- Base: bloque 3 (119). NO aplicar en remoto sin autorización.
-- - RPC de datos públicos (sin fiscal/titular/credenciales).
-- - Asegurar nombre/bienvenida por defecto sin activar módulo ni consumir IA.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.ff_assistant_pharmacy_public_context_v1(
  p_pharmacy_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_p public.pharmacies%ROWTYPE;
  v_s public.pharmacy_settings%ROWTYPE;
  v_a public.pharmacy_assistant_settings%ROWTYPE;
  v_ent record;
  v_consult boolean := false;
BEGIN
  IF p_pharmacy_id IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  SELECT * INTO v_p FROM public.pharmacies WHERE id = p_pharmacy_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT * INTO v_s FROM public.pharmacy_settings WHERE pharmacy_id = p_pharmacy_id;
  SELECT * INTO v_a FROM public.pharmacy_assistant_settings WHERE pharmacy_id = p_pharmacy_id;

  SELECT pe.status, pe.ends_at, pe.config
  INTO v_ent
  FROM public.pharmacy_entitlements pe
  INNER JOIN public.modules m ON m.id = pe.module_id
  WHERE pe.pharmacy_id = p_pharmacy_id
    AND m.key = 'assistant_ai'
  LIMIT 1;

  IF v_ent.status IS NOT NULL
     AND v_ent.status IN ('active', 'trial')
     AND (v_ent.ends_at IS NULL OR v_ent.ends_at > now())
     AND coalesce(nullif(v_ent.config->>'mode', ''), 'demo') = 'contracted' THEN
    v_consult := coalesce(
      (v_ent.config->>'pharmacist_consult_enabled')::boolean,
      coalesce(v_a.pharmacist_consult_enabled, false)
    );
  END IF;

  RETURN jsonb_build_object(
    'status', 'ok',
    'pharmacy_id', p_pharmacy_id,
    'name', v_p.name,
    'visible_name', v_s.visible_name,
    'address_line', v_p.address_line,
    'postal_code', v_p.postal_code,
    'city', v_p.city,
    'province', v_p.province,
    'country', v_p.country,
    'web', v_p.web,
    'phone', v_s.phone,
    'whatsapp', v_s.whatsapp,
    'email', v_s.email,
    'schedule', v_s.schedule,
    'timezone', v_s.timezone,
    'catalog_mode', coalesce(v_s.catalog_mode, 'generic'),
    'services_info', coalesce(v_a.services_info, ''),
    'pharmacist_consult_enabled', v_consult
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ff_assistant_pharmacy_public_context_v1(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_assistant_pharmacy_public_context_v1(uuid)
  TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.ff_assistant_pharmacy_public_context_v1(uuid) IS
  'Datos públicos de farmacia para asistente (kiosk/cliente/panel). Sin CIF/titular/credenciales.';

CREATE OR REPLACE FUNCTION public.ff_ensure_pharmacy_assistant_defaults_v1(
  p_pharmacy_id uuid,
  p_updated_by uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_name text;
  v_visible text;
  v_display text;
  v_default_name text;
  v_default_welcome text;
  v_row public.pharmacy_assistant_settings%ROWTYPE;
  v_created boolean := false;
  v_updated boolean := false;
BEGIN
  IF p_pharmacy_id IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  SELECT p.name, ps.visible_name
  INTO v_name, v_visible
  FROM public.pharmacies p
  LEFT JOIN public.pharmacy_settings ps ON ps.pharmacy_id = p.id
  WHERE p.id = p_pharmacy_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  v_display := nullif(btrim(coalesce(v_visible, '')), '');
  IF v_display IS NULL THEN
    v_display := nullif(btrim(coalesce(v_name, '')), '');
  END IF;
  IF v_display IS NULL THEN
    v_display := 'Tu farmacia';
  END IF;

  v_default_name := left('Asistente de ' || v_display, 80);
  v_default_welcome := left(
    '¡Hola! Bienvenido a ' || v_display ||
    '. Estoy aquí para ayudarte a encontrar productos, conocer nuestros servicios y resolver tus dudas. ¿En qué puedo ayudarte?',
    800
  );

  SELECT * INTO v_row
  FROM public.pharmacy_assistant_settings
  WHERE pharmacy_id = p_pharmacy_id;

  IF NOT FOUND THEN
    INSERT INTO public.pharmacy_assistant_settings AS s (
      pharmacy_id,
      assistant_name,
      welcome_message,
      custom_instructions,
      faqs,
      services_info,
      hours_info,
      pharmacist_consult_enabled,
      updated_by
    ) VALUES (
      p_pharmacy_id,
      v_default_name,
      v_default_welcome,
      '',
      '[]'::jsonb,
      '',
      '',
      false,
      p_updated_by
    );
    v_created := true;
    v_updated := true;
  ELSE
    IF btrim(coalesce(v_row.assistant_name, '')) IN (
      '', 'Asistente FarmaFácil', 'Asistente FarmaFacil'
    ) THEN
      UPDATE public.pharmacy_assistant_settings
      SET assistant_name = v_default_name,
          updated_by = coalesce(p_updated_by, updated_by),
          updated_at = now()
      WHERE pharmacy_id = p_pharmacy_id;
      v_updated := true;
    END IF;
    IF btrim(coalesce(v_row.welcome_message, '')) = '' THEN
      UPDATE public.pharmacy_assistant_settings
      SET welcome_message = v_default_welcome,
          updated_by = coalesce(p_updated_by, updated_by),
          updated_at = now()
      WHERE pharmacy_id = p_pharmacy_id;
      v_updated := true;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'status', 'ok',
    'created', v_created,
    'updated_defaults', v_updated,
    'display_name', v_display
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ff_ensure_pharmacy_assistant_defaults_v1(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_ensure_pharmacy_assistant_defaults_v1(uuid, uuid)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.ff_ensure_pharmacy_assistant_defaults_v1(uuid, uuid) IS
  'Inicializa settings del asistente sin activar módulo ni consumir IA. Idempotente.';
