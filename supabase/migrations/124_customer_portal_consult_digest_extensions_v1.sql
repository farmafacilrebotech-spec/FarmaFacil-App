-- =============================================================================
-- 124 — Fix P1 consultas portal (STAGING 02/12/2026)
-- Causa raíz: ff_customer_assistant_create_consult_v1 usa search_path =
--   pg_catalog, public pero digest() vive en schema extensions →
--   "function digest(text, unknown) does not exist" → error genérico en UI.
-- Solución: calificar extensions.digest(...).
-- =============================================================================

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
  'Portal cliente autenticado: crea consulta digital. TTL 7d. digest via extensions.';

REVOKE ALL ON FUNCTION public.ff_customer_assistant_create_consult_v1(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_customer_assistant_create_consult_v1(text, text, text)
  TO authenticated;
