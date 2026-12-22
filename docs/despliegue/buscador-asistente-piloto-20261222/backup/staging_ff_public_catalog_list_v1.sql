CREATE OR REPLACE FUNCTION public.ff_public_catalog_list_v1(p_public_id text, p_query text DEFAULT NULL::text, p_limit integer DEFAULT 60, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_id text;
  v_ep public.public_entrypoints%ROWTYPE;
  v_pharmacy_name text;
  v_mode text;
  v_q text;
  v_q_like text;
  v_limit integer;
  v_offset integer;
  v_items jsonb;
  v_has_more boolean;
BEGIN
  v_id := lower(btrim(COALESCE(p_public_id, '')));
  IF v_id IS NULL OR v_id = '' OR v_id !~ '^[a-z0-9][a-z0-9\-]{2,63}$' THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT * INTO v_ep
  FROM public.public_entrypoints pe
  WHERE pe.public_id = v_id
    AND pe.purpose = 'pharmacy_home'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_ep.is_active IS NOT TRUE
     OR (v_ep.expires_at IS NOT NULL AND v_ep.expires_at <= pg_catalog.now()) THEN
    RETURN jsonb_build_object('status', 'inactive');
  END IF;

  SELECT p.name INTO v_pharmacy_name
  FROM public.pharmacies p
  WHERE p.id = v_ep.pharmacy_id;

  IF v_pharmacy_name IS NULL THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  v_mode := public.ff_pharmacy_catalog_mode(v_ep.pharmacy_id);
  v_limit := greatest(1, least(COALESCE(p_limit, 60), 100));
  v_offset := greatest(0, least(COALESCE(p_offset, 0), 10000));
  v_q := nullif(btrim(COALESCE(p_query, '')), '');
  IF v_q IS NOT NULL AND length(v_q) > 80 THEN
    v_q := left(v_q, 80);
  END IF;
  IF v_q IS NOT NULL THEN
    v_q := public.ff_public_catalog_norm_v1(v_q);
    v_q_like := replace(replace(replace(v_q, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_');
  END IF;

  -- La búsqueda se aplica sobre TODO el catálogo elegible ANTES de LIMIT/OFFSET.
  -- Orden: coincidencias por nombre primero; luego marca/código/categoría.
  SELECT
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'name', p.name,
          'brand', p.brand,
          'ean', p.ean,
          'category', p.category,
          'subcategory', p.subcategory,
          'sku', p.sku,
          'availability_status', COALESCE(p.availability_status, 'available'),
          'source', p.source,
          'requestable', true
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
      row_number() OVER (ORDER BY q.match_rank, q.name_sort, q.id) AS rn
    FROM (
      SELECT
        pr.id,
        pr.name,
        pr.brand,
        pr.ean,
        pr.category,
        pr.subcategory,
        pr.sku,
        pr.availability_status,
        pr.source,
        lower(pr.name) AS name_sort,
        CASE
          WHEN v_q IS NULL THEN 0
          WHEN public.ff_public_catalog_norm_v1(pr.name)
               LIKE '%' || v_q_like || '%' ESCAPE E'\\' THEN 0
          ELSE 1
        END AS match_rank
      FROM public.pharmacy_products pr
      WHERE pr.pharmacy_id = v_ep.pharmacy_id
        AND pr.is_active IS TRUE
        AND public.ff_customer_catalog_product_visible_v1(pr.source, v_mode, pr.stock)
        AND public.ff_public_catalog_product_eligible_v1(
          pr.name,
          pr.category,
          pr.classification_status
        )
        AND (
          v_q IS NULL
          OR public.ff_public_catalog_norm_v1(pr.name)
               LIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR public.ff_public_catalog_norm_v1(COALESCE(pr.brand, ''))
               LIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR public.ff_public_catalog_norm_v1(COALESCE(pr.sku, ''))
               LIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR COALESCE(pr.ean, '') ILIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR COALESCE(pr.national_code, '') ILIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR public.ff_public_catalog_norm_v1(COALESCE(pr.category, ''))
               LIKE '%' || v_q_like || '%' ESCAPE E'\\'
          OR public.ff_public_catalog_norm_v1(COALESCE(pr.subcategory, ''))
               LIKE '%' || v_q_like || '%' ESCAPE E'\\'
        )
      ORDER BY match_rank, lower(pr.name), pr.id
      OFFSET v_offset
      LIMIT v_limit + 1
    ) q
  ) p;

  -- No exponer pharmacy_id (mismo criterio que 044/055).
  RETURN jsonb_build_object(
    'status', 'ok',
    'public_id', v_ep.public_id,
    'pharmacy_name', v_pharmacy_name,
    'catalog_mode', v_mode,
    'query', v_q,
    'offset', v_offset,
    'limit', v_limit,
    'has_more', v_has_more,
    'items', v_items,
    'note', CASE
      WHEN v_mode = 'generic' AND COALESCE(jsonb_array_length(v_items), 0) = 0 THEN
        'Esta farmacia todavía no tiene catálogo publicado.'
      WHEN v_mode = 'generic' THEN
        'Tipos genéricos: disponibilidad pendiente de confirmación por la farmacia.'
      ELSE
        'Catálogo propio de la farmacia.'
    END
  );
END;
$function$

