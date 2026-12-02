-- =============================================================================
-- 121_customer_portal_consults_kiosk_block_v1.sql
-- Bloque 3B: consultas digitales solo en área cliente autenticada.
-- - Bloquea nuevas altas desde kiosko (RPC).
-- - RPCs portal: create + list (TTL respuesta 7 días; sin sesión kiosko).
-- - Listado farmacia: answered_by + zona horaria explícita en comentarios.
-- Idempotente. Solo staging hasta autorización.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Kiosko: no aceptar nuevas consultas digitales
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_kiosk_assistant_create_consult_v1(
  p_credential_hash text,
  p_message text,
  p_client_request_id text,
  p_turn_token_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  -- Conserva firma; no crea filas nuevas. Históricas intactas.
  RETURN jsonb_build_object(
    'status', 'consults_disabled',
    'reason', 'kiosk_counter_only'
  );
END;
$$;

COMMENT ON FUNCTION public.ff_kiosk_assistant_create_consult_v1(text, text, text, text) IS
  'Kiosko: bloqueado (02/12/2026). Atención presencial; canal digital solo customer_portal.';

-- -----------------------------------------------------------------------------
-- 2) Portal: crear consulta (auth.uid = customer_profile_id)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_customer_assistant_create_consult_v1(
  p_public_id text,
  p_message text,
  p_client_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_res record;
  v_msg text := btrim(coalesce(p_message, ''));
  v_req text := btrim(coalesce(p_client_request_id, ''));
  v_existing public.pharmacy_assistant_consultations%ROWTYPE;
  v_turn_id uuid;
  v_token_hash text;
  v_next bigint;
  v_id uuid;
  v_code text;
  v_expires timestamptz;
  v_retain timestamptz;
  v_count_hour integer;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthorized');
  END IF;

  SELECT * INTO v_res FROM public.ff_customer_assistant_resolve_public_(p_public_id);
  IF v_res.out_status IS DISTINCT FROM 'ok' THEN
    RETURN jsonb_build_object('status', v_res.out_status);
  END IF;

  IF NOT public.ff_pharmacy_assistant_consults_enabled(v_res.out_pharmacy_id) THEN
    RETURN jsonb_build_object('status', 'consults_disabled');
  END IF;

  IF v_msg = '' OR length(v_msg) > 500 THEN
    RETURN jsonb_build_object('status', 'invalid_message');
  END IF;
  IF v_req = '' OR length(v_req) > 128 THEN
    RETURN jsonb_build_object('status', 'invalid_request');
  END IF;

  -- Idempotencia por cliente + request
  SELECT * INTO v_existing
  FROM public.pharmacy_assistant_consultations c
  WHERE c.pharmacy_id = v_res.out_pharmacy_id
    AND c.channel = 'customer_portal'
    AND c.customer_profile_id = v_uid
    AND c.client_request_id = v_req
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'status', 'ok',
      'idempotent', true,
      'consult', jsonb_build_object(
        'id', v_existing.id,
        'display_code', v_existing.display_code,
        'consult_status', v_existing.status,
        'channel', 'customer_portal',
        'expires_at', v_existing.expires_at
      )
    );
  END IF;

  SELECT count(*)::integer INTO v_count_hour
  FROM public.pharmacy_assistant_consultations c
  WHERE c.pharmacy_id = v_res.out_pharmacy_id
    AND c.channel = 'customer_portal'
    AND c.customer_profile_id = v_uid
    AND c.created_at > pg_catalog.now() - interval '1 hour';

  IF v_count_hour >= 10 THEN
    RETURN jsonb_build_object('status', 'rate_limited', 'scope', 'customer');
  END IF;

  v_token_hash := encode(
    extensions.digest(
      (v_uid::text || ':' || v_res.out_pharmacy_id::text || ':portal')::bytea,
      'sha256'
    ),
    'hex'
  );

  INSERT INTO public.pharmacy_assistant_client_turns (
    pharmacy_id,
    channel,
    customer_profile_id,
    token_hash,
    status,
    expires_at
  ) VALUES (
    v_res.out_pharmacy_id,
    'customer_portal',
    v_uid,
    v_token_hash,
    'active',
    pg_catalog.now() + interval '30 days'
  )
  ON CONFLICT (token_hash) DO UPDATE
    SET status = 'active',
        expires_at = greatest(
          public.pharmacy_assistant_client_turns.expires_at,
          pg_catalog.now() + interval '30 days'
        ),
        updated_at = pg_catalog.now()
  RETURNING id INTO v_turn_id;

  INSERT INTO public.pharmacy_assistant_consult_counters (pharmacy_id, last_number)
  VALUES (v_res.out_pharmacy_id, 0)
  ON CONFLICT (pharmacy_id) DO NOTHING;

  UPDATE public.pharmacy_assistant_consult_counters
  SET last_number = last_number + 1,
      updated_at = pg_catalog.now()
  WHERE pharmacy_id = v_res.out_pharmacy_id
  RETURNING last_number INTO v_next;

  v_code := 'C-' || lpad(v_next::text, 4, '0');
  -- Portal: ventana de respuesta 7 días (no TTL kiosko 2h).
  v_expires := pg_catalog.now() + interval '7 days';
  v_retain := pg_catalog.now() + interval '30 days';
  v_id := gen_random_uuid();

  INSERT INTO public.pharmacy_assistant_consultations (
    id,
    pharmacy_id,
    channel,
    client_turn_id,
    customer_profile_id,
    consult_number,
    display_code,
    client_message,
    status,
    client_request_id,
    expires_at,
    retain_until
  ) VALUES (
    v_id,
    v_res.out_pharmacy_id,
    'customer_portal',
    v_turn_id,
    v_uid,
    v_next,
    v_code,
    v_msg,
    'pending',
    v_req,
    v_expires,
    v_retain
  );

  RETURN jsonb_build_object(
    'status', 'ok',
    'idempotent', false,
    'consult', jsonb_build_object(
      'id', v_id,
      'display_code', v_code,
      'consult_status', 'pending',
      'channel', 'customer_portal',
      'expires_at', v_expires
    )
  );
