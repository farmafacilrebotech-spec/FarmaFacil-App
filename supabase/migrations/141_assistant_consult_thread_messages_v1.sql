-- =============================================================================
-- 141 — Consultas bidireccionales (hilo de mensajes) — STAGING
-- Extiende pharmacy_assistant_consultations sin sistema paralelo.
-- Conserva client_message / pharmacist_reply (denormalizados) y estados
-- pending | answered | resolved | expired.
--   pending   = pendiente de respuesta del farmacéutico
--   answered  = respondida (conversación abierta; última del farmacéutico)
--   resolved  = finalizada
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Tabla de mensajes
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pharmacy_assistant_consult_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  consult_id uuid NOT NULL
    REFERENCES public.pharmacy_assistant_consultations(id) ON DELETE CASCADE,
  pharmacy_id uuid NOT NULL
    REFERENCES public.pharmacies(id) ON DELETE CASCADE,
  author_role text NOT NULL
    CHECK (author_role IN ('customer', 'pharmacist')),
  author_profile_id uuid NULL,
  body text NOT NULL
    CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS pharmacy_assistant_consult_messages_consult_created_idx
  ON public.pharmacy_assistant_consult_messages (consult_id, created_at ASC);

CREATE INDEX IF NOT EXISTS pharmacy_assistant_consult_messages_pharmacy_created_idx
  ON public.pharmacy_assistant_consult_messages (pharmacy_id, created_at DESC);

COMMENT ON TABLE public.pharmacy_assistant_consult_messages IS
  'Hilo de mensajes de una consulta al farmacéutico (portal).';

ALTER TABLE public.pharmacy_assistant_consult_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pharmacy_assistant_consult_messages_select_staff
  ON public.pharmacy_assistant_consult_messages;
CREATE POLICY pharmacy_assistant_consult_messages_select_staff
  ON public.pharmacy_assistant_consult_messages
  FOR SELECT
  USING (
    public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_can_read_pharmacy_operational(pharmacy_id)
      AND public.ff_has_pharmacy_permission(pharmacy_id, 'assistant.consults.view')
    )
  );

REVOKE ALL ON TABLE public.pharmacy_assistant_consult_messages FROM PUBLIC;
GRANT SELECT ON TABLE public.pharmacy_assistant_consult_messages
  TO authenticated, service_role;
GRANT INSERT, UPDATE, DELETE ON TABLE public.pharmacy_assistant_consult_messages
  TO service_role;

-- -----------------------------------------------------------------------------
-- 2) Lecturas + denormalizados en cabecera
-- -----------------------------------------------------------------------------
ALTER TABLE public.pharmacy_assistant_consultations
  ADD COLUMN IF NOT EXISTS pharmacy_last_read_at timestamptz,
  ADD COLUMN IF NOT EXISTS customer_last_read_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_message_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_message_preview text,
  ADD COLUMN IF NOT EXISTS last_author_role text
    CHECK (
      last_author_role IS NULL
      OR last_author_role IN ('customer', 'pharmacist')
    );

COMMENT ON COLUMN public.pharmacy_assistant_consultations.pharmacy_last_read_at IS
  'Marca de lectura del personal de farmacia (unread).';
COMMENT ON COLUMN public.pharmacy_assistant_consultations.customer_last_read_at IS
  'Marca de lectura del cliente (unread).';

-- -----------------------------------------------------------------------------
-- 3) Backfill mensajes desde filas existentes
-- -----------------------------------------------------------------------------
INSERT INTO public.pharmacy_assistant_consult_messages (
  consult_id, pharmacy_id, author_role, author_profile_id, body, created_at
)
SELECT
  c.id,
  c.pharmacy_id,
  'customer',
  c.customer_profile_id,
  c.client_message,
  c.created_at
