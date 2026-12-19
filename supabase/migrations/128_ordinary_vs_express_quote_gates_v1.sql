-- =============================================================================
-- 128_ordinary_vs_express_quote_gates_v1.sql
-- P0 (STAGING) — separar pedidos ordinarios vs presupuestos expresos.
--
-- 1) /q GET+DECIDE: no aceptar/rechazar si el pedido ya no está en
--    request_pending (preparing/ready/delivered/cancelled/pending_payment).
--    Nuevos quote_state: order_closed | order_in_progress.
-- 2) ff_pharmacy_issue_order_access_token_v1: staff emite /o de seguimiento.
--
-- NO toca presupuestos comerciales SuperAdmin / tarifas.
-- NO borra históricos. Abortar si app.ff_environment = production.
-- =============================================================================

DO $guard$
BEGIN
  IF lower(COALESCE(current_setting('app.ff_environment', true), '')) = 'production' THEN
    RAISE EXCEPTION '128: migración solo para STAGING (app.ff_environment=production).';
  END IF;
END
$guard$;

-- -----------------------------------------------------------------------------
-- 1) Lectura pública /q — gates de ciclo de vida
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_get_public_qr_quote_by_token_v1(
  p_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_hash text;
  v_tok public.pharmacy_order_quote_tokens%ROWTYPE;
  v_order public.pharmacy_orders%ROWTYPE;
  v_pharmacy_name text;
  v_now timestamptz := pg_catalog.now();
  v_lines jsonb;
  v_state text;
  v_can_decide boolean;
BEGIN
  IF p_token IS NULL OR length(btrim(p_token)) < 20 THEN
    RETURN jsonb_build_object('status', 'invalid_token');
  END IF;

  v_hash := public.ff_hash_quote_token_v1(btrim(p_token));

  SELECT * INTO v_tok
  FROM public.pharmacy_order_quote_tokens
  WHERE token_hash = v_hash;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'invalid_token');
  END IF;

  IF v_tok.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'invalid_token');
  END IF;

  SELECT * INTO v_order
  FROM public.pharmacy_orders
  WHERE id = v_tok.order_id
    AND pharmacy_id = v_tok.pharmacy_id;

  IF NOT FOUND OR v_order.source IS DISTINCT FROM 'public_qr' THEN
    RETURN jsonb_build_object('status', 'invalid_token');
  END IF;

  SELECT name INTO v_pharmacy_name
  FROM public.pharmacies
  WHERE id = v_order.pharmacy_id;

  IF v_tok.quote_version IS DISTINCT FROM v_order.quote_version THEN
    v_state := 'stale_version';
  ELSIF v_tok.consumed_at IS NOT NULL AND v_tok.decision = 'accepted' THEN
    v_state := 'accepted';
  ELSIF v_tok.consumed_at IS NOT NULL AND v_tok.decision = 'rejected' THEN
    v_state := 'rejected';
  ELSIF v_order.customer_accepted_at IS NOT NULL THEN
    v_state := 'accepted';
  ELSIF v_order.customer_rejected_at IS NOT NULL THEN
    v_state := 'rejected';
  ELSIF v_tok.expires_at <= v_now
        OR COALESCE(v_order.quote_expires_at, v_tok.expires_at) <= v_now THEN
    v_state := 'expired';
  ELSIF v_order.status = 'cancelled' THEN
    v_state := 'cancelled';
  ELSIF v_order.status = 'delivered' THEN
    v_state := 'order_closed';
  ELSIF v_order.status IN ('preparing', 'ready', 'pending_payment') THEN
    -- Pedido ordinario ya en circuito operativo: sin decisión pendiente.
    v_state := 'order_in_progress';
  ELSIF v_order.status = 'request_pending' THEN
    v_state := 'awaiting_decision';
  ELSE
    v_state := 'order_closed';
  END IF;

  v_can_decide := (v_state = 'awaiting_decision');

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'product_name', i.product_name,
        'quantity', i.quantity,
        'availability', i.availability_status,
        'unit_price', i.unit_price,
        'line_total', i.line_total
      )
      ORDER BY i.created_at, i.id
    ),
    '[]'::jsonb
  )
  INTO v_lines
  FROM public.pharmacy_order_items i
  WHERE i.order_id = v_order.id
    AND i.pharmacy_id = v_order.pharmacy_id;

  RETURN jsonb_build_object(
    'status', 'ok',
    'quote_state', v_state,
    'pharmacy_name', COALESCE(v_pharmacy_name, 'Farmacia'),
    'display_number', v_order.display_number,
    'quote_version', v_order.quote_version,
    'token_quote_version', v_tok.quote_version,
    'currency', v_order.currency,
    'total_amount', v_order.total_amount,
    'expires_at', COALESCE(v_order.quote_expires_at, v_tok.expires_at),
    'decided_at', v_tok.consumed_at,
    'decision', v_tok.decision,
    'can_decide', v_can_decide,
    'order_status', v_order.status,
    'payment_status', v_order.payment_status,
    'lines', v_lines
  );
