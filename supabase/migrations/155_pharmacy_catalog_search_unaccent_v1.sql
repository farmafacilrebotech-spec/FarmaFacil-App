-- 155_pharmacy_catalog_search_unaccent_v1.sql
-- Búsqueda del catálogo profesional: nombre, categoría, marca, SKU, CN y EAN,
-- sin distinguir tildes ni mayúsculas. No cambia reglas públicas, precios,
-- stock, pedidos ni el catálogo maestro.

CREATE OR REPLACE FUNCTION public.ff_pharmacy_catalog_list_v1(
  p_pharmacy_id uuid,
  p_query text DEFAULT NULL,
  p_category text DEFAULT NULL,
  p_status text DEFAULT 'all',
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_mode text;
  v_q text;
  v_q_like text;
  v_status text := lower(btrim(COALESCE(p_status, 'all')));
  v_category text := NULLIF(btrim(COALESCE(p_category, '')), '');
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_total integer := 0;
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF p_pharmacy_id IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  IF NOT (
    public.ff_has_platform_permission('platform.pharmacies.read')
    OR public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_is_active_member(p_pharmacy_id)
      AND public.ff_has_pharmacy_permission(p_pharmacy_id, 'catalog.view')
    )
  ) THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  v_mode := public.ff_pharmacy_catalog_mode(p_pharmacy_id);
  v_q := NULLIF(btrim(COALESCE(p_query, '')), '');
  IF v_q IS NOT NULL THEN
    v_q := public.ff_public_catalog_norm_v1(v_q);
    v_q_like := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  END IF;

  SELECT count(*)::integer
  INTO v_total
  FROM public.pharmacy_products pr
  WHERE pr.pharmacy_id = p_pharmacy_id
    AND public.ff_pharmacy_product_visible_in_active_catalog(pr.source, v_mode)
    AND (
      v_status = 'all'
      OR (
        v_status = 'active'
        AND pr.is_active IS TRUE
        AND COALESCE(pr.category, '') IS DISTINCT FROM 'Pendiente de clasificar'
        AND COALESCE(pr.category, '') IS DISTINCT FROM 'pending_classification'
      )
      OR (
        v_status = 'inactive'
        AND pr.is_active IS FALSE
        AND COALESCE(pr.category, '') IS DISTINCT FROM 'Pendiente de clasificar'
        AND COALESCE(pr.category, '') IS DISTINCT FROM 'pending_classification'
      )
      OR (
        v_status = 'pending'
        AND pr.category IN ('Pendiente de clasificar', 'pending_classification')
      )
      OR (
        v_status = 'uncategorized'
        AND (pr.category IS NULL OR btrim(pr.category) = '')
      )
    )
    AND (
      v_category IS NULL
      OR v_category = 'all'
      OR pr.category = v_category
    )
    AND (
      v_q IS NULL
      OR public.ff_public_catalog_norm_v1(pr.name) LIKE '%' || v_q_like || '%' ESCAPE E'\\'
      OR public.ff_public_catalog_norm_v1(COALESCE(pr.sku, '')) LIKE '%' || v_q_like || '%' ESCAPE E'\\'
      OR public.ff_public_catalog_norm_v1(COALESCE(pr.ean, '')) LIKE '%' || v_q_like || '%' ESCAPE E'\\'
      OR public.ff_public_catalog_norm_v1(COALESCE(pr.national_code, '')) LIKE '%' || v_q_like || '%' ESCAPE E'\\'
      OR public.ff_public_catalog_norm_v1(COALESCE(pr.brand, '')) LIKE '%' || v_q_like || '%' ESCAPE E'\\'
      OR public.ff_public_catalog_norm_v1(COALESCE(pr.category, '')) LIKE '%' || v_q_like || '%' ESCAPE E'\\'
    );

  SELECT COALESCE(jsonb_agg(item ORDER BY name_sort, id), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT
      pr.id,
      lower(pr.name) AS name_sort,
      jsonb_build_object(
        'id', pr.id,
        'pharmacy_id', pr.pharmacy_id,
        'sku', pr.sku,
        'ean', pr.ean,
        'national_code', pr.national_code,
        'name', pr.name,
        'brand', pr.brand,
        'category', pr.category,
        'source_family', pr.source_family,
        'subcategory', pr.subcategory,
        'price', pr.price,
        'stock', pr.stock,
        'min_stock', pr.min_stock,
        'is_active', pr.is_active,
        'is_featured', pr.is_featured,
        'source', pr.source,
        'source_ref', pr.source_ref,
        'availability_status', pr.availability_status,
        'master_catalog_id', pr.master_catalog_id,
        'created_at', pr.created_at,
        'updated_at', pr.updated_at
      ) AS item
    FROM public.pharmacy_products pr
    WHERE pr.pharmacy_id = p_pharmacy_id
      AND public.ff_pharmacy_product_visible_in_active_catalog(pr.source, v_mode)
      AND (
        v_status = 'all'
        OR (
          v_status = 'active'
          AND pr.is_active IS TRUE
          AND COALESCE(pr.category, '') IS DISTINCT FROM 'Pendiente de clasificar'
          AND COALESCE(pr.category, '') IS DISTINCT FROM 'pending_classification'
        )
        OR (
          v_status = 'inactive'
          AND pr.is_active IS FALSE
          AND COALESCE(pr.category, '') IS DISTINCT FROM 'Pendiente de clasificar'
          AND COALESCE(pr.category, '') IS DISTINCT FROM 'pending_classification'
        )
        OR (
          v_status = 'pending'
          AND pr.category IN ('Pendiente de clasificar', 'pending_classification')
        )
        OR (
          v_status = 'uncategorized'
          AND (pr.category IS NULL OR btrim(pr.category) = '')
        )
      )
      AND (
        v_category IS NULL
        OR v_category = 'all'
        OR pr.category = v_category
      )
      AND (
        v_q IS NULL
        OR public.ff_public_catalog_norm_v1(pr.name) LIKE '%' || v_q_like || '%' ESCAPE E'\\'
        OR public.ff_public_catalog_norm_v1(COALESCE(pr.sku, '')) LIKE '%' || v_q_like || '%' ESCAPE E'\\'
        OR public.ff_public_catalog_norm_v1(COALESCE(pr.ean, '')) LIKE '%' || v_q_like || '%' ESCAPE E'\\'
        OR public.ff_public_catalog_norm_v1(COALESCE(pr.national_code, '')) LIKE '%' || v_q_like || '%' ESCAPE E'\\'
        OR public.ff_public_catalog_norm_v1(COALESCE(pr.brand, '')) LIKE '%' || v_q_like || '%' ESCAPE E'\\'
        OR public.ff_public_catalog_norm_v1(COALESCE(pr.category, '')) LIKE '%' || v_q_like || '%' ESCAPE E'\\'
      )
    ORDER BY lower(pr.name), pr.id
    LIMIT v_limit
    OFFSET v_offset
  ) page;

  RETURN jsonb_build_object(
    'status', 'ok',
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset,
    'items', v_items
  );
END;
$function$;

COMMENT ON FUNCTION public.ff_pharmacy_catalog_list_v1(uuid, text, text, text, integer, integer) IS
  '155: listado profesional con búsqueda sin tildes por nombre, categoría, marca, SKU, CN y EAN.';

REVOKE ALL ON FUNCTION public.ff_pharmacy_catalog_list_v1(uuid, text, text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_pharmacy_catalog_list_v1(uuid, text, text, text, integer, integer)
  TO authenticated, service_role;
