-- =============================================================================
-- 131_customer_orders_express_quote_flag_v1.sql
-- Lista «Mis pedidos»: flag expressQuotePending (token requires_decision vivo).
-- STAGING only guard. No altera precios ni reglas de aceptación.
-- =============================================================================

DO $guard$
BEGIN
  IF lower(COALESCE(current_setting('app.ff_environment', true), '')) = 'production' THEN
    RAISE EXCEPTION '131: migración solo para STAGING (app.ff_environment=production).';
  END IF;
END
$guard$;

CREATE OR REPLACE FUNCTION public.ff_list_my_customer_orders_v1(
  p_limit integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 50), 100));
  v_rows jsonb;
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
  ) s;

  RETURN jsonb_build_object('status', 'ok', 'orders', v_rows);
END;
$$;

COMMENT ON FUNCTION public.ff_list_my_customer_orders_v1(integer) IS
  '131: lista pedidos del cliente + expressQuotePending (presupuesto expreso vivo).';

REVOKE ALL ON FUNCTION public.ff_list_my_customer_orders_v1(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_list_my_customer_orders_v1(integer)
  TO authenticated, service_role;
