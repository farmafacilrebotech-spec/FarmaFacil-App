CREATE OR REPLACE FUNCTION public.ff_kiosk_search_products_v1(p_credential_hash text, p_query text DEFAULT NULL::text, p_limit integer DEFAULT 40, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_session public.pharmacy_device_sessions%ROWTYPE;
  v_device public.pharmacy_devices%ROWTYPE;
  v_q text;
  v_q_like text;
  v_limit integer;
  v_offset integer;
  v_items jsonb;
  v_has_more boolean;
  v_mode text;
BEGIN
  IF p_credential_hash IS NULL OR length(btrim(p_credential_hash)) = 0 THEN
    RETURN jsonb_build_object('status', 'session_invalid');
  END IF;

  v_limit := greatest(1, least(COALESCE(p_limit, 40), 80));
  v_offset := greatest(0, least(COALESCE(p_offset, 0), 10000));
  v_q := nullif(btrim(COALESCE(p_query, '')), '');
  IF v_q IS NOT NULL AND length(v_q) > 80 THEN
    v_q := left(v_q, 80);
  END IF;

  IF v_q IS NOT NULL THEN
    v_q_like := replace(
      replace(
        replace(v_q, E'\\', E'\\\\'),
        '%',
        E'\\%'
      ),
      '_',
      E'\\_'
    );
  END IF;

  SELECT * INTO v_session
  FROM public.pharmacy_device_sessions
  WHERE credential_hash = btrim(p_credential_hash)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'session_invalid');
  END IF;

  IF v_session.revoked_at IS NOT NULL OR v_session.expires_at <= pg_catalog.now() THEN
    RETURN jsonb_build_object('status', 'session_revoked');
  END IF;

  SELECT * INTO v_device
  FROM public.pharmacy_devices
  WHERE id = v_session.device_id;

  IF NOT FOUND OR v_device.status <> 'active' OR v_device.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'session_revoked');
  END IF;

  IF v_device.pharmacy_id IS DISTINCT FROM v_session.pharmacy_id THEN
    RETURN jsonb_build_object('status', 'session_invalid');
  END IF;

  IF NOT public.ff_kiosk_pharmacy_runtime_allowed(v_session.pharmacy_id) THEN
    RETURN jsonb_build_object('status', 'commercially_blocked');
  END IF;

  v_mode := public.ff_pharmacy_catalog_mode(v_session.pharmacy_id);

  SELECT
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'name', p.name,
          'brand', p.brand,
          'sku', p.sku,
          'ean', p.ean,
          'category', p.category,
          'subcategory', p.subcategory,
          'price', CASE
            WHEN p.source IN ('generic', 'demo') THEN NULL
            ELSE p.price
          END,
          'stock', CASE
            WHEN p.source IN ('generic', 'demo') THEN NULL
            ELSE p.stock
          END,
          'availability_status', COALESCE(p.availability_status, 'available'),
          'is_active', p.is_active,
          'source', p.source
        )
        ORDER BY p.rn
      ) FILTER (WHERE p.rn <= v_limit),
      '[]'::jsonb
    ),
    COALESCE(bool_or(p.rn > v_limit), false)
  INTO v_items, v_has_more
  FROM (
    SELECT
      q.*,
      row_number() OVER (ORDER BY q.name_sort, q.id) AS rn
    FROM (
      SELECT
        pr.id,
        pr.name,
        pr.brand,
        pr.sku,
        pr.ean,
        pr.category,
        pr.subcategory,
        pr.price,
        pr.stock,
        pr.availability_status,
        pr.is_active,
        pr.source,
        lower(pr.name) AS name_sort
      FROM public.pharmacy_products pr
      WHERE pr.pharmacy_id = v_session.pharmacy_id
        AND pr.is_active IS TRUE
        AND public.ff_customer_catalog_product_visible_v1(pr.source, v_mode, pr.stock)
        AND public.ff_public_catalog_product_eligible_v1(
          pr.name,
          pr.category,
          pr.classification_status
        )
        AND (
          v_q IS NULL
          OR pr.name ILIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR COALESCE(pr.brand, '') ILIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR COALESCE(pr.sku, '') ILIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR COALESCE(pr.ean, '') ILIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR COALESCE(pr.national_code, '') ILIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR COALESCE(pr.category, '') ILIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR COALESCE(pr.subcategory, '') ILIKE '%' || v_q_like || '%' ESCAPE E'\\'
        )
      ORDER BY lower(pr.name), pr.id
      OFFSET v_offset
      LIMIT v_limit + 1
    ) q
  ) p;

  RETURN jsonb_build_object(
    'status', 'ok',
    'pharmacy_id', v_session.pharmacy_id,
    'catalog_mode', v_mode,
    'query', v_q,
    'offset', v_offset,
    'limit', v_limit,
    'has_more', v_has_more,
    'items', v_items
  );
END;
$function$

