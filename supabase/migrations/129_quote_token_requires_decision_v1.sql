-- =============================================================================
-- 129_quote_token_requires_decision_v1.sql
-- P0 (STAGING) — presupuesto expreso explícito vs valoración ordinaria.
--
-- Los tokens /q históricos (p. ej. #0208) no deben exigir aceptación.
-- Solo los emitidos con «Solicitar aceptación» marcan requires_decision=true.
--
-- Depende de 062 + 128. Abortar si production.
-- =============================================================================

DO $guard$
BEGIN
  IF lower(COALESCE(current_setting('app.ff_environment', true), '')) = 'production' THEN
    RAISE EXCEPTION '129: migración solo para STAGING (app.ff_environment=production).';
  END IF;
END
$guard$;

ALTER TABLE public.pharmacy_order_quote_tokens
  ADD COLUMN IF NOT EXISTS requires_decision boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.pharmacy_order_quote_tokens.requires_decision IS
  '129: true = presupuesto expreso (aceptar/rechazar). false = enlace histórico/ordinario sin decisión obligatoria.';

-- Históricos: no exigir decisión (default false ya cubre filas nuevas de la columna).
-- Emisión expresa: marca true.

CREATE OR REPLACE FUNCTION public.ff_issue_public_qr_quote_token_v1(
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
  v_uid uuid := (SELECT auth.uid());
  v_order public.pharmacy_orders%ROWTYPE;
  v_hash text;
  v_token_id uuid;
  v_now timestamptz := pg_catalog.now();
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;

  IF p_pharmacy_id IS NULL OR p_order_id IS NULL
     OR p_token_plaintext IS NULL
     OR length(p_token_plaintext) < 43 THEN
    RETURN jsonb_build_object('status', 'invalid_request');
  END IF;

  IF length(p_token_plaintext) > 128 OR p_token_plaintext ~ '\s' THEN
    RETURN jsonb_build_object('status', 'invalid_request');
  END IF;

  IF NOT (
    public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_is_active_member(p_pharmacy_id)
      AND public.ff_pharmacy_is_operable(p_pharmacy_id)
      AND public.ff_has_pharmacy_permission(p_pharmacy_id, 'orders.manage')
    )
  ) THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  SELECT * INTO v_order
  FROM public.pharmacy_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND OR v_order.pharmacy_id IS DISTINCT FROM p_pharmacy_id THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_order.source IS DISTINCT FROM 'public_qr' THEN
    RETURN jsonb_build_object('status', 'not_public_qr');
  END IF;

  IF COALESCE(v_order.quote_legacy_total_only, false) IS TRUE THEN
    RETURN jsonb_build_object('status', 'legacy_total_only');
  END IF;

  IF v_order.lines_valued_at IS NULL OR COALESCE(v_order.quote_version, 0) < 1 THEN
    RETURN jsonb_build_object('status', 'valuation_required');
  END IF;

  IF v_order.status IN ('cancelled', 'delivered') THEN
    RETURN jsonb_build_object('status', 'order_closed');
  END IF;

  IF v_order.customer_accepted_at IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'already_accepted');
  END IF;

  IF v_order.customer_rejected_at IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'already_rejected');
  END IF;

  IF v_order.quote_expires_at IS NULL OR v_order.quote_expires_at <= v_now THEN
    RETURN jsonb_build_object('status', 'quote_expired');
  END IF;

  v_hash := public.ff_hash_quote_token_v1(p_token_plaintext);

  PERFORM public.ff_revoke_active_quote_tokens_v1(v_order.id, v_uid, 'replaced');

  INSERT INTO public.pharmacy_order_quote_tokens (
    pharmacy_id,
    order_id,
    token_hash,
    quote_version,
    expires_at,
    created_by,
    requires_decision
  )
  VALUES (
    v_order.pharmacy_id,
    v_order.id,
    v_hash,
    v_order.quote_version,
    v_order.quote_expires_at,
    v_uid,
    true
  )
  RETURNING id INTO v_token_id;

  PERFORM public.ff_log_pharmacy_order_quote_event_v1(
    v_order.pharmacy_id,
    v_order.id,
    v_order.quote_version,
    'token_issued',
    NULL,
    v_order.total_amount,
    v_token_id,
    v_uid,
    jsonb_build_object('requires_decision', true)
  );

  RETURN jsonb_build_object(
    'status', 'ok',
    'token', p_token_plaintext,
    'token_id', v_token_id,
    'order_id', v_order.id,
    'display_number', v_order.display_number,
    'quote_version', v_order.quote_version,
    'expires_at', v_order.quote_expires_at,
    'total_amount', v_order.total_amount,
    'requires_decision', true
  );
END;
$$;

COMMENT ON FUNCTION public.ff_issue_public_qr_quote_token_v1(uuid, uuid, text) IS
  '129: emite /q expreso con requires_decision=true. Caducidad = quote_expires_at (no se amplía).';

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

  IF NOT FOUND OR v_tok.revoked_at IS NOT NULL THEN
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
    v_state := 'order_in_progress';
  ELSIF v_order.status = 'request_pending'
        AND COALESCE(v_tok.requires_decision, false) IS TRUE THEN
    v_state := 'awaiting_decision';
  ELSE
    -- Valoración ordinaria / token histórico sin decisión requerida.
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
    'requires_decision', COALESCE(v_tok.requires_decision, false),
    'order_status', v_order.status,
    'payment_status', v_order.payment_status,
    'lines', v_lines
  );
END;
$$;

COMMENT ON FUNCTION public.ff_get_public_qr_quote_by_token_v1(text) IS
  '129: /q. can_decide solo si requires_decision y request_pending; históricos → order_closed.';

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

  IF COALESCE(v_tok.requires_decision, false) IS NOT TRUE THEN
    RETURN jsonb_build_object('status', 'order_closed');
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
  '129: decide solo tokens requires_decision en request_pending.';
