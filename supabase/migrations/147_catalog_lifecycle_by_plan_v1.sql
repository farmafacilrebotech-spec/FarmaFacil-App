-- =============================================================================
-- 147_catalog_lifecycle_by_plan_v1.sql
-- Ciclo del catálogo según el plan. No borra pharmacy_products.
-- No modifica Farmacia Aurelia ni activa ningún piloto.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.ff_customer_catalog_product_visible_v1(
  p_source text,
  p_catalog_mode text,
  p_stock numeric
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT public.ff_pharmacy_product_visible_in_active_catalog(p_source, p_catalog_mode)
    AND (
      p_catalog_mode IS DISTINCT FROM 'own'
      OR p_source IS NULL
      OR p_source NOT IN ('manual', 'import')
      OR COALESCE(p_stock, 0) > 0
    );
$$;

COMMENT ON FUNCTION public.ff_customer_catalog_product_visible_v1(text, text, numeric) IS
  '147: cliente móvil/kiosko/asistente. own oculta genéricos y el stock 0 de productos propios. No borra filas.';

REVOKE ALL ON FUNCTION public.ff_customer_catalog_product_visible_v1(text, text, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_customer_catalog_product_visible_v1(text, text, numeric)
  TO anon, authenticated, service_role;

-- Registrada: catálogo propio vacío, sin cargar el maestro.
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
    pharmacy_id, visible_name, schedule, phone, whatsapp, email,
    catalog_mode, updated_by
  )
  VALUES (
    v_pharmacy_id,
    COALESCE(NULLIF(trim(p_visible_name), ''), trim(p_name)),
    NULLIF(trim(p_schedule), ''),
    COALESCE(NULLIF(trim(p_settings_phone), ''), NULLIF(trim(p_phone), '')),
    NULLIF(trim(p_whatsapp), ''),
    COALESCE(NULLIF(trim(p_settings_email), ''), NULLIF(trim(p_email), '')),
    'generic',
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
      'catalog_mode', 'generic',
      'subscription', 'none',
      'commercial_trial', 'none',
      'entitlements', 'none',
      'note', 'Alta registrada 147: catálogo vacío, sin maestro ni piloto'
    ),
    NULL,
    NULL
  );

  RETURN jsonb_build_object(
    'status', 'ok',
    'pharmacy_id', v_pharmacy_id,
    'plan_key', 'registered',
    'catalog_mode', 'generic',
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

-- Preparar piloto no carga los 100. El plan General los carga al fijar la modalidad.
CREATE OR REPLACE FUNCTION public.ff_create_pharmacy_commercial_prep_v1(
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
  v_trial_id uuid;
  v_now timestamptz := pg_catalog.now();
  v_ep jsonb;
  v_attach jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.ff_has_platform_permission('platform.pharmacies.write') THEN
    RAISE EXCEPTION 'forbidden_pharmacies_write' USING ERRCODE = '42501';
  END IF;
  IF NOT public.ff_has_platform_permission('platform.commercial_trials.manage') THEN
    RAISE EXCEPTION 'forbidden_commercial_trials' USING ERRCODE = '42501';
  END IF;
  IF NOT public.ff_has_platform_permission('platform.entitlements.manage') THEN
    RAISE EXCEPTION 'forbidden_entitlements_manage' USING ERRCODE = '42501';
  END IF;

  IF p_name IS NULL OR length(trim(p_name)) = 0 THEN
    RAISE EXCEPTION 'pharmacy_name_required' USING ERRCODE = '23514';
  END IF;

  SELECT p.id INTO v_plan_id
  FROM public.plans p
  WHERE p.key = 'starter' AND p.is_active = true;

  IF v_plan_id IS NULL THEN
    RAISE EXCEPTION 'starter_plan_missing' USING ERRCODE = 'P0002';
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
  ) VALUES (
    v_pharmacy_id,
    NULLIF(trim(p_primary_color), ''),
    NULLIF(trim(p_secondary_color), ''),
    NULLIF(trim(p_welcome_message), ''),
    v_uid
  );

  INSERT INTO public.pharmacy_settings (
    pharmacy_id, visible_name, schedule, phone, whatsapp, email,
    catalog_mode, updated_by
  ) VALUES (
    v_pharmacy_id,
    COALESCE(NULLIF(trim(p_visible_name), ''), trim(p_name)),
    NULLIF(trim(p_schedule), ''),
    COALESCE(NULLIF(trim(p_settings_phone), ''), NULLIF(trim(p_phone), '')),
    NULLIF(trim(p_whatsapp), ''),
    COALESCE(NULLIF(trim(p_settings_email), ''), NULLIF(trim(p_email), '')),
    'generic',
    v_uid
  );

  PERFORM public.ff_commercial_pilot_apply_entitlement_profile_v1(v_pharmacy_id);

  INSERT INTO public.pharmacy_assistant_settings (pharmacy_id, updated_by)
  VALUES (v_pharmacy_id, v_uid)
  ON CONFLICT (pharmacy_id) DO NOTHING;

  INSERT INTO public.pharmacy_commercial_trials (
    pharmacy_id, program, status, prepared_at, created_by, updated_by
  ) VALUES (
    v_pharmacy_id, 'commercial_v1_15d', 'ready', v_now, v_uid, v_uid
  )
  RETURNING id INTO v_trial_id;

  v_ep := public.ff_ensure_pharmacy_home_entrypoint_v1(v_pharmacy_id);
  IF coalesce(v_ep->>'status', '') IS DISTINCT FROM 'ok' THEN
    RAISE EXCEPTION
      USING ERRCODE = 'P0001',
            MESSAGE = 'No se pudo generar el QR / entrypoint de la farmacia.',
            DETAIL = coalesce(v_ep::text, 'null'),
            HINT = 'entrypoint_ensure_failed';
  END IF;

  -- 147: el maestro se carga al fijar el plan General, no al preparar el piloto.
  v_attach := jsonb_build_object('status', 'deferred', 'inserted', 0);

  PERFORM public.ff_write_audit_log(
    'commercial.pharmacy.prep_create',
    v_pharmacy_id,
    'pharmacy',
    v_pharmacy_id::text,
    jsonb_build_object(
      'trial_id', v_trial_id,
      'plan_key', 'starter',
      'commercial_profile', 'pilot_v1',
      'catalog_mode', 'generic',
      'master_catalog_attach', v_attach,
      'entrypoint', v_ep,
      'subscription', 'none',
      'next_steps', jsonb_build_array(
        'invite_owner_and_wait_active',
        'verify_readiness',
        'activate_trial'
      )
    ),
    NULL,
    NULL
  );

  RETURN jsonb_build_object(
    'status', 'ok',
    'pharmacy_id', v_pharmacy_id,
    'trial_id', v_trial_id,
    'trial_status', 'ready',
    'pharmacy_status', 'pending_setup',
    'plan_key', 'starter',
    'catalog_mode', 'generic',
    'master_catalog_attach', v_attach,
    'entrypoint', v_ep,
    'subscription_id', NULL,
    'readiness', public.ff_commercial_trial_readiness_v1(v_pharmacy_id),
    'next_steps', jsonb_build_array(
      'invite_owner_and_wait_active',
      'ff_commercial_trial_readiness_v1',
      'ff_commercial_trial_activate_v1'
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ff_create_pharmacy_commercial_prep_v1(
  text, text, text, text, text, text, text, text, text, text, text,
  text, text, text, text, text, text, text, text, text
) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ff_create_pharmacy_commercial_prep_v1(
  text, text, text, text, text, text, text, text, text, text, text,
  text, text, text, text, text, text, text, text, text
) FROM anon;
GRANT EXECUTE ON FUNCTION public.ff_create_pharmacy_commercial_prep_v1(
  text, text, text, text, text, text, text, text, text, text, text,
  text, text, text, text, text, text, text, text, text
) TO authenticated, service_role;

-- Listado, solicitud, kiosko, pedido y reposición: stock 0 propio oculto al cliente.
CREATE OR REPLACE FUNCTION public.ff_public_catalog_list_v1(
  p_public_id text,
  p_query text DEFAULT NULL,
  p_limit integer DEFAULT 60,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_id text;
  v_ep public.public_entrypoints%ROWTYPE;
  v_pharmacy_name text;
  v_mode text;
  v_q text;
  v_q_like text;
  v_limit integer;
  v_offset integer;
  v_items jsonb;
  v_has_more boolean;
BEGIN
  v_id := lower(btrim(COALESCE(p_public_id, '')));
  IF v_id IS NULL OR v_id = '' OR v_id !~ '^[a-z0-9][a-z0-9\-]{2,63}$' THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT * INTO v_ep
  FROM public.public_entrypoints pe
  WHERE pe.public_id = v_id
    AND pe.purpose = 'pharmacy_home'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_ep.is_active IS NOT TRUE
     OR (v_ep.expires_at IS NOT NULL AND v_ep.expires_at <= pg_catalog.now()) THEN
    RETURN jsonb_build_object('status', 'inactive');
  END IF;

  SELECT p.name INTO v_pharmacy_name
  FROM public.pharmacies p
  WHERE p.id = v_ep.pharmacy_id;

  IF v_pharmacy_name IS NULL THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  v_mode := public.ff_pharmacy_catalog_mode(v_ep.pharmacy_id);
  v_limit := greatest(1, least(COALESCE(p_limit, 60), 100));
  v_offset := greatest(0, least(COALESCE(p_offset, 0), 10000));
  v_q := nullif(btrim(COALESCE(p_query, '')), '');
  IF v_q IS NOT NULL AND length(v_q) > 80 THEN
    v_q := left(v_q, 80);
  END IF;
  IF v_q IS NOT NULL THEN
    v_q := public.ff_public_catalog_norm_v1(v_q);
    v_q_like := replace(replace(replace(v_q, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_');
  END IF;

  -- La búsqueda se aplica sobre TODO el catálogo elegible ANTES de LIMIT/OFFSET.
  -- Orden: coincidencias por nombre primero; luego marca/código/categoría.
  SELECT
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'name', p.name,
          'brand', p.brand,
          'ean', p.ean,
          'category', p.category,
          'subcategory', p.subcategory,
          'sku', p.sku,
          'availability_status', COALESCE(p.availability_status, 'available'),
          'source', p.source,
          'requestable', true
        )
        ORDER BY p.rn
      ) FILTER (WHERE p.rn <= v_limit),
      '[]'::jsonb
    ),
    COALESCE(bool_or(p.rn > v_limit), false)
  INTO v_items, v_has_more
  FROM (
    SELECT
      q.*,
      row_number() OVER (ORDER BY q.match_rank, q.name_sort, q.id) AS rn
    FROM (
      SELECT
        pr.id,
        pr.name,
        pr.brand,
        pr.ean,
        pr.category,
        pr.subcategory,
        pr.sku,
        pr.availability_status,
        pr.source,
        lower(pr.name) AS name_sort,
        CASE
          WHEN v_q IS NULL THEN 0
          WHEN public.ff_public_catalog_norm_v1(pr.name)
               LIKE '%' || v_q_like || '%' ESCAPE E'\\' THEN 0
          ELSE 1
        END AS match_rank
      FROM public.pharmacy_products pr
      WHERE pr.pharmacy_id = v_ep.pharmacy_id
        AND pr.is_active IS TRUE
        AND public.ff_customer_catalog_product_visible_v1(pr.source, v_mode, pr.stock)
        AND public.ff_public_catalog_product_eligible_v1(
          pr.name,
          pr.category,
          pr.classification_status
        )
        AND (
          v_q IS NULL
          OR public.ff_public_catalog_norm_v1(pr.name)
               LIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR public.ff_public_catalog_norm_v1(COALESCE(pr.brand, ''))
               LIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR public.ff_public_catalog_norm_v1(COALESCE(pr.sku, ''))
               LIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR COALESCE(pr.ean, '') ILIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR COALESCE(pr.national_code, '') ILIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR public.ff_public_catalog_norm_v1(COALESCE(pr.category, ''))
               LIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR public.ff_public_catalog_norm_v1(COALESCE(pr.subcategory, ''))
               LIKE '%' || v_q_like || '%' ESCAPE E'\\'
        )
      ORDER BY match_rank, lower(pr.name), pr.id
      OFFSET v_offset
      LIMIT v_limit + 1
    ) q
  ) p;

  -- No exponer pharmacy_id (mismo criterio que 044/055).
  RETURN jsonb_build_object(
    'status', 'ok',
    'public_id', v_ep.public_id,
    'pharmacy_name', v_pharmacy_name,
    'catalog_mode', v_mode,
    'query', v_q,
    'offset', v_offset,
    'limit', v_limit,
    'has_more', v_has_more,
    'items', v_items,
    'note', CASE
      WHEN v_mode = 'generic' AND COALESCE(jsonb_array_length(v_items), 0) = 0 THEN
        'Esta farmacia todavía no tiene catálogo publicado.'
      WHEN v_mode = 'generic' THEN
        'Tipos genéricos: disponibilidad pendiente de confirmación por la farmacia.'
      ELSE
        'Catálogo propio de la farmacia.'
    END
  );
END;
$$;

COMMENT ON FUNCTION public.ff_public_catalog_list_v1(text, text, integer, integer) IS
  '126: listado público QR; búsqueda name/brand/sku/ean/national_code/categoría sobre todo el catálogo elegible, p_offset, has_more, límite máx. 100. Excluye medicamentos/pendientes.';

REVOKE ALL ON FUNCTION public.ff_public_catalog_list_v1(text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_public_catalog_list_v1(text, text, integer, integer)
  TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.ff_public_catalog_create_request_v1(
  p_public_id text,
  p_items jsonb,
  p_client_request_id text,
  p_customer_name text,
  p_customer_phone text,
  p_privacy_accepted boolean,
  p_customer_note text DEFAULT NULL,
  p_link_to_customer boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_id text;
  v_ep public.public_entrypoints%ROWTYPE;
  v_pharmacy_name text;
  v_mode text;
  v_request_id text;
  v_name text;
  v_phone_raw text;
  v_phone text;
  v_note text;
  v_existing public.pharmacy_orders%ROWTYPE;
  v_recent_count integer;
  v_item jsonb;
  v_product_id uuid;
  v_qty integer;
  v_product public.pharmacy_products%ROWTYPE;
  v_unit numeric(12, 2);
  v_line_total numeric(12, 2);
  v_total numeric(12, 2) := 0;
  v_next bigint;
  v_order_id uuid;
  v_display text;
  v_lines jsonb := '[]'::jsonb;
  v_seen uuid[] := ARRAY[]::uuid[];
  v_pricing_pending boolean := true;
  v_uid uuid := auth.uid();
  v_link_profile_id uuid := NULL;
  v_kind text;
BEGIN
  v_id := lower(btrim(COALESCE(p_public_id, '')));
  IF v_id IS NULL OR v_id = '' OR v_id !~ '^[a-z0-9][a-z0-9\-]{2,63}$' THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  v_request_id := nullif(btrim(COALESCE(p_client_request_id, '')), '');
  IF v_request_id IS NULL OR length(v_request_id) > 128 THEN
    RETURN jsonb_build_object('status', 'invalid_request');
  END IF;

  IF p_privacy_accepted IS NOT TRUE THEN
    RETURN jsonb_build_object('status', 'privacy_required');
  END IF;

  v_name := nullif(btrim(COALESCE(p_customer_name, '')), '');
  IF v_name IS NULL OR length(v_name) < 2 OR length(v_name) > 80 THEN
    RETURN jsonb_build_object('status', 'invalid_customer_name');
  END IF;
  IF v_name ~ '[[:cntrl:]]' THEN
    RETURN jsonb_build_object('status', 'invalid_customer_name');
  END IF;

  v_phone_raw := nullif(btrim(COALESCE(p_customer_phone, '')), '');
  IF v_phone_raw IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid_customer_phone');
  END IF;
  v_phone := regexp_replace(v_phone_raw, '[^0-9+]', '', 'g');
  IF v_phone ~ '^\+34' THEN
    v_phone := substring(v_phone from 4);
  ELSIF v_phone ~ '^0034' THEN
    v_phone := substring(v_phone from 5);
  ELSIF v_phone ~ '^34[6-9]' AND length(v_phone) = 11 THEN
    v_phone := substring(v_phone from 3);
  END IF;
  IF v_phone !~ '^[6-9][0-9]{8}$' THEN
    RETURN jsonb_build_object('status', 'invalid_customer_phone');
  END IF;

  v_note := nullif(btrim(COALESCE(p_customer_note, '')), '');
  IF v_note IS NOT NULL THEN
    IF length(v_note) > 280 OR v_note ~ '[[:cntrl:]]' THEN
      RETURN jsonb_build_object('status', 'invalid_note');
    END IF;
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RETURN jsonb_build_object('status', 'empty_cart');
  END IF;

  IF jsonb_array_length(p_items) > 20 THEN
    RETURN jsonb_build_object('status', 'invalid_cart');
  END IF;

  -- Vínculo cuenta: opt-in explícito + SOLO auth.uid() + customer|both.
  -- p_link_to_customer false/NULL → nunca vincula (invitado, aunque haya sesión).
  -- No hay parámetro de profile_id; no se usa coincidencia de teléfono.
  IF p_link_to_customer IS TRUE AND v_uid IS NOT NULL THEN
    SELECT p.account_kind INTO v_kind
    FROM public.profiles p
    WHERE p.id = v_uid;

    IF FOUND AND public.ff_profile_is_customer_kind(v_kind) THEN
      v_link_profile_id := v_uid;
    END IF;
  END IF;

  SELECT * INTO v_ep
  FROM public.public_entrypoints pe
  WHERE pe.public_id = v_id
    AND pe.purpose = 'pharmacy_home'
  LIMIT 1
  FOR SHARE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_ep.is_active IS NOT TRUE
     OR (v_ep.expires_at IS NOT NULL AND v_ep.expires_at <= pg_catalog.now()) THEN
    RETURN jsonb_build_object('status', 'inactive');
  END IF;

  SELECT p.name INTO v_pharmacy_name
  FROM public.pharmacies p
  WHERE p.id = v_ep.pharmacy_id;

  IF v_pharmacy_name IS NULL THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF NOT public.ff_pharmacy_is_operable(v_ep.pharmacy_id) THEN
    RETURN jsonb_build_object('status', 'pharmacy_unavailable');
  END IF;

  IF NOT public.ff_pharmacy_has_module(v_ep.pharmacy_id, 'entrypoint_qr') THEN
    RETURN jsonb_build_object('status', 'public_catalog_disabled');
  END IF;

  IF NOT public.ff_pharmacy_has_module(v_ep.pharmacy_id, 'orders') THEN
    RETURN jsonb_build_object('status', 'orders_not_entitled');
  END IF;

  IF NOT public.ff_public_catalog_request_allowed(v_ep.pharmacy_id) THEN
    RETURN jsonb_build_object('status', 'commercially_blocked');
  END IF;

  v_mode := public.ff_pharmacy_catalog_mode(v_ep.pharmacy_id);

  SELECT *
  INTO v_existing
  FROM public.pharmacy_orders
  WHERE pharmacy_id = v_ep.pharmacy_id
    AND client_request_id = v_request_id;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'status', 'ok',
      'idempotent', true,
      'display_number', v_existing.display_number,
      'order_number', v_existing.order_number,
      'order_status', v_existing.status,
      'payment_status', v_existing.payment_status,
      'pricing_pending', (v_existing.payment_status = 'pending_confirmation'),
      'total_amount', v_existing.total_amount,
      'currency', v_existing.currency,
      'pharmacy_name', v_pharmacy_name,
      'catalog_mode', v_mode,
      'created_at', v_existing.created_at,
      'linked_to_customer', (v_existing.customer_profile_id IS NOT NULL)
    );
  END IF;

  SELECT count(*)::integer INTO v_recent_count
  FROM public.pharmacy_orders o
  WHERE o.pharmacy_id = v_ep.pharmacy_id
    AND o.source = 'public_qr'
    AND o.customer_phone = v_phone
    AND o.created_at > (pg_catalog.now() - interval '1 hour');

  IF v_recent_count >= 5 THEN
    RETURN jsonb_build_object('status', 'rate_limited');
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RETURN jsonb_build_object('status', 'invalid_cart');
    END IF;

    BEGIN
      v_product_id := NULLIF(btrim(COALESCE(v_item->>'product_id', '')), '')::uuid;
    EXCEPTION
      WHEN invalid_text_representation THEN
        RETURN jsonb_build_object('status', 'invalid_product');
    END;

    IF v_product_id IS NULL THEN
      RETURN jsonb_build_object('status', 'invalid_product');
    END IF;

    IF v_product_id = ANY (v_seen) THEN
      RETURN jsonb_build_object('status', 'duplicate_product_in_cart');
    END IF;
    v_seen := array_append(v_seen, v_product_id);

    BEGIN
      v_qty := (v_item->>'quantity')::integer;
    EXCEPTION
      WHEN others THEN
        RETURN jsonb_build_object('status', 'invalid_quantity');
    END;

    IF v_qty IS NULL OR v_qty < 1 OR v_qty > 20 THEN
      RETURN jsonb_build_object('status', 'invalid_quantity');
    END IF;

    SELECT *
    INTO v_product
    FROM public.pharmacy_products
    WHERE id = v_product_id
    FOR SHARE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('status', 'product_not_found', 'product_id', v_product_id);
    END IF;

    IF v_product.pharmacy_id IS DISTINCT FROM v_ep.pharmacy_id THEN
      RETURN jsonb_build_object('status', 'product_wrong_pharmacy', 'product_id', v_product_id);
    END IF;

    IF v_product.is_active IS NOT TRUE THEN
      RETURN jsonb_build_object('status', 'product_inactive', 'product_id', v_product_id);
    END IF;

    IF NOT public.ff_customer_catalog_product_visible_v1(v_product.source, v_mode, v_product.stock) THEN
      RETURN jsonb_build_object('status', 'product_not_visible', 'product_id', v_product_id);
    END IF;

    -- 126: medicamentos / pendientes de clasificar NO son solicitables por QR público.
    IF NOT public.ff_public_catalog_product_eligible_v1(
      v_product.name,
      v_product.category,
      v_product.classification_status
    ) THEN
      RETURN jsonb_build_object('status', 'product_not_requestable', 'product_id', v_product_id);
    END IF;

    IF lower(COALESCE(v_product.availability_status, 'available')) = 'unavailable' THEN
      RETURN jsonb_build_object('status', 'product_unavailable', 'product_id', v_product_id);
    END IF;

    IF v_mode = 'generic' OR v_product.price IS NULL THEN
      v_unit := 0;
    ELSE
      v_unit := round(GREATEST(v_product.price, 0)::numeric, 2);
    END IF;

    v_line_total := round(v_unit * v_qty, 2);
    v_total := v_total + v_line_total;

    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'product_name', v_product.name,
        'quantity', v_qty,
        'unit_price', v_unit,
        'line_total', v_line_total
      )
    );
  END LOOP;

  IF v_total < 0 THEN
    RETURN jsonb_build_object('status', 'invalid_total');
  END IF;

  v_pricing_pending := true;

  INSERT INTO public.pharmacy_order_counters (pharmacy_id, last_number, updated_at)
  VALUES (v_ep.pharmacy_id, 0, pg_catalog.now())
  ON CONFLICT (pharmacy_id) DO NOTHING;

  UPDATE public.pharmacy_order_counters
  SET
    last_number = last_number + 1,
    updated_at = pg_catalog.now()
  WHERE pharmacy_id = v_ep.pharmacy_id
  RETURNING last_number INTO v_next;

  v_display := lpad(v_next::text, 4, '0');

  INSERT INTO public.pharmacy_orders (
    pharmacy_id,
    order_number,
    display_number,
    source,
    device_id,
    device_session_id,
    status,
    payment_status,
    total_amount,
    currency,
    client_request_id,
    customer_name,
    customer_phone,
    privacy_accepted_at,
    customer_note,
    customer_profile_id
  )
  VALUES (
    v_ep.pharmacy_id,
    v_next,
    v_display,
    'public_qr',
    NULL,
    NULL,
    'request_pending',
    'pending_confirmation',
    v_total,
    'EUR',
    v_request_id,
    v_name,
    v_phone,
    pg_catalog.now(),
    v_note,
    v_link_profile_id
  )
  RETURNING id INTO v_order_id;

  INSERT INTO public.pharmacy_order_items (
    order_id,
    pharmacy_id,
    product_id,
    product_name,
    quantity,
    unit_price,
    line_total
  )
  SELECT
    v_order_id,
    v_ep.pharmacy_id,
    (elem->>'product_id')::uuid,
    elem->>'product_name',
    (elem->>'quantity')::integer,
    (elem->>'unit_price')::numeric,
    (elem->>'line_total')::numeric
  FROM jsonb_array_elements(v_lines) AS elem;

  RETURN jsonb_build_object(
    'status', 'ok',
    'idempotent', false,
    'display_number', v_display,
    'order_number', v_next,
    'order_status', 'request_pending',
    'payment_status', 'pending_confirmation',
    'pricing_pending', v_pricing_pending,
    'total_amount', v_total,
    'currency', 'EUR',
    'pharmacy_name', v_pharmacy_name,
    'catalog_mode', v_mode,
    'items_count', jsonb_array_length(v_lines),
    'linked_to_customer', (v_link_profile_id IS NOT NULL)
  );
END;
$$;

COMMENT ON FUNCTION public.ff_public_catalog_create_request_v1(text, jsonb, text, text, text, boolean, text, boolean) IS
  'Solicitud QR por public_id. 126: rechaza medicamentos/pendientes (product_not_requestable). Vincula customer_profile_id=auth.uid() solo si p_link_to_customer y account_kind customer|both.';

REVOKE ALL ON FUNCTION public.ff_public_catalog_create_request_v1(text, jsonb, text, text, text, boolean, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_public_catalog_create_request_v1(text, jsonb, text, text, text, boolean, text, boolean)
  TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.ff_kiosk_search_products_v1(
  p_credential_hash text,
  p_query text DEFAULT NULL,
  p_limit integer DEFAULT 40,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_session public.pharmacy_device_sessions%ROWTYPE;
  v_device public.pharmacy_devices%ROWTYPE;
  v_q text;
  v_q_like text;
  v_limit integer;
  v_offset integer;
  v_items jsonb;
  v_has_more boolean;
  v_mode text;
BEGIN
  IF p_credential_hash IS NULL OR length(btrim(p_credential_hash)) = 0 THEN
    RETURN jsonb_build_object('status', 'session_invalid');
  END IF;

  v_limit := greatest(1, least(COALESCE(p_limit, 40), 80));
  v_offset := greatest(0, least(COALESCE(p_offset, 0), 10000));
  v_q := nullif(btrim(COALESCE(p_query, '')), '');
  IF v_q IS NOT NULL AND length(v_q) > 80 THEN
    v_q := left(v_q, 80);
  END IF;

  IF v_q IS NOT NULL THEN
    v_q_like := replace(
      replace(
        replace(v_q, E'\\', E'\\\\'),
        '%',
        E'\\%'
      ),
      '_',
      E'\\_'
    );
  END IF;

  SELECT * INTO v_session
  FROM public.pharmacy_device_sessions
  WHERE credential_hash = btrim(p_credential_hash)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'session_invalid');
  END IF;

  IF v_session.revoked_at IS NOT NULL OR v_session.expires_at <= pg_catalog.now() THEN
    RETURN jsonb_build_object('status', 'session_revoked');
  END IF;

  SELECT * INTO v_device
  FROM public.pharmacy_devices
  WHERE id = v_session.device_id;

  IF NOT FOUND OR v_device.status <> 'active' OR v_device.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'session_revoked');
  END IF;

  IF v_device.pharmacy_id IS DISTINCT FROM v_session.pharmacy_id THEN
    RETURN jsonb_build_object('status', 'session_invalid');
  END IF;

  IF NOT public.ff_kiosk_pharmacy_runtime_allowed(v_session.pharmacy_id) THEN
    RETURN jsonb_build_object('status', 'commercially_blocked');
  END IF;

  v_mode := public.ff_pharmacy_catalog_mode(v_session.pharmacy_id);

  SELECT
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'name', p.name,
          'brand', p.brand,
          'sku', p.sku,
          'ean', p.ean,
          'category', p.category,
          'subcategory', p.subcategory,
          'price', CASE
            WHEN p.source IN ('generic', 'demo') THEN NULL
            ELSE p.price
          END,
          'stock', CASE
            WHEN p.source IN ('generic', 'demo') THEN NULL
            ELSE p.stock
          END,
          'availability_status', COALESCE(p.availability_status, 'available'),
          'is_active', p.is_active,
          'source', p.source
        )
        ORDER BY p.rn
      ) FILTER (WHERE p.rn <= v_limit),
      '[]'::jsonb
    ),
    COALESCE(bool_or(p.rn > v_limit), false)
  INTO v_items, v_has_more
  FROM (
    SELECT
      q.*,
      row_number() OVER (ORDER BY q.name_sort, q.id) AS rn
    FROM (
      SELECT
        pr.id,
        pr.name,
        pr.brand,
        pr.sku,
        pr.ean,
        pr.category,
        pr.subcategory,
        pr.price,
        pr.stock,
        pr.availability_status,
        pr.is_active,
        pr.source,
        lower(pr.name) AS name_sort
      FROM public.pharmacy_products pr
      WHERE pr.pharmacy_id = v_session.pharmacy_id
        AND pr.is_active IS TRUE
        AND public.ff_customer_catalog_product_visible_v1(pr.source, v_mode, pr.stock)
        AND public.ff_public_catalog_product_eligible_v1(
          pr.name,
          pr.category,
          pr.classification_status
        )
        AND (
          v_q IS NULL
          OR pr.name ILIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR COALESCE(pr.brand, '') ILIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR COALESCE(pr.sku, '') ILIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR COALESCE(pr.ean, '') ILIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR COALESCE(pr.national_code, '') ILIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR COALESCE(pr.category, '') ILIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR COALESCE(pr.subcategory, '') ILIKE '%' || v_q_like || '%' ESCAPE E'\\'
        )
      ORDER BY lower(pr.name), pr.id
      OFFSET v_offset
      LIMIT v_limit + 1
    ) q
  ) p;

  RETURN jsonb_build_object(
    'status', 'ok',
    'pharmacy_id', v_session.pharmacy_id,
    'catalog_mode', v_mode,
    'query', v_q,
    'offset', v_offset,
    'limit', v_limit,
    'has_more', v_has_more,
    'items', v_items
  );