END;
$$;

COMMENT ON FUNCTION public.ff_customer_assistant_create_consult_v1(text, text, text) IS
  'Portal cliente autenticado: crea consulta digital. TTL respuesta 7d.';

REVOKE ALL ON FUNCTION public.ff_customer_assistant_create_consult_v1(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_customer_assistant_create_consult_v1(text, text, text)
  TO authenticated;

-- -----------------------------------------------------------------------------
-- 3) Portal: listar mis consultas
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_customer_assistant_list_consults_v1(
  p_public_id text,
  p_limit integer DEFAULT 40
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_res record;
  v_limit integer := greatest(1, least(coalesce(p_limit, 40), 80));
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthorized');
  END IF;

  SELECT * INTO v_res FROM public.ff_customer_assistant_resolve_public_(p_public_id);
  IF v_res.out_status IS DISTINCT FROM 'ok' THEN
    RETURN jsonb_build_object('status', v_res.out_status);
  END IF;

  -- No caducar portal a las 2h; solo pending con expires_at pasado (7d).
  UPDATE public.pharmacy_assistant_consultations
  SET status = 'expired'
  WHERE pharmacy_id = v_res.out_pharmacy_id
    AND channel = 'customer_portal'
    AND customer_profile_id = v_uid
    AND status = 'pending'
    AND expires_at <= pg_catalog.now();

  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.created_at DESC), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT
      c.id,
      c.pharmacy_id,
      c.channel,
      c.display_code,
      c.client_message,
      c.status,
      c.pharmacist_reply,
      c.answered_at,
      c.resolved_at,
      c.expires_at,
      c.created_at,
      c.updated_at
    FROM public.pharmacy_assistant_consultations c
    WHERE c.pharmacy_id = v_res.out_pharmacy_id
      AND c.channel = 'customer_portal'
      AND c.customer_profile_id = v_uid
      AND c.retain_until > pg_catalog.now()
    ORDER BY c.created_at DESC
    LIMIT v_limit
  ) x;

  RETURN jsonb_build_object('status', 'ok', 'consults', v_rows);
END;
$$;

REVOKE ALL ON FUNCTION public.ff_customer_assistant_list_consults_v1(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_customer_assistant_list_consults_v1(text, integer)
  TO authenticated;

-- -----------------------------------------------------------------------------
-- 4) Farmacia list: incluir answered_by (nombre vía join profiles)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_pharmacy_assistant_list_consults_v1(
  p_pharmacy_id uuid,
  p_status text DEFAULT NULL,
  p_limit integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 100));
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthorized');
  END IF;
  IF p_pharmacy_id IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  -- Sin platform.pharmacies.read suelto (evita SuperAdmin Comercial solo lectura).
  IF NOT (
    public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_can_read_pharmacy_operational(p_pharmacy_id)
      AND public.ff_has_pharmacy_permission(p_pharmacy_id, 'assistant.consults.view')
    )
  ) THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  UPDATE public.pharmacy_assistant_consultations
  SET status = 'expired'
  WHERE pharmacy_id = p_pharmacy_id
    AND status = 'pending'
    AND expires_at <= pg_catalog.now();

  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.created_at DESC), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT
      c.id,
      c.pharmacy_id,
      c.channel,
      c.display_code,
      c.client_message,
      c.status,
      c.pharmacist_reply,
      c.answered_by,
      coalesce(nullif(btrim(p.full_name), ''), p.email) AS answered_by_name,
      c.answered_at,
      c.resolved_at,
      c.expires_at,
      c.created_at,
      c.updated_at
    FROM public.pharmacy_assistant_consultations c
    LEFT JOIN public.profiles p ON p.id = c.answered_by
    WHERE c.pharmacy_id = p_pharmacy_id
      AND c.retain_until > pg_catalog.now()
      AND (
        p_status IS NULL
        OR btrim(p_status) = ''
        OR p_status = 'all'
        OR c.status = p_status
      )
    ORDER BY c.created_at DESC
    LIMIT v_limit
  ) x;

  RETURN jsonb_build_object('status', 'ok', 'consults', v_rows);
END;
$$;
