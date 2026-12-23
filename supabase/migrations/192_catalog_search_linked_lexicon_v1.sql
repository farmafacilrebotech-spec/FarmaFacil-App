-- 192_catalog_search_linked_lexicon_v1.sql
-- El buscador y el asistente usan sinónimos y términos de búsqueda
-- de referencias vinculadas y visibles. No modifica permisos, stock,
-- precios, pedidos ni datos comerciales de farmacia.

CREATE OR REPLACE FUNCTION public.ff_linked_ref_lexicon_haystack_v1(p_product_id uuid)
RETURNS text
LANGUAGE sql
STABLE
PARALLEL SAFE
AS $$
  SELECT trim(both FROM regexp_replace(
    regexp_replace(
      lower(extensions.unaccent(
        'extensions.unaccent'::regdictionary,
        coalesce((
          SELECT string_agg(concat_ws(' ',
            array_to_string(r.synonyms, ' '),
            array_to_string(r.search_tags, ' '),
            r.family_label,
            r.subfamily_label
          ), ' ')
          FROM public.ff_pharmacy_catalog_bindings b
          JOIN public.ff_catalog_commercial_refs r ON r.id = b.commercial_ref_id
          WHERE b.pharmacy_product_id = p_product_id
            AND b.customer_visible IS TRUE
        ), '')
      )),
      '[^a-z0-9]+', ' ', 'g'
    ),
    '\s+', ' ', 'g'
  ));
$$;

REVOKE ALL ON FUNCTION public.ff_linked_ref_lexicon_haystack_v1(uuid) FROM PUBLIC, anon, authenticated;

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
  v_plan jsonb;
BEGIN
  IF p_credential_hash IS NULL OR length(btrim(p_credential_hash)) = 0 THEN
    RETURN jsonb_build_object('status', 'session_invalid');
  END IF;

  v_limit := greatest(1, least(COALESCE(p_limit, 40), 80));
  v_offset := greatest(0, least(COALESCE(p_offset, 0), 10000));
  v_q := nullif(btrim(COALESCE(p_query, '')), '');
  IF v_q IS NOT NULL AND length(v_q) > 120 THEN
    v_q := left(v_q, 120);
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

  IF v_q IS NOT NULL THEN
    v_plan := public.ff_search_prepare_v1(v_q);
  END IF;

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
          OR public.ff_catalog_search_match_haystack_v1(
            trim(both FROM concat_ws(' ',
              COALESCE(
                pr.search_haystack,
                public.ff_search_haystack_v1(
                  pr.name, pr.brand, pr.laboratory, pr.category, pr.subcategory,
                  pr.description, pr.national_code, pr.ean, pr.sku,
                  pr.source_family, pr.source_subfamily
                )
              ),
              public.ff_linked_ref_lexicon_haystack_v1(pr.id)
            )),
            v_plan
          )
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
$function$;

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
  v_plan jsonb;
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
  IF v_q IS NOT NULL AND length(v_q) > 120 THEN
    v_q := left(v_q, 120);
  END IF;
  IF v_q IS NOT NULL THEN
    v_q := public.ff_public_catalog_norm_v1(v_q);
    v_q_like := replace(replace(replace(v_q, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_');
  END IF;

  IF v_q IS NOT NULL THEN
    v_plan := public.ff_search_prepare_v1(v_q);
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
          WHEN public.ff_search_norm_v1(pr.name) = public.ff_search_norm_v1(v_q) THEN 0
          WHEN public.ff_search_norm_v1(pr.name) LIKE public.ff_search_norm_v1(v_q) || '%' THEN 1
          ELSE 2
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
          OR public.ff_catalog_search_match_haystack_v1(
            trim(both FROM concat_ws(' ',
              COALESCE(
                pr.search_haystack,
                public.ff_search_haystack_v1(
                  pr.name, pr.brand, pr.laboratory, pr.category, pr.subcategory,
                  pr.description, pr.national_code, pr.ean, pr.sku,
                  pr.source_family, pr.source_subfamily
                )
              ),
              public.ff_linked_ref_lexicon_haystack_v1(pr.id)
            )),
            v_plan
          )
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
$function$;

CREATE OR REPLACE FUNCTION public.ff_pharmacy_catalog_list_v1(p_pharmacy_id uuid, p_query text DEFAULT NULL::text, p_category text DEFAULT NULL::text, p_status text DEFAULT 'all'::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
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
  v_plan jsonb;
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

  IF v_q IS NOT NULL THEN
    v_plan := public.ff_search_prepare_v1(v_q);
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
      OR public.ff_catalog_search_match_haystack_v1(
        trim(both FROM concat_ws(' ',
          COALESCE(
            pr.search_haystack,
            public.ff_search_haystack_v1(
              pr.name, pr.brand, pr.laboratory, pr.category, pr.subcategory,
              pr.description, pr.national_code, pr.ean, pr.sku,
              pr.source_family, pr.source_subfamily
            )
          ),
          public.ff_linked_ref_lexicon_haystack_v1(pr.id)
        )),
        v_plan
      )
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
      OR public.ff_catalog_search_match_haystack_v1(
        trim(both FROM concat_ws(' ',
          COALESCE(
            pr.search_haystack,
            public.ff_search_haystack_v1(
              pr.name, pr.brand, pr.laboratory, pr.category, pr.subcategory,
              pr.description, pr.national_code, pr.ean, pr.sku,
              pr.source_family, pr.source_subfamily
            )
          ),
          public.ff_linked_ref_lexicon_haystack_v1(pr.id)
        )),
        v_plan
      )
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