END;
$$;

COMMENT ON FUNCTION public.ff_kiosk_search_products_v1(text, text, integer, integer) IS
  '130: búsqueda kiosko con offset/has_more sobre catálogo elegible completo (filtros 126).';

REVOKE ALL ON FUNCTION public.ff_kiosk_search_products_v1(text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_kiosk_search_products_v1(text, text, integer, integer)
  TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.ff_kiosk_create_order_v1(p_credential_hash text, p_items jsonb, p_client_request_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_session public.pharmacy_device_sessions%ROWTYPE;
  v_device public.pharmacy_devices%ROWTYPE;
  v_request_id text;
  v_existing public.pharmacy_orders%ROWTYPE;
  v_item jsonb;
  v_product_id uuid;
  v_qty integer;
  v_product public.pharmacy_products%ROWTYPE;
  v_line_total numeric(12, 2);
  v_total numeric(12, 2) := 0;
  v_next bigint;
  v_order_id uuid;
  v_display text;
  v_lines jsonb := '[]'::jsonb;
  v_seen uuid[] := ARRAY[]::uuid[];
  v_pending_count integer := 0;
BEGIN
  v_request_id := nullif(btrim(COALESCE(p_client_request_id, '')), '');
  IF v_request_id IS NULL OR length(v_request_id) > 128 THEN
    RETURN jsonb_build_object('status', 'invalid_request');
  END IF;

  IF p_credential_hash IS NULL OR length(btrim(p_credential_hash)) = 0 THEN
    RETURN jsonb_build_object('status', 'session_invalid');
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RETURN jsonb_build_object('status', 'empty_cart');
  END IF;

  IF jsonb_array_length(p_items) > 50 THEN
    RETURN jsonb_build_object('status', 'invalid_cart');
  END IF;

  SELECT *
  INTO v_session
  FROM public.pharmacy_device_sessions
  WHERE credential_hash = btrim(p_credential_hash)
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'session_invalid');
  END IF;

  IF v_session.revoked_at IS NOT NULL OR v_session.expires_at <= pg_catalog.now() THEN
    RETURN jsonb_build_object('status', 'session_revoked');
  END IF;

  SELECT *
  INTO v_device
  FROM public.pharmacy_devices
  WHERE id = v_session.device_id
  FOR UPDATE;

  IF NOT FOUND OR v_device.status <> 'active' OR v_device.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'session_revoked');
  END IF;

  IF v_device.pharmacy_id IS DISTINCT FROM v_session.pharmacy_id THEN
    RETURN jsonb_build_object('status', 'session_invalid');
  END IF;

  IF NOT public.ff_kiosk_pharmacy_runtime_allowed(v_session.pharmacy_id) THEN
    RETURN jsonb_build_object('status', 'commercially_blocked');
  END IF;

  SELECT *
  INTO v_existing
  FROM public.pharmacy_orders
  WHERE pharmacy_id = v_session.pharmacy_id
    AND client_request_id = v_request_id;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'status', 'ok',
      'idempotent', true,
      'order_id', v_existing.id,
      'pharmacy_id', v_existing.pharmacy_id,
      'order_number', v_existing.order_number,
      'display_number', v_existing.display_number,
      'order_status', v_existing.status,
      'payment_status', v_existing.payment_status,
      'total_amount', v_existing.total_amount,
      'currency', v_existing.currency,
      'created_at', v_existing.created_at
    );
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RETURN jsonb_build_object('status', 'invalid_cart');
    END IF;

    BEGIN
      v_product_id := NULLIF(btrim(COALESCE(v_item->>'product_id', '')), '')::uuid;
    EXCEPTION
      WHEN invalid_text_representation THEN
        RETURN jsonb_build_object('status', 'invalid_product');
    END;

    IF v_product_id IS NULL THEN
      RETURN jsonb_build_object('status', 'invalid_product');
    END IF;

    IF v_product_id = ANY (v_seen) THEN
      RETURN jsonb_build_object('status', 'duplicate_product_in_cart');
    END IF;
    v_seen := array_append(v_seen, v_product_id);

    BEGIN
      v_qty := (v_item->>'quantity')::integer;
    EXCEPTION
      WHEN others THEN
        RETURN jsonb_build_object('status', 'invalid_quantity');
    END;

    IF v_qty IS NULL OR v_qty < 1 OR v_qty > 99 THEN
      RETURN jsonb_build_object('status', 'invalid_quantity');
    END IF;

    SELECT *
    INTO v_product
    FROM public.pharmacy_products
    WHERE id = v_product_id
    FOR SHARE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object(
        'status', 'product_not_found',
        'product_id', v_product_id
      );
    END IF;

    IF v_product.pharmacy_id IS DISTINCT FROM v_session.pharmacy_id THEN
      RETURN jsonb_build_object(
        'status', 'product_wrong_pharmacy',
        'product_id', v_product_id
      );
    END IF;

    IF v_product.is_active IS NOT TRUE THEN
      RETURN jsonb_build_object(
        'status', 'product_inactive',
        'product_id', v_product_id
      );
    END IF;

    -- 143: no pedidos kiosko de no elegibles / unavailable / fuera de modo catálogo.
    IF COALESCE(v_product.availability_status::text, '') = 'unavailable' THEN
      RETURN jsonb_build_object(
        'status', 'product_unavailable',
        'product_id', v_product_id
      );
    END IF;

    IF NOT public.ff_public_catalog_product_eligible_v1(
      v_product.name,
      v_product.category,
      COALESCE(v_product.classification_status::text, '')
    ) THEN
      RETURN jsonb_build_object(
        'status', 'product_not_requestable',
        'product_id', v_product_id
      );
    END IF;

    IF NOT public.ff_customer_catalog_product_visible_v1(v_product.source, public.ff_pharmacy_catalog_mode(v_session.pharmacy_id), v_product.stock) THEN
      RETURN jsonb_build_object(
        'status', 'product_not_requestable',
        'product_id', v_product_id
      );
    END IF;

    -- PVP 0 = pendiente de valoración (no gratuito implícito).
    IF v_product.price IS NULL OR v_product.price < 0 THEN
      RETURN jsonb_build_object(
        'status', 'invalid_cart',
        'product_id', v_product_id
      );
    END IF;

    IF v_product.price = 0 THEN
      v_pending_count := v_pending_count + 1;
    END IF;

    v_line_total := round(v_product.price * v_qty, 2);
    v_total := v_total + v_line_total;

    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'product_name', v_product.name,
        'quantity', v_qty,
        'unit_price', v_product.price,
        'line_total', v_line_total
      )
    );
  END LOOP;

  -- Permite total 0 si hay líneas (todas pendientes de valoración).
  IF v_total < 0 THEN
    RETURN jsonb_build_object('status', 'invalid_total');
  END IF;

  IF jsonb_array_length(v_lines) = 0 THEN
    RETURN jsonb_build_object('status', 'empty_cart');
  END IF;

  INSERT INTO public.pharmacy_order_counters (pharmacy_id, last_number, updated_at)
  VALUES (v_session.pharmacy_id, 0, pg_catalog.now())
  ON CONFLICT (pharmacy_id) DO NOTHING;

  UPDATE public.pharmacy_order_counters
  SET
    last_number = last_number + 1,
    updated_at = pg_catalog.now()
  WHERE pharmacy_id = v_session.pharmacy_id
  RETURNING last_number INTO v_next;

  v_display := lpad(v_next::text, 4, '0');

  INSERT INTO public.pharmacy_orders (
    pharmacy_id,
    order_number,
    display_number,
    source,
    device_id,
    device_session_id,
    status,
    payment_status,
    total_amount,
    currency,
    client_request_id
  )
  VALUES (
    v_session.pharmacy_id,
    v_next,
    v_display,
    'kiosk',
    v_device.id,
    v_session.id,
    'pending_payment',
    'unpaid',
    v_total,
    'EUR',
    v_request_id
  )
  RETURNING id INTO v_order_id;

  INSERT INTO public.pharmacy_order_items (
    order_id,
    pharmacy_id,
    product_id,
    product_name,
    quantity,
    unit_price,
    line_total,
    price_pending
  )
  SELECT
    v_order_id,
    v_session.pharmacy_id,
    (elem->>'product_id')::uuid,
    elem->>'product_name',
    (elem->>'quantity')::integer,
    (elem->>'unit_price')::numeric,
    (elem->>'line_total')::numeric,
    ((elem->>'unit_price')::numeric = 0)
  FROM jsonb_array_elements(v_lines) AS elem;

  UPDATE public.pharmacy_device_sessions
  SET last_seen_at = pg_catalog.now()
  WHERE id = v_session.id;

  UPDATE public.pharmacy_devices
  SET last_seen_at = pg_catalog.now()
  WHERE id = v_device.id;

  RETURN jsonb_build_object(
    'status', 'ok',
    'idempotent', false,
    'order_id', v_order_id,
    'pharmacy_id', v_session.pharmacy_id,
    'order_number', v_next,
    'display_number', v_display,
    'order_status', 'pending_payment',
    'payment_status', 'unpaid',
    'total_amount', v_total,
    'currency', 'EUR',
    'items', v_lines,
    'pending_valuation_lines', v_pending_count
  );
