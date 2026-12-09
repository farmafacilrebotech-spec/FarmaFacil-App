-- =============================================================================
-- 132_customer_order_detail_and_purchases_v1.sql
-- Detalle autenticado de pedidos propios + historial «Mis compras».
-- STAGING only. Sin phone-match. No altera importes/estados históricos.
-- =============================================================================

DO $guard$
BEGIN
  IF lower(COALESCE(current_setting('app.ff_environment', true), '')) = 'production' THEN
    RAISE EXCEPTION '132: migración solo para STAGING (app.ff_environment=production).';
  END IF;
END
$guard$;

-- -----------------------------------------------------------------------------
-- 1) Lista Mis pedidos: offset + hasMore (historial largo)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_list_my_customer_orders_v1(
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 50), 100));
  v_offset integer := GREATEST(0, COALESCE(p_offset, 0));
  v_rows jsonb;
  v_total integer;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
      AND column_name = 'account_kind'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = v_uid
        AND COALESCE(p.account_kind::text, '') IN ('customer', 'both')
    ) THEN
      RETURN jsonb_build_object('status', 'forbidden');
    END IF;
  END IF;

  SELECT COUNT(*)::integer
  INTO v_total
  FROM public.pharmacy_orders o
  WHERE o.customer_profile_id = v_uid;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'pharmacyId', s.pharmacy_id,
        'pharmacyName', s.pharmacy_name,
        'pharmacyLogoUrl', s.logo_url,
        'displayNumber', s.display_number,
        'status', s.status,
        'source', COALESCE(s.source, 'other'),
        'paymentStatus', COALESCE(s.payment_status, 'unpaid'),
        'totalAmount', COALESCE(s.total_amount, 0),
        'currency', COALESCE(s.currency, 'EUR'),
        'amountConfirmedAt', s.amount_confirmed_at,
        'createdAt', s.created_at,
        'customerName', NULLIF(btrim(s.customer_name), ''),
        'productCount', s.product_count,
        'unitCount', s.unit_count,
        'expressQuotePending', s.express_quote_pending
      )
      ORDER BY s.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_rows
  FROM (
    SELECT
      o.id,
      o.pharmacy_id,
      COALESCE(NULLIF(btrim(ps.visible_name), ''), p.name) AS pharmacy_name,
      nullif(btrim(pb.logo_url), '') AS logo_url,
      o.display_number,
      o.status,
      o.source,
      o.payment_status,
      o.total_amount,
      o.currency,
      o.amount_confirmed_at,
      o.created_at,
      o.customer_name,
      (SELECT COUNT(*)::int FROM public.pharmacy_order_items i WHERE i.order_id = o.id) AS product_count,
      (SELECT COALESCE(SUM(i.quantity), 0)::int FROM public.pharmacy_order_items i WHERE i.order_id = o.id) AS unit_count,
      EXISTS (
        SELECT 1
        FROM public.pharmacy_order_quote_tokens t
        WHERE t.order_id = o.id
          AND t.pharmacy_id = o.pharmacy_id
          AND COALESCE(t.requires_decision, false) IS TRUE
          AND t.revoked_at IS NULL
          AND t.consumed_at IS NULL
          AND t.expires_at > pg_catalog.now()
          AND o.status = 'request_pending'
      ) AS express_quote_pending
    FROM public.pharmacy_orders o
    JOIN public.pharmacies p ON p.id = o.pharmacy_id
    LEFT JOIN public.pharmacy_settings ps ON ps.pharmacy_id = o.pharmacy_id
    LEFT JOIN public.pharmacy_branding pb ON pb.pharmacy_id = o.pharmacy_id
    WHERE o.customer_profile_id = v_uid
    ORDER BY o.created_at DESC
    LIMIT v_limit
    OFFSET v_offset
  ) s;

  RETURN jsonb_build_object(
    'status', 'ok',
    'orders', v_rows,
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset,
    'hasMore', (v_offset + v_limit) < v_total
  );
END;
$$;

COMMENT ON FUNCTION public.ff_list_my_customer_orders_v1(integer, integer) IS
  '132: lista pedidos del cliente con offset/hasMore + expressQuotePending.';

