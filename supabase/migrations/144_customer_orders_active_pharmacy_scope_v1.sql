-- =============================================================================
-- 144_customer_orders_active_pharmacy_scope_v1.sql
-- STAGING: aísla Mis pedidos / resolve entrypoint por farmacia activa (public_id).
-- Cuenta cliente global; datos operativos filtrados por farmacia del QR/contexto.
-- No borra histórico ni duplica cuentas. Sin Maestro/CIMA.
-- =============================================================================

DO $guard$
BEGIN
  IF lower(COALESCE(current_setting('app.ff_environment', true), '')) = 'production' THEN
    RAISE EXCEPTION '144: migración solo para STAGING (app.ff_environment=production).';
  END IF;
END
$guard$;

-- -----------------------------------------------------------------------------
-- 1) Resolve público: exponer pharmacy_id (necesario para filtrar área cliente)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_resolve_public_entrypoint_v1(p_public_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_id text;
  v_ep public.public_entrypoints%ROWTYPE;
  v_pharmacy_name text;
  v_logo_url text;
BEGIN
  v_id := lower(btrim(COALESCE(p_public_id, '')));
  IF v_id IS NULL OR v_id = '' OR v_id !~ '^[a-z0-9][a-z0-9\-]{2,63}$' THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT * INTO v_ep
  FROM public.public_entrypoints
  WHERE public_id = v_id
    AND purpose = 'pharmacy_home'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_ep.is_active IS NOT TRUE
     OR (v_ep.expires_at IS NOT NULL AND v_ep.expires_at <= now()) THEN
    RETURN jsonb_build_object('status', 'inactive');
  END IF;

  SELECT COALESCE(NULLIF(btrim(ps.visible_name), ''), p.name)
  INTO v_pharmacy_name
  FROM public.pharmacies p
  LEFT JOIN public.pharmacy_settings ps ON ps.pharmacy_id = p.id
  WHERE p.id = v_ep.pharmacy_id;

  IF v_pharmacy_name IS NULL THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT nullif(btrim(pb.logo_url), '') INTO v_logo_url
  FROM public.pharmacy_branding pb
  WHERE pb.pharmacy_id = v_ep.pharmacy_id;

  RETURN jsonb_build_object(
    'status', 'ok',
    'public_id', v_ep.public_id,
    'pharmacy_id', v_ep.pharmacy_id,
    'pharmacy_name', v_pharmacy_name,
    'logo_url', v_logo_url
  );
END;
$function$;

COMMENT ON FUNCTION public.ff_resolve_public_entrypoint_v1(text) IS
  '144: resolve pharmacy_home + pharmacy_id para ámbito de área cliente.';

-- -----------------------------------------------------------------------------
-- 2) Lista Mis pedidos: filtro opcional por public_id → pharmacy_id
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_list_my_customer_orders_v1(
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0,
  p_public_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 50), 100));
  v_offset integer := GREATEST(0, COALESCE(p_offset, 0));
  v_rows jsonb;
  v_total integer;
  v_public_id text := lower(nullif(btrim(COALESCE(p_public_id, '')), ''));
  v_pharmacy_id uuid;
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

  IF v_public_id IS NOT NULL THEN
    SELECT pe.pharmacy_id
    INTO v_pharmacy_id
    FROM public.public_entrypoints pe
    WHERE pe.public_id = v_public_id
      AND pe.purpose = 'pharmacy_home'
      AND pe.is_active IS TRUE
      AND (pe.expires_at IS NULL OR pe.expires_at > now())
    LIMIT 1;

    IF v_pharmacy_id IS NULL THEN
      RETURN jsonb_build_object(
        'status', 'ok',
        'orders', '[]'::jsonb,
        'total', 0,
        'limit', v_limit,
        'offset', v_offset,
        'hasMore', false,
        'pharmacyId', NULL
      );
    END IF;
  END IF;

  SELECT COUNT(*)::integer
  INTO v_total
  FROM public.pharmacy_orders o
  WHERE o.customer_profile_id = v_uid
    AND (v_pharmacy_id IS NULL OR o.pharmacy_id = v_pharmacy_id);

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
      AND (v_pharmacy_id IS NULL OR o.pharmacy_id = v_pharmacy_id)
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
    'hasMore', (v_offset + v_limit) < v_total,
    'pharmacyId', v_pharmacy_id
  );
END;
$function$;

COMMENT ON FUNCTION public.ff_list_my_customer_orders_v1(integer, integer, text) IS
  '144: lista pedidos del cliente; p_public_id filtra por farmacia activa.';

REVOKE ALL ON FUNCTION public.ff_list_my_customer_orders_v1(integer, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_list_my_customer_orders_v1(integer, integer, text)
  TO authenticated, service_role;

-- Compat firma 2-arg (sin ámbito de farmacia)
CREATE OR REPLACE FUNCTION public.ff_list_my_customer_orders_v1(
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $$
  SELECT public.ff_list_my_customer_orders_v1(p_limit, p_offset, NULL::text);
$$;

REVOKE ALL ON FUNCTION public.ff_list_my_customer_orders_v1(integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_list_my_customer_orders_v1(integer, integer)
  TO authenticated, service_role;

-- Compat firma 1-arg
CREATE OR REPLACE FUNCTION public.ff_list_my_customer_orders_v1(
  p_limit integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $$
  SELECT public.ff_list_my_customer_orders_v1(p_limit, 0, NULL::text);
$$;

REVOKE ALL ON FUNCTION public.ff_list_my_customer_orders_v1(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_list_my_customer_orders_v1(integer)
  TO authenticated, service_role;