END;
$function$;

COMMENT ON FUNCTION public.ff_kiosk_create_order_v1(text, jsonb, text) IS
  '106/143: crea pedido kiosko; rechaza no elegibles (Rx/EFG), unavailable y fuera de catalog_mode.';

CREATE OR REPLACE FUNCTION public.ff_public_catalog_product_for_reorder_v1(
  p_public_id text,
  p_product_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_ep public.public_entrypoints%ROWTYPE;
  v_product public.pharmacy_products%ROWTYPE;
  v_requestable boolean;
  v_availability text;
BEGIN
  IF p_public_id IS NULL OR btrim(p_public_id) = '' OR p_product_id IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  SELECT *
  INTO v_ep
  FROM public.public_entrypoints pe
  WHERE pe.public_id = lower(btrim(p_public_id))
    AND pe.purpose = 'pharmacy_home'
  LIMIT 1;

  IF NOT FOUND OR COALESCE(v_ep.is_active, false) IS NOT TRUE THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT *
  INTO v_product
  FROM public.pharmacy_products pr
  WHERE pr.id = p_product_id
    AND pr.pharmacy_id = v_ep.pharmacy_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'product_not_found');
  END IF;

  IF NOT public.ff_public_catalog_product_eligible_v1(
    v_product.name,
    v_product.category,
    COALESCE(v_product.classification_status::text, '')
  ) THEN
    RETURN jsonb_build_object(
      'status', 'not_eligible',
      'reason', 'excluded_or_medicine'
    );
  END IF;

  v_availability := COALESCE(v_product.availability_status::text, 'confirm_with_pharmacy');
  IF lower(v_availability) = 'unavailable' THEN
    RETURN jsonb_build_object(
      'status', 'not_eligible',
      'reason', 'unavailable',
      'product', jsonb_build_object(
        'id', v_product.id,
        'name', v_product.name
      )
    );
  END IF;

  IF NOT public.ff_customer_catalog_product_visible_v1(
    v_product.source,
    public.ff_pharmacy_catalog_mode(v_ep.pharmacy_id),
    v_product.stock
  ) THEN
    RETURN jsonb_build_object(
      'status', 'not_eligible',
      'reason', 'not_in_active_catalog',
      'product', jsonb_build_object(
        'id', v_product.id,
        'name', v_product.name
      )
    );
  END IF;

  v_requestable := true;

  RETURN jsonb_build_object(
    'status', 'ok',
    'product', jsonb_build_object(
      'id', v_product.id,
      'name', v_product.name,
      'brand', NULLIF(btrim(v_product.brand), ''),
      'category', NULLIF(btrim(v_product.category), ''),
      'subcategory', NULLIF(btrim(v_product.subcategory), ''),
      'availabilityStatus', v_availability,
      'requestable', v_requestable,
      'pharmacyId', v_ep.pharmacy_id,
      'pharmacyPublicId', v_ep.public_id
    )
  );
