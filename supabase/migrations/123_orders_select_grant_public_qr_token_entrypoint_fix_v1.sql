-- =============================================================================
-- 123 — Estabilización STAGING (02/12/2026)
-- 1) Restaurar GRANT SELECT en pharmacy_orders (authenticated).
--    Causa: listado/detalle fallaban con "permission denied for table pharmacy_orders"
--    mientras RPCs SECURITY DEFINER (notifs vía count) podían seguir fallando en silencio.
-- 2) Corregir RPCs 122: public_entrypoints usa is_active, NO revoked_at.
--    Causa: token /o/{token} para public_qr → "column revoked_at does not exist".
-- =============================================================================

GRANT SELECT ON TABLE public.pharmacy_orders TO authenticated;

-- Asegurar SELECT en tablas hermanas usadas por el panel (idempotente).
GRANT SELECT ON TABLE public.pharmacy_order_items TO authenticated;
GRANT SELECT ON TABLE public.pharmacy_order_returns TO authenticated;
GRANT SELECT ON TABLE public.pharmacy_order_return_items TO authenticated;
GRANT SELECT ON TABLE public.pharmacy_order_change_events TO authenticated;
GRANT SELECT ON TABLE public.pharmacy_order_line_price_events TO authenticated;
GRANT SELECT ON TABLE public.pharmacy_order_quote_events TO authenticated;

CREATE OR REPLACE FUNCTION public.ff_public_qr_issue_order_access_token_v1(
  p_public_id text,
  p_client_request_id text,
  p_token_plaintext text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_ep public.public_entrypoints%ROWTYPE;
  v_order public.pharmacy_orders%ROWTYPE;
  v_hash text;
  v_token_id uuid;
  v_expires timestamptz;
  v_public_id text;
  v_request_id text;
BEGIN
  v_public_id := lower(nullif(btrim(COALESCE(p_public_id, '')), ''));
  v_request_id := nullif(btrim(COALESCE(p_client_request_id, '')), '');

  IF v_public_id IS NULL
     OR v_request_id IS NULL
     OR length(v_request_id) < 8
     OR length(v_request_id) > 128
     OR p_token_plaintext IS NULL
     OR length(p_token_plaintext) < 43
     OR length(p_token_plaintext) > 128
     OR p_token_plaintext ~ '\s' THEN
    RETURN jsonb_build_object('status', 'invalid_request');
  END IF;

  SELECT * INTO v_ep
  FROM public.public_entrypoints
  WHERE public_id = v_public_id
    AND is_active IS TRUE
    AND (expires_at IS NULL OR expires_at > pg_catalog.now());

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT * INTO v_order
  FROM public.pharmacy_orders
  WHERE pharmacy_id = v_ep.pharmacy_id
    AND client_request_id = v_request_id
    AND source = 'public_qr'
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_order.created_at < (pg_catalog.now() - interval '2 hours') THEN
    RETURN jsonb_build_object('status', 'expired');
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

CREATE OR REPLACE FUNCTION public.ff_public_qr_set_order_origin_v1(
  p_public_id text,
  p_client_request_id text,
  p_origin_surface text,
  p_origin_device_class text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_ep public.public_entrypoints%ROWTYPE;
  v_order public.pharmacy_orders%ROWTYPE;
  v_surface text;
  v_device text;
BEGIN
  v_surface := nullif(btrim(COALESCE(p_origin_surface, '')), '');
  v_device := nullif(btrim(COALESCE(p_origin_device_class, '')), '');

  IF v_surface IS NOT NULL
     AND v_surface <> ALL (ARRAY['qr_catalog', 'customer_app', 'kiosk', 'counter', 'other']) THEN
    v_surface := NULL;
  END IF;
  IF v_device IS NOT NULL
     AND v_device <> ALL (ARRAY['mobile', 'desktop', 'other', 'unknown']) THEN
    v_device := NULL;
  END IF;

  SELECT * INTO v_ep
  FROM public.public_entrypoints
  WHERE public_id = lower(nullif(btrim(COALESCE(p_public_id, '')), ''))
    AND is_active IS TRUE
    AND (expires_at IS NULL OR expires_at > pg_catalog.now());
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT * INTO v_order
  FROM public.pharmacy_orders
  WHERE pharmacy_id = v_ep.pharmacy_id
    AND client_request_id = nullif(btrim(COALESCE(p_client_request_id, '')), '')
    AND source = 'public_qr'
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_order.created_at < (pg_catalog.now() - interval '2 hours') THEN
    RETURN jsonb_build_object('status', 'expired');
  END IF;

  UPDATE public.pharmacy_orders
  SET
    origin_surface = COALESCE(origin_surface, v_surface),
    origin_device_class = COALESCE(origin_device_class, v_device),
    updated_at = pg_catalog.now()
  WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'status', 'ok',
    'order_id', v_order.id,
    'origin_surface', COALESCE(v_order.origin_surface, v_surface),
    'origin_device_class', COALESCE(v_order.origin_device_class, v_device)
  );
END;
$$;

COMMENT ON FUNCTION public.ff_public_qr_issue_order_access_token_v1(text, text, text) IS
  'Emite token /o/{token} para public_qr. Entrypoint activo vía is_active (no revoked_at).';