END;
$$;

COMMENT ON FUNCTION public.ff_get_public_qr_quote_by_token_v1(text) IS
  '128: lectura /q. can_decide solo en request_pending sin decisión; delivered/preparing/ready → sin aceptar.';

-- -----------------------------------------------------------------------------
-- 2) Decisión pública — bloquear ciclo cerrado
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_decide_public_qr_quote_by_token_v1(
  p_token text,
  p_decision text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_hash text;
  v_tok public.pharmacy_order_quote_tokens%ROWTYPE;
  v_order public.pharmacy_orders%ROWTYPE;
  v_now timestamptz := pg_catalog.now();
  v_decision text;
BEGIN
  v_decision := lower(btrim(COALESCE(p_decision, '')));
  IF v_decision NOT IN ('accepted', 'rejected') THEN
    RETURN jsonb_build_object('status', 'invalid_request');
  END IF;

  IF p_token IS NULL OR length(btrim(p_token)) < 20 THEN
    RETURN jsonb_build_object('status', 'invalid_token');
  END IF;

  v_hash := public.ff_hash_quote_token_v1(btrim(p_token));

  SELECT * INTO v_tok
  FROM public.pharmacy_order_quote_tokens
  WHERE token_hash = v_hash
  FOR UPDATE;

  IF NOT FOUND OR v_tok.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'invalid_token');
  END IF;

  IF v_tok.consumed_at IS NOT NULL THEN
    IF v_tok.decision = v_decision THEN
      RETURN jsonb_build_object(
        'status', 'ok',
        'unchanged', true,
        'decision', v_tok.decision,
        'decided_at', v_tok.consumed_at
      );
    END IF;
    RETURN jsonb_build_object(
      'status', 'already_decided',
      'decision', v_tok.decision
    );
  END IF;

  SELECT * INTO v_order
  FROM public.pharmacy_orders
  WHERE id = v_tok.order_id
    AND pharmacy_id = v_tok.pharmacy_id
  FOR UPDATE;

  IF NOT FOUND OR v_order.source IS DISTINCT FROM 'public_qr' THEN
    RETURN jsonb_build_object('status', 'invalid_token');
  END IF;

  IF v_order.status = 'cancelled' THEN
    RETURN jsonb_build_object('status', 'order_cancelled');
  END IF;

  -- 128: pedidos ya en circuito operativo o entregados no admiten decisión.
  IF v_order.status IS DISTINCT FROM 'request_pending' THEN
    RETURN jsonb_build_object(
      'status', 'order_closed',
      'order_status', v_order.status
    );
  END IF;

  IF v_tok.quote_version IS DISTINCT FROM v_order.quote_version THEN
    RETURN jsonb_build_object('status', 'stale_version');
  END IF;

  IF v_order.lines_valued_at IS NULL THEN
    RETURN jsonb_build_object('status', 'valuation_required');
  END IF;

  IF v_order.customer_accepted_at IS NOT NULL OR v_order.customer_rejected_at IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'already_decided');
  END IF;

  IF v_tok.expires_at <= v_now
     OR COALESCE(v_order.quote_expires_at, v_tok.expires_at) <= v_now THEN
    RETURN jsonb_build_object('status', 'quote_expired');
  END IF;

  UPDATE public.pharmacy_order_quote_tokens
  SET
    consumed_at = v_now,
    decision = v_decision
  WHERE id = v_tok.id;

  IF v_decision = 'accepted' THEN
    UPDATE public.pharmacy_orders
    SET
      customer_accepted_at = v_now,
      customer_accepted_by = NULL,
      customer_rejected_at = NULL,
      updated_at = v_now
    WHERE id = v_order.id;

    PERFORM public.ff_log_pharmacy_order_quote_event_v1(
      v_order.pharmacy_id,
      v_order.id,
      v_order.quote_version,
      'accepted',
      'accepted',
      v_order.total_amount,
      v_tok.id,
      NULL,
      '{}'::jsonb
    );
  ELSE
    UPDATE public.pharmacy_orders
    SET
      customer_rejected_at = v_now,
      customer_accepted_at = NULL,
      customer_accepted_by = NULL,
      updated_at = v_now
    WHERE id = v_order.id;

    PERFORM public.ff_log_pharmacy_order_quote_event_v1(
      v_order.pharmacy_id,
      v_order.id,
      v_order.quote_version,
      'rejected',
      'rejected',
      v_order.total_amount,
      v_tok.id,
      NULL,
      '{}'::jsonb
    );
  END IF;

  RETURN jsonb_build_object(
    'status', 'ok',
    'unchanged', false,
    'decision', v_decision,
    'decided_at', v_now,
    'display_number', v_order.display_number,
    'total_amount', v_order.total_amount,
    'quote_version', v_order.quote_version
  );