FROM public.pharmacy_assistant_consultations c
WHERE c.client_message IS NOT NULL
  AND btrim(c.client_message) <> ''
  AND NOT EXISTS (
    SELECT 1
    FROM public.pharmacy_assistant_consult_messages m
    WHERE m.consult_id = c.id
      AND m.author_role = 'customer'
      AND m.created_at = c.created_at
  );

INSERT INTO public.pharmacy_assistant_consult_messages (
  consult_id, pharmacy_id, author_role, author_profile_id, body, created_at
)
SELECT
  c.id,
  c.pharmacy_id,
  'pharmacist',
  c.answered_by,
  c.pharmacist_reply,
  coalesce(c.answered_at, c.updated_at, c.created_at)
FROM public.pharmacy_assistant_consultations c
WHERE c.pharmacist_reply IS NOT NULL
  AND btrim(c.pharmacist_reply) <> ''
  AND NOT EXISTS (
    SELECT 1
    FROM public.pharmacy_assistant_consult_messages m
    WHERE m.consult_id = c.id
      AND m.author_role = 'pharmacist'
      AND m.body = c.pharmacist_reply
  );

UPDATE public.pharmacy_assistant_consultations c
SET
  last_message_at = x.created_at,
  last_message_preview = left(x.body, 180),
  last_author_role = x.author_role,
  pharmacy_last_read_at = coalesce(c.pharmacy_last_read_at, c.updated_at, c.created_at),
  customer_last_read_at = coalesce(c.customer_last_read_at, c.updated_at, c.created_at)
FROM (
  SELECT DISTINCT ON (m.consult_id)
    m.consult_id,
    m.created_at,
    m.body,
    m.author_role
  FROM public.pharmacy_assistant_consult_messages m
  ORDER BY m.consult_id, m.created_at DESC
) x
WHERE c.id = x.consult_id;