REVOKE ALL ON FUNCTION public.ff_list_my_customer_orders_v1(integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_list_my_customer_orders_v1(integer, integer)
  TO authenticated, service_role;

-- Compat firma 1-arg (llamadas existentes)
CREATE OR REPLACE FUNCTION public.ff_list_my_customer_orders_v1(
  p_limit integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT public.ff_list_my_customer_orders_v1(p_limit, 0);
$$;

REVOKE ALL ON FUNCTION public.ff_list_my_customer_orders_v1(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_list_my_customer_orders_v1(integer)
  TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2) Detalle autenticado (sin token /o)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_get_my_customer_order_v1(
  p_order_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_order public.pharmacy_orders%ROWTYPE;
  v_items jsonb;
  v_returns jsonb;
  v_pharmacy_name text;
  v_logo_url text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;

  IF p_order_id IS NULL THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
      AND column_name = 'account_kind'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = v_uid
        AND COALESCE(p.account_kind::text, '') IN ('customer', 'both')
    ) THEN
      RETURN jsonb_build_object('status', 'forbidden');
    END IF;
  END IF;

  SELECT *
  INTO v_order
  FROM public.pharmacy_orders o
  WHERE o.id = p_order_id
    AND o.customer_profile_id = v_uid;

  IF NOT FOUND THEN
    -- No filtrar por teléfono ni filtrar por otras cuentas: 404 genérico.
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT
    COALESCE(NULLIF(btrim(ps.visible_name), ''), p.name),
    nullif(btrim(pb.logo_url), '')
  INTO v_pharmacy_name, v_logo_url
  FROM public.pharmacies p
  LEFT JOIN public.pharmacy_settings ps ON ps.pharmacy_id = p.id
  LEFT JOIN public.pharmacy_branding pb ON pb.pharmacy_id = p.id
  WHERE p.id = v_order.pharmacy_id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', i.id,
        'productId', i.product_id,
        'productName', i.product_name,
        'brand', pr.brand,
        'quantity', i.quantity,
        'returnedQuantity', COALESCE(i.returned_quantity, 0),
        'unitPrice', i.unit_price,
        'lineTotal', i.line_total,
        'pricePending', COALESCE(i.price_pending, false)
      )
      ORDER BY i.created_at ASC, i.product_name ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM public.pharmacy_order_items i
  LEFT JOIN public.pharmacy_products pr ON pr.id = i.product_id
  WHERE i.order_id = v_order.id;

  SELECT jsonb_build_object(
    'hasReturns', EXISTS (
      SELECT 1 FROM public.pharmacy_order_returns r WHERE r.order_id = v_order.id
    ),
    'returnedAmount', COALESCE((
      SELECT SUM(r.total_amount) FROM public.pharmacy_order_returns r WHERE r.order_id = v_order.id
    ), 0),
    'kind', (
      SELECT r.kind
      FROM public.pharmacy_order_returns r
      WHERE r.order_id = v_order.id
      ORDER BY r.created_at DESC
      LIMIT 1
    )
  )
  INTO v_returns;

  RETURN jsonb_build_object(
    'status', 'ok',
    'order', jsonb_build_object(
      'id', v_order.id,
      'pharmacyId', v_order.pharmacy_id,
      'pharmacyName', v_pharmacy_name,
      'pharmacyLogoUrl', v_logo_url,
      'displayNumber', v_order.display_number,
      'status', v_order.status,
      'source', COALESCE(v_order.source, 'other'),
      'paymentStatus', COALESCE(v_order.payment_status, 'unpaid'),
      'totalAmount', COALESCE(v_order.total_amount, 0),
      'currency', COALESCE(v_order.currency, 'EUR'),
      'amountConfirmedAt', v_order.amount_confirmed_at,
      'createdAt', v_order.created_at,
      'items', v_items,
      'returns', v_returns
    )
  );
END;
$$;

COMMENT ON FUNCTION public.ff_get_my_customer_order_v1(uuid) IS
  '132: detalle de pedido propio por id (auth.uid = customer_profile_id). Sin token /o.';

REVOKE ALL ON FUNCTION public.ff_get_my_customer_order_v1(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_get_my_customer_order_v1(uuid)
  TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3) Mis compras: líneas entregadas + cobradas/exentas/reembolsadas (netas)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_list_my_customer_purchases_v1(
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0,
  p_q text DEFAULT NULL,
  p_pharmacy_id uuid DEFAULT NULL,
  p_from timestamptz DEFAULT NULL,
  p_to timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 50), 100));
  v_offset integer := GREATEST(0, COALESCE(p_offset, 0));
  v_q text := NULLIF(btrim(COALESCE(p_q, '')), '');
  v_q_like text;
  v_rows jsonb;
  v_total integer;
  v_pharmacies jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
      AND column_name = 'account_kind'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = v_uid
        AND COALESCE(p.account_kind::text, '') IN ('customer', 'both')
    ) THEN
      RETURN jsonb_build_object('status', 'forbidden');
    END IF;
  END IF;

  IF v_q IS NOT NULL THEN
    v_q_like := replace(replace(replace(v_q, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_');
  END IF;

  WITH base AS (
    SELECT
      i.id AS item_id,
      o.id AS order_id,
      o.pharmacy_id,
      COALESCE(NULLIF(btrim(ps.visible_name), ''), ph.name) AS pharmacy_name,
      o.display_number,
      o.created_at,
      o.status AS order_status,
      o.payment_status,
      o.currency,
      i.product_id,
      i.product_name,
      pr.brand,
      i.quantity,
      COALESCE(i.returned_quantity, 0) AS returned_quantity,
      GREATEST(i.quantity - COALESCE(i.returned_quantity, 0), 0) AS net_quantity,
      i.unit_price,
      round(
        i.unit_price * GREATEST(i.quantity - COALESCE(i.returned_quantity, 0), 0),
        2
      ) AS net_amount,
      CASE
        WHEN COALESCE(i.returned_quantity, 0) <= 0 THEN 'none'
        WHEN COALESCE(i.returned_quantity, 0) >= i.quantity THEN 'total'
        ELSE 'partial'
      END AS return_state
    FROM public.pharmacy_order_items i
    JOIN public.pharmacy_orders o ON o.id = i.order_id
    JOIN public.pharmacies ph ON ph.id = o.pharmacy_id
    LEFT JOIN public.pharmacy_settings ps ON ps.pharmacy_id = o.pharmacy_id
    LEFT JOIN public.pharmacy_products pr ON pr.id = i.product_id
    WHERE o.customer_profile_id = v_uid
      -- Compra efectiva: entregada y cobrada/exenta; refunded conserva histórico neto.
      AND o.status = 'delivered'
      AND o.payment_status IN ('paid', 'waived', 'refunded')
      AND (p_pharmacy_id IS NULL OR o.pharmacy_id = p_pharmacy_id)
      AND (p_from IS NULL OR o.created_at >= p_from)
      AND (p_to IS NULL OR o.created_at < p_to)
      AND (
        v_q IS NULL
        OR i.product_name ILIKE '%' || v_q_like || '%' ESCAPE E'\\'
        OR COALESCE(pr.brand, '') ILIKE '%' || v_q_like || '%' ESCAPE E'\\'
      )
  ),
  counted AS (
    SELECT COUNT(*)::integer AS total FROM base
  ),
  page AS (
    SELECT *
    FROM base
    ORDER BY created_at DESC, product_name ASC
    LIMIT v_limit
    OFFSET v_offset
  ),
  pharmacies AS (
    SELECT DISTINCT
      o.pharmacy_id,
      COALESCE(NULLIF(btrim(ps.visible_name), ''), ph.name) AS pharmacy_name
    FROM public.pharmacy_orders o
    JOIN public.pharmacies ph ON ph.id = o.pharmacy_id
    LEFT JOIN public.pharmacy_settings ps ON ps.pharmacy_id = o.pharmacy_id
    WHERE o.customer_profile_id = v_uid
      AND o.status = 'delivered'
      AND o.payment_status IN ('paid', 'waived', 'refunded')
  )
  SELECT
    c.total,
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'itemId', s.item_id,
            'orderId', s.order_id,
            'pharmacyId', s.pharmacy_id,
            'pharmacyName', s.pharmacy_name,
            'displayNumber', s.display_number,
            'purchasedAt', s.created_at,
            'orderStatus', s.order_status,
            'paymentStatus', s.payment_status,
            'currency', s.currency,
            'productId', s.product_id,
            'productName', s.product_name,
            'brand', s.brand,
            'quantity', s.quantity,
            'returnedQuantity', s.returned_quantity,
            'netQuantity', s.net_quantity,
            'unitPrice', s.unit_price,
            'netAmount', s.net_amount,
            'returnState', s.return_state
          )
          ORDER BY s.created_at DESC, s.product_name ASC
        )
        FROM page s
      ),
      '[]'::jsonb
    ),
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'pharmacyId', x.pharmacy_id,
            'pharmacyName', x.pharmacy_name
          )
          ORDER BY x.pharmacy_name ASC
        )
        FROM pharmacies x
      ),
      '[]'::jsonb
    )
  INTO v_total, v_rows, v_pharmacies
  FROM counted c;

  RETURN jsonb_build_object(
    'status', 'ok',
    'purchases', v_rows,
    'pharmacies', v_pharmacies,
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset,
    'hasMore', (v_offset + v_limit) < v_total
  );
END;
$$;

COMMENT ON FUNCTION public.ff_list_my_customer_purchases_v1(integer, integer, text, uuid, timestamptz, timestamptz) IS
  '132: historial de compras (líneas netas) del cliente autenticado. Sin phone-match.';

REVOKE ALL ON FUNCTION public.ff_list_my_customer_purchases_v1(integer, integer, text, uuid, timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_list_my_customer_purchases_v1(integer, integer, text, uuid, timestamptz, timestamptz)
  TO authenticated, service_role;