END;
$$;

COMMENT ON FUNCTION public.ff_decide_public_qr_quote_by_token_v1(text, text) IS
  '128: acepta/rechaza solo si status=request_pending. Sin cobro ni auto-preparing.';

-- -----------------------------------------------------------------------------
-- 3) Staff: emitir /o seguimiento para pedido de la farmacia
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_pharmacy_issue_order_access_token_v1(
  p_pharmacy_id uuid,
  p_order_id uuid,
  p_token_plaintext text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order public.pharmacy_orders%ROWTYPE;
  v_hash text;
  v_token_id uuid;
  v_expires timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;

  IF p_pharmacy_id IS NULL OR p_order_id IS NULL
     OR p_token_plaintext IS NULL
     OR length(p_token_plaintext) < 43
     OR length(p_token_plaintext) > 128
     OR p_token_plaintext ~ '\s' THEN
    RETURN jsonb_build_object('status', 'invalid_request');
  END IF;

  IF NOT public.ff_has_pharmacy_permission(p_pharmacy_id, 'orders.manage') THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  SELECT * INTO v_order
  FROM public.pharmacy_orders
  WHERE id = p_order_id
    AND pharmacy_id = p_pharmacy_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_order.source IS DISTINCT FROM 'public_qr'
     AND v_order.source IS DISTINCT FROM 'kiosk' THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  IF v_order.status = 'cancelled' THEN
    RETURN jsonb_build_object('status', 'order_cancelled');
  END IF;

  v_hash := public.ff_hash_quote_token_v1(p_token_plaintext);
  v_expires := pg_catalog.now() + interval '90 days';

  UPDATE public.pharmacy_order_access_tokens
  SET revoked_at = pg_catalog.now()
  WHERE order_id = v_order.id
    AND purpose = 'status_view'
    AND revoked_at IS NULL
    AND consumed_at IS NULL;

  INSERT INTO public.pharmacy_order_access_tokens (
    pharmacy_id,
    order_id,
    token_hash,
    purpose,
    expires_at
  )
  VALUES (
    v_order.pharmacy_id,
    v_order.id,
    v_hash,
    'status_view',
    v_expires
  )
  RETURNING id INTO v_token_id;

  RETURN jsonb_build_object(
    'status', 'ok',
    'token_id', v_token_id,
    'order_id', v_order.id,
    'display_number', v_order.display_number,
    'expires_at', v_expires
  );
END;
$$;

COMMENT ON FUNCTION public.ff_pharmacy_issue_order_access_token_v1(uuid, uuid, text) IS
  '128: staff orders.manage emite /o seguimiento (public_qr|kiosk). Solo hash en BD.';

REVOKE ALL ON FUNCTION public.ff_pharmacy_issue_order_access_token_v1(uuid, uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ff_pharmacy_issue_order_access_token_v1(uuid, uuid, text)
  TO authenticated, service_role;