-- -----------------------------------------------------------------------------
-- 4) Helper interno: append mensaje + actualizar cabecera
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_assistant_consult_append_message_(
  p_consult_id uuid,
  p_pharmacy_id uuid,
  p_author_role text,
  p_author_profile_id uuid,
  p_body text,
  p_next_status text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_id uuid;
  v_body text := btrim(coalesce(p_body, ''));
BEGIN
  IF v_body = '' OR length(v_body) > 2000 THEN
    RAISE EXCEPTION 'invalid_message_body';
  END IF;
  IF p_author_role NOT IN ('customer', 'pharmacist') THEN
    RAISE EXCEPTION 'invalid_author_role';
  END IF;

  INSERT INTO public.pharmacy_assistant_consult_messages (
    consult_id, pharmacy_id, author_role, author_profile_id, body
  ) VALUES (
    p_consult_id, p_pharmacy_id, p_author_role, p_author_profile_id, v_body
  )
  RETURNING id INTO v_id;

  UPDATE public.pharmacy_assistant_consultations
  SET
    status = p_next_status,
    updated_at = pg_catalog.now(),
    last_message_at = pg_catalog.now(),
    last_message_preview = left(v_body, 180),
    last_author_role = p_author_role,
    pharmacist_reply = CASE
      WHEN p_author_role = 'pharmacist' THEN v_body
      ELSE pharmacist_reply
    END,
    answered_by = CASE
      WHEN p_author_role = 'pharmacist' THEN p_author_profile_id
      ELSE answered_by
    END,
    answered_at = CASE
      WHEN p_author_role = 'pharmacist' THEN pg_catalog.now()
      ELSE answered_at
    END,
    -- Quien escribe ya ha leído hasta este mensaje.
    pharmacy_last_read_at = CASE
      WHEN p_author_role = 'pharmacist' THEN pg_catalog.now()
      ELSE pharmacy_last_read_at
    END,
    customer_last_read_at = CASE
      WHEN p_author_role = 'customer' THEN pg_catalog.now()
      ELSE customer_last_read_at
    END,
    resolved_by = CASE WHEN p_next_status = 'resolved' THEN resolved_by ELSE NULL END,
    resolved_at = CASE WHEN p_next_status = 'resolved' THEN resolved_at ELSE NULL END
  WHERE id = p_consult_id;

  -- Si reabrimos vía append, limpiar cierre.
  IF p_next_status IN ('pending', 'answered') THEN
    UPDATE public.pharmacy_assistant_consultations
    SET resolved_by = NULL, resolved_at = NULL
    WHERE id = p_consult_id
      AND resolved_at IS NOT NULL;
  END IF;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.ff_assistant_consult_append_message_(uuid, uuid, text, uuid, text, text)
  FROM PUBLIC;

-- -----------------------------------------------------------------------------
-- 5) Crear consulta portal: primer mensaje en hilo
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
    pharmacy_id, channel, customer_profile_id, token_hash, status, expires_at
  ) VALUES (
    v_res.out_pharmacy_id, 'customer_portal', v_uid, v_token_hash, 'active',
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
  SET last_number = last_number + 1, updated_at = pg_catalog.now()
  WHERE pharmacy_id = v_res.out_pharmacy_id
  RETURNING last_number INTO v_next;

  v_code := 'C-' || lpad(v_next::text, 4, '0');
  v_expires := pg_catalog.now() + interval '7 days';
  v_retain := pg_catalog.now() + interval '30 days';
  v_id := gen_random_uuid();

  INSERT INTO public.pharmacy_assistant_consultations (
    id, pharmacy_id, channel, client_turn_id, customer_profile_id,
    consult_number, display_code, client_message, status, client_request_id,
    expires_at, retain_until,
    last_message_at, last_message_preview, last_author_role,
    customer_last_read_at
  ) VALUES (
    v_id, v_res.out_pharmacy_id, 'customer_portal', v_turn_id, v_uid,
    v_next, v_code, v_msg, 'pending', v_req, v_expires, v_retain,
    pg_catalog.now(), left(v_msg, 180), 'customer',
    pg_catalog.now()
  );

  INSERT INTO public.pharmacy_assistant_consult_messages (
    consult_id, pharmacy_id, author_role, author_profile_id, body
  ) VALUES (
    v_id, v_res.out_pharmacy_id, 'customer', v_uid, v_msg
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

REVOKE ALL ON FUNCTION public.ff_customer_assistant_create_consult_v1(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_customer_assistant_create_consult_v1(text, text, text)
  TO authenticated;

-- -----------------------------------------------------------------------------
-- 6) Farmacéutico: responder = añadir mensaje (no cierra)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_pharmacy_assistant_reply_consult_v1(
  p_pharmacy_id uuid,
  p_consult_id uuid,
  p_reply text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_reply text := btrim(coalesce(p_reply, ''));
  v_row public.pharmacy_assistant_consultations%ROWTYPE;
  v_msg_id uuid;
  v_next_status text;
  v_late boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthorized');
  END IF;
  IF p_pharmacy_id IS NULL OR p_consult_id IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  IF NOT (
    public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_can_read_pharmacy_operational(p_pharmacy_id)
      AND public.ff_has_pharmacy_permission(p_pharmacy_id, 'assistant.consults.manage')
    )
  ) THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  IF v_reply = '' OR length(v_reply) > 2000 THEN
    RETURN jsonb_build_object('status', 'invalid_reply');
  END IF;

  SELECT * INTO v_row
  FROM public.pharmacy_assistant_consultations c
  WHERE c.id = p_consult_id
  FOR UPDATE;

  IF NOT FOUND OR v_row.pharmacy_id IS DISTINCT FROM p_pharmacy_id THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_row.retain_until <= pg_catalog.now() THEN
    RETURN jsonb_build_object('status', 'retained_expired');
  END IF;

  IF v_row.status = 'resolved' THEN
    RETURN jsonb_build_object('status', 'already_resolved');
  END IF;

  IF v_row.status = 'expired'
     OR (v_row.status = 'pending' AND v_row.expires_at <= pg_catalog.now()) THEN
    v_next_status := 'expired';
    v_late := true;
  ELSE
    -- Conversación abierta: respondida, no finalizada.
    v_next_status := 'answered';
  END IF;

  v_msg_id := public.ff_assistant_consult_append_message_(
    v_row.id, p_pharmacy_id, 'pharmacist', v_uid, v_reply, v_next_status
  );

  RETURN jsonb_build_object(
    'status', 'ok',
    'late', v_late,
    'consult_status', v_next_status,
    'channel', v_row.channel,
    'message_id', v_msg_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ff_pharmacy_assistant_reply_consult_v1(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_pharmacy_assistant_reply_consult_v1(uuid, uuid, text)
  TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 7) Cliente: mensaje de seguimiento
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_customer_assistant_append_consult_message_v1(
  p_public_id text,
  p_consult_id uuid,
  p_message text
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
  v_row public.pharmacy_assistant_consultations%ROWTYPE;
  v_msg_id uuid;
  v_count_hour integer;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthorized');
  END IF;
  IF p_consult_id IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  SELECT * INTO v_res FROM public.ff_customer_assistant_resolve_public_(p_public_id);
  IF v_res.out_status IS DISTINCT FROM 'ok' THEN
    RETURN jsonb_build_object('status', v_res.out_status);
  END IF;

  IF v_msg = '' OR length(v_msg) > 500 THEN
    RETURN jsonb_build_object('status', 'invalid_message');
  END IF;

  SELECT count(*)::integer INTO v_count_hour
  FROM public.pharmacy_assistant_consult_messages m
  JOIN public.pharmacy_assistant_consultations c ON c.id = m.consult_id
  WHERE c.pharmacy_id = v_res.out_pharmacy_id
    AND c.customer_profile_id = v_uid
    AND m.author_role = 'customer'
    AND m.created_at > pg_catalog.now() - interval '1 hour';

  IF v_count_hour >= 30 THEN
    RETURN jsonb_build_object('status', 'rate_limited', 'scope', 'customer');
  END IF;

  SELECT * INTO v_row
  FROM public.pharmacy_assistant_consultations c
  WHERE c.id = p_consult_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_row.pharmacy_id IS DISTINCT FROM v_res.out_pharmacy_id
     OR v_row.channel IS DISTINCT FROM 'customer_portal'
     OR v_row.customer_profile_id IS DISTINCT FROM v_uid THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_row.retain_until <= pg_catalog.now() THEN
    RETURN jsonb_build_object('status', 'retained_expired');
  END IF;

  IF v_row.status = 'resolved' THEN
    RETURN jsonb_build_object('status', 'already_resolved');
  END IF;

  IF v_row.status = 'expired' THEN
    RETURN jsonb_build_object('status', 'expired');
  END IF;

  -- Seguimiento del cliente ⇒ vuelve a pendiente de farmacéutico.
  v_msg_id := public.ff_assistant_consult_append_message_(
    v_row.id, v_row.pharmacy_id, 'customer', v_uid, v_msg, 'pending'
  );

  RETURN jsonb_build_object(
    'status', 'ok',
    'consult_status', 'pending',
    'message_id', v_msg_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ff_customer_assistant_append_consult_message_v1(text, uuid, text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_customer_assistant_append_consult_message_v1(text, uuid, text)
  TO authenticated;

-- -----------------------------------------------------------------------------
-- 8) Reabrir consulta finalizada
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_pharmacy_assistant_reopen_consult_v1(
  p_pharmacy_id uuid,
  p_consult_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.pharmacy_assistant_consultations%ROWTYPE;
  v_next text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthorized');
  END IF;

  IF NOT (
    public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_can_read_pharmacy_operational(p_pharmacy_id)
      AND public.ff_has_pharmacy_permission(p_pharmacy_id, 'assistant.consults.manage')
    )
  ) THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  SELECT * INTO v_row
  FROM public.pharmacy_assistant_consultations c
  WHERE c.id = p_consult_id
  FOR UPDATE;

  IF NOT FOUND OR v_row.pharmacy_id IS DISTINCT FROM p_pharmacy_id THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_row.retain_until <= pg_catalog.now() THEN
    RETURN jsonb_build_object('status', 'retained_expired');
  END IF;

  IF v_row.status IS DISTINCT FROM 'resolved' THEN
    RETURN jsonb_build_object(
      'status', 'ok',
      'unchanged', true,
      'consult_status', v_row.status
    );
  END IF;

  v_next := CASE
    WHEN v_row.last_author_role = 'pharmacist' THEN 'answered'
    ELSE 'pending'
  END;

  UPDATE public.pharmacy_assistant_consultations
  SET
    status = v_next,
    resolved_at = NULL,
    resolved_by = NULL,
    updated_at = pg_catalog.now(),
    expires_at = greatest(expires_at, pg_catalog.now() + interval '7 days')
  WHERE id = v_row.id;

  RETURN jsonb_build_object(
    'status', 'ok',
    'unchanged', false,
    'consult_status', v_next
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ff_pharmacy_assistant_reopen_consult_v1(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_pharmacy_assistant_reopen_consult_v1(uuid, uuid)
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.ff_customer_assistant_reopen_consult_v1(
  p_public_id text,
  p_consult_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_res record;
  v_row public.pharmacy_assistant_consultations%ROWTYPE;
  v_next text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthorized');
  END IF;

  SELECT * INTO v_res FROM public.ff_customer_assistant_resolve_public_(p_public_id);
  IF v_res.out_status IS DISTINCT FROM 'ok' THEN
    RETURN jsonb_build_object('status', v_res.out_status);
  END IF;

  SELECT * INTO v_row
  FROM public.pharmacy_assistant_consultations c
  WHERE c.id = p_consult_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_row.pharmacy_id IS DISTINCT FROM v_res.out_pharmacy_id
     OR v_row.customer_profile_id IS DISTINCT FROM v_uid
     OR v_row.channel IS DISTINCT FROM 'customer_portal' THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_row.retain_until <= pg_catalog.now() THEN
    RETURN jsonb_build_object('status', 'retained_expired');
  END IF;

  IF v_row.status IS DISTINCT FROM 'resolved' THEN
    RETURN jsonb_build_object(
      'status', 'ok',
      'unchanged', true,
      'consult_status', v_row.status
    );
  END IF;

  v_next := CASE
    WHEN v_row.last_author_role = 'pharmacist' THEN 'answered'
    ELSE 'pending'
  END;

  UPDATE public.pharmacy_assistant_consultations
  SET
    status = v_next,
    resolved_at = NULL,
    resolved_by = NULL,
    updated_at = pg_catalog.now(),
    expires_at = greatest(expires_at, pg_catalog.now() + interval '7 days')
  WHERE id = v_row.id;

  RETURN jsonb_build_object(
    'status', 'ok',
    'unchanged', false,
    'consult_status', v_next
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ff_customer_assistant_reopen_consult_v1(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_customer_assistant_reopen_consult_v1(text, uuid)
  TO authenticated;

-- Cliente también puede finalizar (mismo efecto que resolve farmacia).
CREATE OR REPLACE FUNCTION public.ff_customer_assistant_resolve_consult_v1(
  p_public_id text,
  p_consult_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_res record;
  v_row public.pharmacy_assistant_consultations%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthorized');
  END IF;

  SELECT * INTO v_res FROM public.ff_customer_assistant_resolve_public_(p_public_id);
  IF v_res.out_status IS DISTINCT FROM 'ok' THEN
    RETURN jsonb_build_object('status', v_res.out_status);
  END IF;

  SELECT * INTO v_row
  FROM public.pharmacy_assistant_consultations c
  WHERE c.id = p_consult_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_row.pharmacy_id IS DISTINCT FROM v_res.out_pharmacy_id
     OR v_row.customer_profile_id IS DISTINCT FROM v_uid
     OR v_row.channel IS DISTINCT FROM 'customer_portal' THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_row.status = 'resolved' THEN
    RETURN jsonb_build_object(
      'status', 'ok',
      'unchanged', true,
      'consult_status', 'resolved'
    );
  END IF;

  IF v_row.pharmacist_reply IS NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.pharmacy_assistant_consult_messages m
       WHERE m.consult_id = v_row.id AND m.author_role = 'pharmacist'
     ) THEN
    RETURN jsonb_build_object('status', 'reply_required');
  END IF;

  UPDATE public.pharmacy_assistant_consultations
  SET
    status = 'resolved',
    resolved_at = pg_catalog.now(),
    resolved_by = v_uid,
    updated_at = pg_catalog.now(),
    customer_last_read_at = pg_catalog.now()
  WHERE id = v_row.id;

  RETURN jsonb_build_object(
    'status', 'ok',
    'unchanged', false,
    'consult_status', 'resolved'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ff_customer_assistant_resolve_consult_v1(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_customer_assistant_resolve_consult_v1(text, uuid)
  TO authenticated;

-- -----------------------------------------------------------------------------
-- 9) Hilo + marcar leído
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_pharmacy_assistant_get_consult_thread_v1(
  p_pharmacy_id uuid,
  p_consult_id uuid,
  p_mark_read boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.pharmacy_assistant_consultations%ROWTYPE;
  v_messages jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthorized');
  END IF;

  IF NOT (
    public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_can_read_pharmacy_operational(p_pharmacy_id)
      AND public.ff_has_pharmacy_permission(p_pharmacy_id, 'assistant.consults.view')
    )
  ) THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  SELECT * INTO v_row
  FROM public.pharmacy_assistant_consultations c
  WHERE c.id = p_consult_id AND c.pharmacy_id = p_pharmacy_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF coalesce(p_mark_read, true) THEN
    UPDATE public.pharmacy_assistant_consultations
    SET pharmacy_last_read_at = pg_catalog.now()
    WHERE id = v_row.id;
    v_row.pharmacy_last_read_at := pg_catalog.now();
  END IF;

  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.created_at ASC), '[]'::jsonb)
  INTO v_messages
  FROM (
    SELECT
      m.id,
      m.author_role,
      m.author_profile_id,
      CASE
        WHEN m.author_role = 'pharmacist' THEN coalesce(p.full_name, 'Farmacéutico')
        ELSE 'Cliente'
      END AS author_name,
      m.body,
      m.created_at
    FROM public.pharmacy_assistant_consult_messages m
    LEFT JOIN public.profiles p ON p.id = m.author_profile_id
    WHERE m.consult_id = v_row.id
    ORDER BY m.created_at ASC
    LIMIT 500
  ) x;

  RETURN jsonb_build_object(
    'status', 'ok',
    'consult', jsonb_build_object(
      'id', v_row.id,
      'display_code', v_row.display_code,
      'consult_status', v_row.status,
      'channel', v_row.channel,
      'created_at', v_row.created_at,
      'resolved_at', v_row.resolved_at,
      'expires_at', v_row.expires_at
    ),
    'messages', v_messages
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ff_pharmacy_assistant_get_consult_thread_v1(uuid, uuid, boolean)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_pharmacy_assistant_get_consult_thread_v1(uuid, uuid, boolean)
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.ff_customer_assistant_get_consult_thread_v1(
  p_public_id text,
  p_consult_id uuid,
  p_mark_read boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_res record;
  v_row public.pharmacy_assistant_consultations%ROWTYPE;
  v_messages jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthorized');
  END IF;

  SELECT * INTO v_res FROM public.ff_customer_assistant_resolve_public_(p_public_id);
  IF v_res.out_status IS DISTINCT FROM 'ok' THEN
    RETURN jsonb_build_object('status', v_res.out_status);
  END IF;

  SELECT * INTO v_row
  FROM public.pharmacy_assistant_consultations c
  WHERE c.id = p_consult_id
    AND c.pharmacy_id = v_res.out_pharmacy_id
    AND c.customer_profile_id = v_uid
    AND c.channel = 'customer_portal';

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF coalesce(p_mark_read, true) THEN
    UPDATE public.pharmacy_assistant_consultations
    SET customer_last_read_at = pg_catalog.now()
    WHERE id = v_row.id;
  END IF;

  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.created_at ASC), '[]'::jsonb)
  INTO v_messages
  FROM (
    SELECT
      m.id,
      m.author_role,
      m.body,
      m.created_at,
      CASE
        WHEN m.author_role = 'pharmacist' THEN 'Farmacéutico'
        ELSE 'Tú'
      END AS author_name
    FROM public.pharmacy_assistant_consult_messages m
    WHERE m.consult_id = v_row.id
    ORDER BY m.created_at ASC
    LIMIT 500
  ) x;

  RETURN jsonb_build_object(
    'status', 'ok',
    'consult', jsonb_build_object(
      'id', v_row.id,
      'display_code', v_row.display_code,
      'consult_status', v_row.status,
      'channel', v_row.channel,
      'created_at', v_row.created_at,
      'resolved_at', v_row.resolved_at,
      'expires_at', v_row.expires_at
    ),
    'messages', v_messages
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ff_customer_assistant_get_consult_thread_v1(text, uuid, boolean)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_customer_assistant_get_consult_thread_v1(text, uuid, boolean)
  TO authenticated;

-- -----------------------------------------------------------------------------
-- 10) Listados con unread + preview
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

  UPDATE public.pharmacy_assistant_consultations
  SET status = 'expired'
  WHERE pharmacy_id = v_res.out_pharmacy_id
    AND channel = 'customer_portal'
    AND customer_profile_id = v_uid
    AND status = 'pending'
    AND expires_at <= pg_catalog.now()
    AND NOT EXISTS (
      SELECT 1 FROM public.pharmacy_assistant_consult_messages m
      WHERE m.consult_id = pharmacy_assistant_consultations.id
        AND m.author_role = 'pharmacist'
    );

  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.sort_at DESC), '[]'::jsonb)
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
      c.updated_at,
      coalesce(c.last_message_at, c.updated_at, c.created_at) AS last_message_at,
      coalesce(c.last_message_preview, c.pharmacist_reply, c.client_message) AS last_message_preview,
      c.last_author_role,
      (
        SELECT count(*)::integer
        FROM public.pharmacy_assistant_consult_messages m
        WHERE m.consult_id = c.id
          AND m.author_role = 'pharmacist'
          AND m.created_at > coalesce(c.customer_last_read_at, c.created_at - interval '1 second')
      ) AS unread_count,
      coalesce(c.last_message_at, c.updated_at, c.created_at) AS sort_at
    FROM public.pharmacy_assistant_consultations c
    WHERE c.pharmacy_id = v_res.out_pharmacy_id
      AND c.channel = 'customer_portal'
      AND c.customer_profile_id = v_uid
      AND c.retain_until > pg_catalog.now()
    ORDER BY sort_at DESC
    LIMIT v_limit
  ) x;

  RETURN jsonb_build_object('status', 'ok', 'consults', v_rows);
END;
$$;

REVOKE ALL ON FUNCTION public.ff_customer_assistant_list_consults_v1(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_customer_assistant_list_consults_v1(text, integer)
  TO authenticated;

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
  v_filter text := nullif(btrim(coalesce(p_status, '')), '');
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthorized');
  END IF;
  IF p_pharmacy_id IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  IF NOT (
    public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_can_read_pharmacy_operational(p_pharmacy_id)
      AND public.ff_has_pharmacy_permission(p_pharmacy_id, 'assistant.consults.view')
    )
  ) THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  IF v_filter IS NOT NULL AND v_filter NOT IN (
    'all', 'pending', 'answered', 'resolved', 'expired'
  ) THEN
    RETURN jsonb_build_object('status', 'invalid_status');
  END IF;

  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.sort_at DESC), '[]'::jsonb)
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
      p.full_name AS answered_by_name,
      c.answered_at,
      c.resolved_at,
      c.expires_at,
      c.created_at,
      c.updated_at,
      coalesce(c.last_message_at, c.updated_at, c.created_at) AS last_message_at,
      coalesce(c.last_message_preview, c.pharmacist_reply, c.client_message) AS last_message_preview,
      c.last_author_role,
      (
        SELECT count(*)::integer
        FROM public.pharmacy_assistant_consult_messages m
        WHERE m.consult_id = c.id
          AND m.author_role = 'customer'
          AND m.created_at > coalesce(c.pharmacy_last_read_at, c.created_at - interval '1 second')
      ) AS unread_count,
      coalesce(c.last_message_at, c.updated_at, c.created_at) AS sort_at
    FROM public.pharmacy_assistant_consultations c
    LEFT JOIN public.profiles p ON p.id = c.answered_by
    WHERE c.pharmacy_id = p_pharmacy_id
      AND c.retain_until > pg_catalog.now()
      AND (
        v_filter IS NULL
        OR v_filter = 'all'
        OR c.status = v_filter
      )
    ORDER BY sort_at DESC
    LIMIT v_limit
  ) x;

  RETURN jsonb_build_object('status', 'ok', 'consults', v_rows);
END;
$$;

REVOKE ALL ON FUNCTION public.ff_pharmacy_assistant_list_consults_v1(uuid, text, integer)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_pharmacy_assistant_list_consults_v1(uuid, text, integer)
  TO authenticated, service_role;

-- Resolve farmacia: permitir finalizar si ya hay al menos un mensaje del farmacéutico
CREATE OR REPLACE FUNCTION public.ff_pharmacy_assistant_resolve_consult_v1(
  p_pharmacy_id uuid,
  p_consult_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.pharmacy_assistant_consultations%ROWTYPE;
  v_has_reply boolean;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthorized');
  END IF;

  IF NOT (
    public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_can_read_pharmacy_operational(p_pharmacy_id)
      AND public.ff_has_pharmacy_permission(p_pharmacy_id, 'assistant.consults.manage')
    )
  ) THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  SELECT * INTO v_row
  FROM public.pharmacy_assistant_consultations c
  WHERE c.id = p_consult_id
  FOR UPDATE;

  IF NOT FOUND OR v_row.pharmacy_id IS DISTINCT FROM p_pharmacy_id THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_row.status = 'resolved' THEN
    RETURN jsonb_build_object(
      'status', 'ok',
      'unchanged', true,
      'consult_status', 'resolved',
      'channel', v_row.channel
    );
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.pharmacy_assistant_consult_messages m
    WHERE m.consult_id = v_row.id AND m.author_role = 'pharmacist'
  ) OR (v_row.pharmacist_reply IS NOT NULL AND btrim(v_row.pharmacist_reply) <> '')
  INTO v_has_reply;

  IF NOT v_has_reply THEN
    RETURN jsonb_build_object('status', 'reply_required');
  END IF;

  UPDATE public.pharmacy_assistant_consultations
  SET
    status = 'resolved',
    resolved_at = pg_catalog.now(),
    resolved_by = v_uid,
    updated_at = pg_catalog.now(),
    pharmacy_last_read_at = pg_catalog.now()
  WHERE id = v_row.id;

  RETURN jsonb_build_object(
    'status', 'ok',
    'unchanged', false,
    'consult_status', 'resolved',
    'channel', v_row.channel
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ff_pharmacy_assistant_resolve_consult_v1(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_pharmacy_assistant_resolve_consult_v1(uuid, uuid)
  TO authenticated, service_role;
