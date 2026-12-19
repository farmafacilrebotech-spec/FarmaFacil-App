-- =============================================================================
-- 133_customer_purchases_public_id_reorder_v1.sql
-- Mis compras: publicId farmacia + categoría; RPC elegibilidad reorder.
-- STAGING only. Sin alterar importes históricos.
-- =============================================================================

DO $guard$
BEGIN
  IF lower(COALESCE(current_setting('app.ff_environment', true), '')) = 'production' THEN
    RAISE EXCEPTION '133: migración solo para STAGING (app.ff_environment=production).';
  END IF;
END
$guard$;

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
      (
        SELECT pe.public_id
        FROM public.public_entrypoints pe
        WHERE pe.pharmacy_id = o.pharmacy_id
          AND pe.purpose = 'pharmacy_home'
          AND pe.is_active IS TRUE
        ORDER BY pe.created_at DESC NULLS LAST
        LIMIT 1
      ) AS pharmacy_public_id,
      COALESCE(NULLIF(btrim(ps.visible_name), ''), ph.name) AS pharmacy_name,
      o.display_number,
      o.created_at,
      o.status AS order_status,
      o.payment_status,
      o.currency,
      i.product_id,
      i.product_name,
      NULLIF(btrim(pr.brand), '') AS brand,
      NULLIF(btrim(pr.category), '') AS category,
      NULLIF(btrim(pr.subcategory), '') AS subcategory,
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
      COALESCE(NULLIF(btrim(ps.visible_name), ''), ph.name) AS pharmacy_name,
      (
        SELECT pe.public_id
        FROM public.public_entrypoints pe
        WHERE pe.pharmacy_id = o.pharmacy_id
          AND pe.purpose = 'pharmacy_home'
          AND pe.is_active IS TRUE
        ORDER BY pe.created_at DESC NULLS LAST
        LIMIT 1
      ) AS pharmacy_public_id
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
            'pharmacyPublicId', s.pharmacy_public_id,
            'pharmacyName', s.pharmacy_name,
            'displayNumber', s.display_number,
            'purchasedAt', s.created_at,
            'orderStatus', s.order_status,
            'paymentStatus', s.payment_status,
            'currency', s.currency,
            'productId', s.product_id,
            'productName', s.product_name,
            'brand', s.brand,
            'category', s.category,
            'subcategory', s.subcategory,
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
            'pharmacyName', x.pharmacy_name,
            'pharmacyPublicId', x.pharmacy_public_id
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
  '133: historial compras + pharmacyPublicId/categoría para reorder e ilustración.';

-- -----------------------------------------------------------------------------
-- Elegibilidad «Volver a solicitar» por product_id + public_id
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_public_catalog_product_for_reorder_v1(
  p_public_id text,
  p_product_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_ep public.public_entrypoints%ROWTYPE;
  v_product public.pharmacy_products%ROWTYPE;
  v_requestable boolean;
  v_availability text;
BEGIN
  IF p_public_id IS NULL OR btrim(p_public_id) = '' OR p_product_id IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  SELECT *
  INTO v_ep
  FROM public.public_entrypoints pe
  WHERE pe.public_id = lower(btrim(p_public_id))
    AND pe.purpose = 'pharmacy_home'
  LIMIT 1;

  IF NOT FOUND OR COALESCE(v_ep.is_active, false) IS NOT TRUE THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT *
  INTO v_product
  FROM public.pharmacy_products pr
  WHERE pr.id = p_product_id
    AND pr.pharmacy_id = v_ep.pharmacy_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'product_not_found');
  END IF;

  IF NOT public.ff_public_catalog_product_eligible_v1(
    v_product.name,
    v_product.category,
    COALESCE(v_product.classification_status::text, '')
  ) THEN
    RETURN jsonb_build_object(
      'status', 'not_eligible',
      'reason', 'excluded_or_medicine'
    );
  END IF;

  v_availability := COALESCE(v_product.availability_status::text, 'confirm_with_pharmacy');
  IF lower(v_availability) = 'unavailable' THEN
    RETURN jsonb_build_object(
      'status', 'not_eligible',
      'reason', 'unavailable',
      'product', jsonb_build_object(
        'id', v_product.id,
        'name', v_product.name
      )
    );
  END IF;

  v_requestable := true;

  RETURN jsonb_build_object(
    'status', 'ok',
    'product', jsonb_build_object(
      'id', v_product.id,
      'name', v_product.name,
      'brand', NULLIF(btrim(v_product.brand), ''),
      'category', NULLIF(btrim(v_product.category), ''),
      'subcategory', NULLIF(btrim(v_product.subcategory), ''),
      'availabilityStatus', v_availability,
      'requestable', v_requestable,
      'pharmacyId', v_ep.pharmacy_id,
      'pharmacyPublicId', v_ep.public_id
    )
  );
END;
$$;

COMMENT ON FUNCTION public.ff_public_catalog_product_for_reorder_v1(text, uuid) IS
  '133: comprueba elegibilidad de producto para volver a solicitar (sin precios).';

REVOKE ALL ON FUNCTION public.ff_public_catalog_product_for_reorder_v1(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_public_catalog_product_for_reorder_v1(text, uuid)
  TO anon, authenticated, service_role;