END;
$$;

COMMENT ON FUNCTION public.ff_public_catalog_product_for_reorder_v1(text, uuid) IS
  '133: comprueba elegibilidad de producto para volver a solicitar (sin precios).';

REVOKE ALL ON FUNCTION public.ff_public_catalog_product_for_reorder_v1(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_public_catalog_product_for_reorder_v1(text, uuid)
  TO anon, authenticated, service_role;

-- Comprueba Integral sin escribir en ella. En bases sin esa farmacia no hace nada.
-- No hay UPDATE ni DELETE: Aurelia no se modifica y los productos importados se conservan.
DO $$
DECLARE
  v_id uuid;
  v_mode text;
  v_import integer;
BEGIN
  SELECT p.id, s.catalog_mode
  INTO v_id, v_mode
  FROM public.pharmacies p
  JOIN public.pharmacy_settings s ON s.pharmacy_id = p.id
  WHERE p.name = 'Farmacia Integral'
    AND p.id <> '82b2bfde-f7e2-4ae8-9ee0-6b11df24400e'
  LIMIT 1;

  IF v_id IS NULL THEN
    RAISE NOTICE '147: Farmacia Integral no está en esta base';
    RETURN;
  END IF;

  IF v_mode IS DISTINCT FROM 'own' THEN
    RAISE EXCEPTION '147: Farmacia Integral debe conservar el catálogo propio'
      USING ERRCODE = '23514';
  END IF;

  SELECT count(*)::integer INTO v_import
  FROM public.pharmacy_products pp
  WHERE pp.pharmacy_id = v_id
    AND pp.source = 'import';

  IF v_import < 1 THEN
    RAISE EXCEPTION '147: Farmacia Integral debe conservar sus productos importados'
      USING ERRCODE = '23514';
  END IF;
END $$;
