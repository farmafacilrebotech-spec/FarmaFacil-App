-- =============================================================================
-- 108 — Seguimiento público (/o/{token}): devoluciones tras entrega
-- =============================================================================
-- Extiende ff_get_order_by_access_token_v1 (106) para:
--   - returned_quantity por línea (cantidades originales intactas)
--   - resumen de devoluciones (importe acumulado, kind) sin motivos, actores
--     ni datos de auditoría
-- No modifica total_amount histórico ni tokens QR.
-- Solo STAGING hasta aprobación.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.ff_get_order_by_access_token_v1(
  p_token_plaintext text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_hash text;
  v_tok public.pharmacy_order_access_tokens%ROWTYPE;
  v_order public.pharmacy_orders%ROWTYPE;
  v_pharmacy_name text;
  v_items jsonb;
  v_returned_amount numeric(12, 2);
  v_return_kind text;
  v_has_returns boolean;
BEGIN
  IF p_token_plaintext IS NULL
     OR length(btrim(p_token_plaintext)) < 43
     OR length(p_token_plaintext) > 128 THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  v_hash := public.ff_hash_quote_token_v1(btrim(p_token_plaintext));

  SELECT * INTO v_tok
  FROM public.pharmacy_order_access_tokens
  WHERE token_hash = v_hash;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_tok.revoked_at IS NOT NULL OR v_tok.expires_at <= pg_catalog.now() THEN
    RETURN jsonb_build_object('status', 'expired');
  END IF;

  SELECT * INTO v_order
  FROM public.pharmacy_orders
  WHERE id = v_tok.order_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT COALESCE(
    nullif(btrim(ps.visible_name), ''),
    nullif(btrim(p.name), ''),
    'Farmacia'
  )
  INTO v_pharmacy_name
  FROM public.pharmacies p
  LEFT JOIN public.pharmacy_settings ps ON ps.pharmacy_id = p.id
  WHERE p.id = v_order.pharmacy_id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'product_name', i.product_name,
        'quantity', i.quantity,
        'unit_price', i.unit_price,
        'line_total', i.line_total,
        'price_pending', i.price_pending,
        'returned_quantity', i.returned_quantity
      )
      ORDER BY i.created_at
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM public.pharmacy_order_items i
  WHERE i.order_id = v_order.id;

  SELECT
    COALESCE(sum(r.total_amount), 0)::numeric(12, 2),
    bool_or(true),
    (
      SELECT r2.kind
      FROM public.pharmacy_order_returns r2
      WHERE r2.order_id = v_order.id
      ORDER BY r2.created_at DESC
      LIMIT 1
    )
  INTO v_returned_amount, v_has_returns, v_return_kind
  FROM public.pharmacy_order_returns r
  WHERE r.order_id = v_order.id;

  v_has_returns := COALESCE(v_has_returns, false);
  v_returned_amount := COALESCE(v_returned_amount, 0);

  RETURN jsonb_build_object(
    'status', 'ok',
    'order', jsonb_build_object(
      'display_number', v_order.display_number,
      'order_status', v_order.status,
      'payment_status', v_order.payment_status,
      'total_amount', v_order.total_amount,
      'currency', COALESCE(v_order.currency, 'EUR'),
      'pharmacy_name', COALESCE(v_pharmacy_name, 'Farmacia'),
      'created_at', v_order.created_at,
      'items', v_items,
      'returns', CASE
        WHEN v_has_returns THEN jsonb_build_object(
          'has_returns', true,
          'returned_amount', v_returned_amount,
          'kind', COALESCE(v_return_kind, 'partial')
        )
        ELSE jsonb_build_object(
          'has_returns', false,
          'returned_amount', 0
        )
      END
    )
  );
END;
$$;

COMMENT ON FUNCTION public.ff_get_order_by_access_token_v1(text) IS
  'Consulta pública de pedido por token opaco (E2). 108: returned_quantity + resumen de devoluciones sin PII ni motivos.';

REVOKE ALL ON FUNCTION public.ff_get_order_by_access_token_v1(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_get_order_by_access_token_v1(text)
  TO anon, authenticated, service_role;
