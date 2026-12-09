-- =============================================================================
-- 134_pharmacy_registered_alta_v1.sql
-- Alta administrativa «Registrada»: sin piloto, plan comercial, suscripción,
-- entitlements operativos, catálogo maestro ni plaza.
-- STAGING only. No inventa datos fiscales ni cobros.
-- =============================================================================

DO $guard$
BEGIN
  IF lower(COALESCE(current_setting('app.ff_environment', true), '')) = 'production' THEN
    RAISE EXCEPTION '134: migración solo para STAGING (app.ff_environment=production).';
  END IF;
END
$guard$;

-- Plan técnico ancla (sin módulos). Compatibilidad histórica: no sustituye starter/etc.
INSERT INTO public.plans (key, name, description, is_active)
SELECT
  'registered',
  'Sin plan contratado',
  'Ancla técnica para farmacias registradas pendientes de configuración/contratación. No es oferta comercial.',
  true
WHERE NOT EXISTS (
  SELECT 1 FROM public.plans p WHERE p.key = 'registered'
);

CREATE OR REPLACE FUNCTION public.ff_create_pharmacy_registered_v1(
  p_name text,
  p_legal_name text DEFAULT NULL,
  p_cif text DEFAULT NULL,
  p_email text DEFAULT NULL,
  p_phone text DEFAULT NULL,
  p_web text DEFAULT NULL,
  p_address_line text DEFAULT NULL,
  p_postal_code text DEFAULT NULL,
  p_city text DEFAULT NULL,
  p_province text DEFAULT NULL,
  p_country text DEFAULT 'ES',
  p_logo_color text DEFAULT NULL,
  p_primary_color text DEFAULT NULL,
  p_secondary_color text DEFAULT NULL,
  p_welcome_message text DEFAULT NULL,
  p_visible_name text DEFAULT NULL,
  p_schedule text DEFAULT NULL,
  p_settings_phone text DEFAULT NULL,
  p_whatsapp text DEFAULT NULL,
  p_settings_email text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_plan_id uuid;
  v_pharmacy_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;

  IF p_name IS NULL OR length(trim(p_name)) = 0 THEN
    RETURN jsonb_build_object('status', 'invalid', 'error', 'pharmacy_name_required');
  END IF;

  SELECT p.id INTO v_plan_id
  FROM public.plans p
  WHERE p.key = 'registered' AND p.is_active IS TRUE
  LIMIT 1;

  IF v_plan_id IS NULL THEN
    RETURN jsonb_build_object('status', 'error', 'error', 'registered_plan_missing');
  END IF;

  INSERT INTO public.pharmacies (
    name, legal_name, cif, email, phone, web,
    address_line, postal_code, city, province, country,
    status, plan_id, logo_color, created_by, updated_by
  )
  VALUES (
    trim(p_name),
    NULLIF(trim(p_legal_name), ''),
    NULLIF(trim(p_cif), ''),
    NULLIF(trim(p_email), ''),
    NULLIF(trim(p_phone), ''),
    NULLIF(trim(p_web), ''),
    NULLIF(trim(p_address_line), ''),
    NULLIF(trim(p_postal_code), ''),
    NULLIF(trim(p_city), ''),
    NULLIF(trim(p_province), ''),
    COALESCE(NULLIF(trim(p_country), ''), 'ES'),
    'pending_setup',
    v_plan_id,
    NULLIF(trim(p_logo_color), ''),
    v_uid,
    v_uid
  )
  RETURNING id INTO v_pharmacy_id;

  INSERT INTO public.pharmacy_branding (
    pharmacy_id, primary_color, secondary_color, welcome_message, updated_by
  )
  VALUES (
    v_pharmacy_id,
    NULLIF(trim(p_primary_color), ''),
    NULLIF(trim(p_secondary_color), ''),
    NULLIF(trim(p_welcome_message), ''),
    v_uid
  );

  INSERT INTO public.pharmacy_settings (
    pharmacy_id, visible_name, schedule, phone, whatsapp, email, updated_by
  )
  VALUES (
    v_pharmacy_id,
    COALESCE(NULLIF(trim(p_visible_name), ''), trim(p_name)),
    NULLIF(trim(p_schedule), ''),
    COALESCE(NULLIF(trim(p_settings_phone), ''), NULLIF(trim(p_phone), '')),
    NULLIF(trim(p_whatsapp), ''),
    COALESCE(NULLIF(trim(p_settings_email), ''), NULLIF(trim(p_email), '')),
    v_uid
  );

  -- Sin pharmacy_entitlements, sin trial, sin subscription, sin catálogo, sin entrypoint.

  PERFORM public.ff_write_audit_log(
    'pharmacy.create.registered_v1',
    v_pharmacy_id,
    'pharmacy',
    v_pharmacy_id::text,
    jsonb_build_object(
      'plan_key', 'registered',
      'subscription', 'none',
      'commercial_trial', 'none',
      'entitlements', 'none',
      'note', 'Alta registrada 134: pendiente configuración y activación comercial expresa'
    ),
    NULL,
    NULL
  );

  RETURN jsonb_build_object(
    'status', 'ok',
    'pharmacy_id', v_pharmacy_id,
    'plan_key', 'registered',
    'pharmacy_status', 'pending_setup',
    'subscription_id', NULL,
    'trial_id', NULL
  );
EXCEPTION
  WHEN insufficient_privilege OR foreign_key_violation OR unique_violation OR check_violation THEN
    RETURN jsonb_build_object(
      'status', 'error',
      'error', SQLERRM
    );
END;
$$;

COMMENT ON FUNCTION public.ff_create_pharmacy_registered_v1(
  text, text, text, text, text, text, text, text, text, text, text,
  text, text, text, text, text, text, text, text, text
) IS
  '134: alta registrada sin piloto/plan comercial/entitlements/suscripción. STAGING.';

REVOKE ALL ON FUNCTION public.ff_create_pharmacy_registered_v1(
  text, text, text, text, text, text, text, text, text, text, text,
  text, text, text, text, text, text, text, text, text
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.ff_create_pharmacy_registered_v1(
  text, text, text, text, text, text, text, text, text, text, text,
  text, text, text, text, text, text, text, text, text
) TO authenticated;
