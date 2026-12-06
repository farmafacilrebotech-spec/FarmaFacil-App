-- =============================================================================
-- 126_public_catalog_search_brand_medicine_guard_v1.sql
-- P0 (STAGING) — catálogo público QR: búsqueda en servidor por marca/EAN/códigos,
-- exclusión de medicamentos sin CIMA y gate preparing sin aceptación obligatoria.
--
-- Contenido:
--   1) ff_public_catalog_norm_v1 (unaccent si existe; si no, lower).
--   2) ff_public_catalog_name_looks_like_rx_v1 / ff_public_catalog_product_eligible_v1.
--   3) ff_public_catalog_list_v1: busca name/brand/sku/ean/national_code/categoría
--      sobre TODO el catálogo antes de LIMIT; devuelve brand/ean/has_more; p_offset.
--      (Cambio de firma 3→4 args: DROP de la 3-args + CREATE de la 4-args con
--       p_offset DEFAULT 0; las llamadas con 3 args nombrados siguen funcionando.)
--   4) ff_public_catalog_create_request_v1 (8 args, misma firma que 072): rechaza
--      productos no elegibles con status 'product_not_requestable'.
--   5) ff_kiosk_search_products_v1: mismo filtro de elegibilidad.
--   6) ff_public_qr_may_enter_preparing_v1: valorado → 'ok' sin customer_accepted_at
--      (rechazo explícito sigue bloqueando).
--   7) Backfill STAGING: classification_status = 'excluded_medicine' para productos
--      con patrón de medicamento Rx. SOLO UPDATE de classification_status; no borra.
--
-- Depende de: 055, 057/072, 062, 089 (classification_status, national_code), 125.
-- NO borra productos ni pedidos. NO toca CIMA, contraseñas ni producción.
-- Pensada para STAGING: abortar si app.ff_environment = 'production'.
-- Colisión: 126 libre tras 125 (verificado en supabase/migrations).
--
-- ROLLBACK manual (resumen al final del archivo).
-- =============================================================================

DO $guard$
BEGIN
  IF lower(COALESCE(current_setting('app.ff_environment', true), '')) = 'production' THEN
    RAISE EXCEPTION '126: migración solo para STAGING (app.ff_environment=production).';
  END IF;
END
$guard$;

-- -----------------------------------------------------------------------------
-- 1) Normalización de búsqueda (unaccent opcional)
-- -----------------------------------------------------------------------------
DO $ext$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'unaccent')
     AND EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'unaccent') THEN
    BEGIN
      CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA extensions;
    EXCEPTION WHEN others THEN
      BEGIN
        CREATE EXTENSION IF NOT EXISTS unaccent;
      EXCEPTION WHEN others THEN
        RAISE NOTICE '126: unaccent no disponible; se usa lower() sin quitar acentos.';
      END;
    END;
  END IF;
END
$ext$;

DO $norm$
DECLARE
  v_ns name;
BEGIN
  SELECT n.nspname INTO v_ns
  FROM pg_extension e
  JOIN pg_namespace n ON n.oid = e.extnamespace
  WHERE e.extname = 'unaccent';

  IF v_ns IS NOT NULL THEN
    EXECUTE format(
      $f$CREATE OR REPLACE FUNCTION public.ff_public_catalog_norm_v1(p text)
         RETURNS text LANGUAGE sql STABLE
         SET search_path = pg_catalog, public
         AS $b$ SELECT lower(%s(%L::regdictionary, COALESCE(p, ''))) $b$$f$,
      quote_ident(v_ns) || '.unaccent',
      quote_ident(v_ns) || '.unaccent'
    );
  ELSE
    EXECUTE $f$CREATE OR REPLACE FUNCTION public.ff_public_catalog_norm_v1(p text)
         RETURNS text LANGUAGE sql IMMUTABLE
         SET search_path = pg_catalog, public
         AS $b$ SELECT lower(COALESCE(p, '')) $b$$f$;
  END IF;
END
$norm$;

REVOKE ALL ON FUNCTION public.ff_public_catalog_norm_v1(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_public_catalog_norm_v1(text)
  TO anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2) Elegibilidad pública (espejo de lib/catalog/public-catalog-eligibility.ts)
--    Nota ARE de PostgreSQL: \y = límite de palabra (\b es backspace).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_public_catalog_name_looks_like_rx_v1(p_name text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT
    COALESCE(btrim(p_name), '') <> ''
    AND (
      p_name ~* 'fus.dic|mupirocina|amoxicilina|azitromicina|claritromicina|ciprofloxacino|levofloxacino|clindamicina|eritromicina|gentamicina|neomicina|bacitracina|metronidazol|prednisona|prednicarbato|betametasona|clobetasol|hidrocortisona\s+\d'
      OR p_name ~* '\y(ibuprofeno|paracetamol|naproxeno|diclofenaco|ketoprofeno|dexketoprofeno|metamizol|omeprazol)\s+\d'
      OR (
        p_name ~* '\y\d+([.,]\d+)?\s*(mg|mcg|µg|ui)\s*/\s*(g|ml)\y'
        AND p_name ~* '\y(crema|pomada|gel|colirio|jarabe|suspensi.n|comprimidos?|c.psulas?|inyectable|soluci.n)\y'
      )
    );
$$;

COMMENT ON FUNCTION public.ff_public_catalog_name_looks_like_rx_v1(text) IS
  '126: heurística conservadora de nombre típico de medicamento Rx (red de seguridad; la fuente principal es classification_status).';

CREATE OR REPLACE FUNCTION public.ff_public_catalog_product_eligible_v1(
  p_name text,
  p_category text,
  p_classification_status text
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_status text := lower(btrim(COALESCE(p_classification_status, '')));
  v_cat text := btrim(COALESCE(p_category, ''));
  v_cat_pending boolean;
BEGIN
  v_cat_pending := v_cat ~* '^(pendiente|pending|sin clasificar|sin categor.a)';

  IF v_status = 'excluded_medicine' THEN
    RETURN false;
  END IF;

  -- Elegibilidad desconocida: pending_classification SIN categoría utilizable.
  -- (Con categoría de familia origen del import 090 sigue visible.)
  IF v_status = 'pending_classification' AND (v_cat = '' OR v_cat_pending) THEN
    RETURN false;
  END IF;

  IF v_cat <> '' AND v_cat_pending THEN
    RETURN false;
  END IF;

  IF public.ff_public_catalog_name_looks_like_rx_v1(p_name) THEN
    RETURN false;
  END IF;

  RETURN true;
END;
$$;

COMMENT ON FUNCTION public.ff_public_catalog_product_eligible_v1(text, text, text) IS
  '126: true si el producto puede mostrarse/solicitarse en catálogo público QR (clasificación local).';

REVOKE ALL ON FUNCTION public.ff_public_catalog_name_looks_like_rx_v1(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ff_public_catalog_product_eligible_v1(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_public_catalog_name_looks_like_rx_v1(text)
  TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ff_public_catalog_product_eligible_v1(text, text, text)
  TO anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3) Listado público QR con búsqueda completa + paginación
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.ff_public_catalog_list_v1(text, text, integer);

CREATE OR REPLACE FUNCTION public.ff_public_catalog_list_v1(
  p_public_id text,
  p_query text DEFAULT NULL,
  p_limit integer DEFAULT 60,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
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
        AND public.ff_pharmacy_product_visible_in_active_catalog(pr.source, v_mode)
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
      WHEN v_mode = 'generic' THEN
        'Tipos genéricos: disponibilidad pendiente de confirmación por la farmacia. Sin precios ni stock.'
      ELSE
        'Catálogo propio de la farmacia.'
    END
  );
END;
$$;

COMMENT ON FUNCTION public.ff_public_catalog_list_v1(text, text, integer, integer) IS
  '126: listado público QR; búsqueda name/brand/sku/ean/national_code/categoría sobre todo el catálogo elegible, p_offset, has_more, límite máx. 100. Excluye medicamentos/pendientes.';

REVOKE ALL ON FUNCTION public.ff_public_catalog_list_v1(text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_public_catalog_list_v1(text, text, integer, integer)
  TO anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4) Crear solicitud QR: rechazar productos no elegibles (misma firma que 072)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_public_catalog_create_request_v1(
  p_public_id text,
  p_items jsonb,
  p_client_request_id text,
  p_customer_name text,
  p_customer_phone text,
  p_privacy_accepted boolean,
  p_customer_note text DEFAULT NULL,
  p_link_to_customer boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_id text;
  v_ep public.public_entrypoints%ROWTYPE;
  v_pharmacy_name text;
  v_mode text;
  v_request_id text;
  v_name text;
  v_phone_raw text;
  v_phone text;
  v_note text;
  v_existing public.pharmacy_orders%ROWTYPE;
  v_recent_count integer;
  v_item jsonb;
  v_product_id uuid;
  v_qty integer;
  v_product public.pharmacy_products%ROWTYPE;
  v_unit numeric(12, 2);
  v_line_total numeric(12, 2);
  v_total numeric(12, 2) := 0;
  v_next bigint;
  v_order_id uuid;
  v_display text;
  v_lines jsonb := '[]'::jsonb;
  v_seen uuid[] := ARRAY[]::uuid[];
  v_pricing_pending boolean := true;
  v_uid uuid := auth.uid();
  v_link_profile_id uuid := NULL;
  v_kind text;
BEGIN
  v_id := lower(btrim(COALESCE(p_public_id, '')));
  IF v_id IS NULL OR v_id = '' OR v_id !~ '^[a-z0-9][a-z0-9\-]{2,63}$' THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  v_request_id := nullif(btrim(COALESCE(p_client_request_id, '')), '');
  IF v_request_id IS NULL OR length(v_request_id) > 128 THEN
    RETURN jsonb_build_object('status', 'invalid_request');
  END IF;

  IF p_privacy_accepted IS NOT TRUE THEN
    RETURN jsonb_build_object('status', 'privacy_required');
  END IF;

  v_name := nullif(btrim(COALESCE(p_customer_name, '')), '');
  IF v_name IS NULL OR length(v_name) < 2 OR length(v_name) > 80 THEN
    RETURN jsonb_build_object('status', 'invalid_customer_name');
  END IF;
  IF v_name ~ '[[:cntrl:]]' THEN
    RETURN jsonb_build_object('status', 'invalid_customer_name');
  END IF;

  v_phone_raw := nullif(btrim(COALESCE(p_customer_phone, '')), '');
  IF v_phone_raw IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid_customer_phone');
  END IF;
  v_phone := regexp_replace(v_phone_raw, '[^0-9+]', '', 'g');
  IF v_phone ~ '^\+34' THEN
    v_phone := substring(v_phone from 4);
  ELSIF v_phone ~ '^0034' THEN
    v_phone := substring(v_phone from 5);
  ELSIF v_phone ~ '^34[6-9]' AND length(v_phone) = 11 THEN
    v_phone := substring(v_phone from 3);
  END IF;
  IF v_phone !~ '^[6-9][0-9]{8}$' THEN
    RETURN jsonb_build_object('status', 'invalid_customer_phone');
  END IF;

  v_note := nullif(btrim(COALESCE(p_customer_note, '')), '');
  IF v_note IS NOT NULL THEN
    IF length(v_note) > 280 OR v_note ~ '[[:cntrl:]]' THEN
      RETURN jsonb_build_object('status', 'invalid_note');
    END IF;
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RETURN jsonb_build_object('status', 'empty_cart');
  END IF;

  IF jsonb_array_length(p_items) > 20 THEN
    RETURN jsonb_build_object('status', 'invalid_cart');
  END IF;

  -- Vínculo cuenta: opt-in explícito + SOLO auth.uid() + customer|both.
  -- p_link_to_customer false/NULL → nunca vincula (invitado, aunque haya sesión).
  -- No hay parámetro de profile_id; no se usa coincidencia de teléfono.
  IF p_link_to_customer IS TRUE AND v_uid IS NOT NULL THEN
    SELECT p.account_kind INTO v_kind
    FROM public.profiles p
    WHERE p.id = v_uid;

    IF FOUND AND public.ff_profile_is_customer_kind(v_kind) THEN
      v_link_profile_id := v_uid;
    END IF;
  END IF;

  SELECT * INTO v_ep
  FROM public.public_entrypoints pe
  WHERE pe.public_id = v_id
    AND pe.purpose = 'pharmacy_home'
  LIMIT 1
  FOR SHARE;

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

  IF NOT public.ff_pharmacy_is_operable(v_ep.pharmacy_id) THEN
    RETURN jsonb_build_object('status', 'pharmacy_unavailable');
  END IF;

  IF NOT public.ff_pharmacy_has_module(v_ep.pharmacy_id, 'entrypoint_qr') THEN
    RETURN jsonb_build_object('status', 'public_catalog_disabled');
  END IF;

  IF NOT public.ff_pharmacy_has_module(v_ep.pharmacy_id, 'orders') THEN
    RETURN jsonb_build_object('status', 'orders_not_entitled');
  END IF;

  IF NOT public.ff_public_catalog_request_allowed(v_ep.pharmacy_id) THEN
    RETURN jsonb_build_object('status', 'commercially_blocked');
  END IF;

  v_mode := public.ff_pharmacy_catalog_mode(v_ep.pharmacy_id);

  SELECT *
  INTO v_existing
  FROM public.pharmacy_orders
  WHERE pharmacy_id = v_ep.pharmacy_id
    AND client_request_id = v_request_id;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'status', 'ok',
      'idempotent', true,
      'display_number', v_existing.display_number,
      'order_number', v_existing.order_number,
      'order_status', v_existing.status,
      'payment_status', v_existing.payment_status,
      'pricing_pending', (v_existing.payment_status = 'pending_confirmation'),
      'total_amount', v_existing.total_amount,
      'currency', v_existing.currency,
      'pharmacy_name', v_pharmacy_name,
      'catalog_mode', v_mode,
      'created_at', v_existing.created_at,
      'linked_to_customer', (v_existing.customer_profile_id IS NOT NULL)
    );
  END IF;

  SELECT count(*)::integer INTO v_recent_count
  FROM public.pharmacy_orders o
  WHERE o.pharmacy_id = v_ep.pharmacy_id
    AND o.source = 'public_qr'
    AND o.customer_phone = v_phone
    AND o.created_at > (pg_catalog.now() - interval '1 hour');

  IF v_recent_count >= 5 THEN
    RETURN jsonb_build_object('status', 'rate_limited');
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RETURN jsonb_build_object('status', 'invalid_cart');
    END IF;

    BEGIN
      v_product_id := NULLIF(btrim(COALESCE(v_item->>'product_id', '')), '')::uuid;
    EXCEPTION
      WHEN invalid_text_representation THEN
        RETURN jsonb_build_object('status', 'invalid_product');
    END;

    IF v_product_id IS NULL THEN
      RETURN jsonb_build_object('status', 'invalid_product');
    END IF;

    IF v_product_id = ANY (v_seen) THEN
      RETURN jsonb_build_object('status', 'duplicate_product_in_cart');
    END IF;
    v_seen := array_append(v_seen, v_product_id);

    BEGIN
      v_qty := (v_item->>'quantity')::integer;
    EXCEPTION
      WHEN others THEN
        RETURN jsonb_build_object('status', 'invalid_quantity');
    END;

    IF v_qty IS NULL OR v_qty < 1 OR v_qty > 20 THEN
      RETURN jsonb_build_object('status', 'invalid_quantity');
    END IF;

    SELECT *
    INTO v_product
    FROM public.pharmacy_products
    WHERE id = v_product_id
    FOR SHARE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('status', 'product_not_found', 'product_id', v_product_id);
    END IF;

    IF v_product.pharmacy_id IS DISTINCT FROM v_ep.pharmacy_id THEN
      RETURN jsonb_build_object('status', 'product_wrong_pharmacy', 'product_id', v_product_id);
    END IF;

    IF v_product.is_active IS NOT TRUE THEN
      RETURN jsonb_build_object('status', 'product_inactive', 'product_id', v_product_id);
    END IF;

    IF NOT public.ff_pharmacy_product_visible_in_active_catalog(v_product.source, v_mode) THEN
      RETURN jsonb_build_object('status', 'product_not_visible', 'product_id', v_product_id);
    END IF;

    -- 126: medicamentos / pendientes de clasificar NO son solicitables por QR público.
    IF NOT public.ff_public_catalog_product_eligible_v1(
      v_product.name,
      v_product.category,
      v_product.classification_status
    ) THEN
      RETURN jsonb_build_object('status', 'product_not_requestable', 'product_id', v_product_id);
    END IF;

    IF lower(COALESCE(v_product.availability_status, 'available')) = 'unavailable' THEN
      RETURN jsonb_build_object('status', 'product_unavailable', 'product_id', v_product_id);
    END IF;

    IF v_mode = 'generic' OR v_product.price IS NULL THEN
      v_unit := 0;
    ELSE
      v_unit := round(GREATEST(v_product.price, 0)::numeric, 2);
    END IF;

    v_line_total := round(v_unit * v_qty, 2);
    v_total := v_total + v_line_total;

    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'product_name', v_product.name,
        'quantity', v_qty,
        'unit_price', v_unit,
        'line_total', v_line_total
      )
    );
  END LOOP;

  IF v_total < 0 THEN
    RETURN jsonb_build_object('status', 'invalid_total');
  END IF;

  v_pricing_pending := true;

  INSERT INTO public.pharmacy_order_counters (pharmacy_id, last_number, updated_at)
  VALUES (v_ep.pharmacy_id, 0, pg_catalog.now())
  ON CONFLICT (pharmacy_id) DO NOTHING;

  UPDATE public.pharmacy_order_counters
  SET
    last_number = last_number + 1,
    updated_at = pg_catalog.now()
  WHERE pharmacy_id = v_ep.pharmacy_id
  RETURNING last_number INTO v_next;

  v_display := lpad(v_next::text, 4, '0');

  INSERT INTO public.pharmacy_orders (
    pharmacy_id,
    order_number,
    display_number,
    source,
    device_id,
    device_session_id,
    status,
    payment_status,
    total_amount,
    currency,
    client_request_id,
    customer_name,
    customer_phone,
    privacy_accepted_at,
    customer_note,
    customer_profile_id
  )
  VALUES (
    v_ep.pharmacy_id,
    v_next,
    v_display,
    'public_qr',
    NULL,
    NULL,
    'request_pending',
    'pending_confirmation',
    v_total,
    'EUR',
    v_request_id,
    v_name,
    v_phone,
    pg_catalog.now(),
    v_note,
    v_link_profile_id
  )
  RETURNING id INTO v_order_id;

  INSERT INTO public.pharmacy_order_items (
    order_id,
    pharmacy_id,
    product_id,
    product_name,
    quantity,
    unit_price,
    line_total
  )
  SELECT
    v_order_id,
    v_ep.pharmacy_id,
    (elem->>'product_id')::uuid,
    elem->>'product_name',
    (elem->>'quantity')::integer,
    (elem->>'unit_price')::numeric,
    (elem->>'line_total')::numeric
  FROM jsonb_array_elements(v_lines) AS elem;

  RETURN jsonb_build_object(
    'status', 'ok',
    'idempotent', false,
    'display_number', v_display,
    'order_number', v_next,
    'order_status', 'request_pending',
    'payment_status', 'pending_confirmation',
    'pricing_pending', v_pricing_pending,
    'total_amount', v_total,
    'currency', 'EUR',
    'pharmacy_name', v_pharmacy_name,
    'catalog_mode', v_mode,
    'items_count', jsonb_array_length(v_lines),
    'linked_to_customer', (v_link_profile_id IS NOT NULL)
  );
END;
$$;

COMMENT ON FUNCTION public.ff_public_catalog_create_request_v1(text, jsonb, text, text, text, boolean, text, boolean) IS
  'Solicitud QR por public_id. 126: rechaza medicamentos/pendientes (product_not_requestable). Vincula customer_profile_id=auth.uid() solo si p_link_to_customer y account_kind customer|both.';

REVOKE ALL ON FUNCTION public.ff_public_catalog_create_request_v1(text, jsonb, text, text, text, boolean, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_public_catalog_create_request_v1(text, jsonb, text, text, text, boolean, text, boolean)
  TO anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5) Kiosko: mismo filtro de elegibilidad
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_kiosk_search_products_v1(
  p_credential_hash text,
  p_query text DEFAULT NULL,
  p_limit integer DEFAULT 40
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_session public.pharmacy_device_sessions%ROWTYPE;
  v_device public.pharmacy_devices%ROWTYPE;
  v_q text;
  v_q_like text;
  v_limit integer;
  v_items jsonb;
  v_mode text;
BEGIN
  IF p_credential_hash IS NULL OR length(btrim(p_credential_hash)) = 0 THEN
    RETURN jsonb_build_object('status', 'session_invalid');
  END IF;

  v_limit := greatest(1, least(COALESCE(p_limit, 40), 80));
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

  SELECT COALESCE(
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
      ORDER BY p.name_sort, p.id
    ),
    '[]'::jsonb
  )
  INTO v_items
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
      AND public.ff_pharmacy_product_visible_in_active_catalog(pr.source, v_mode)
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
    LIMIT v_limit
  ) p;

  RETURN jsonb_build_object(
    'status', 'ok',
    'pharmacy_id', v_session.pharmacy_id,
    'catalog_mode', v_mode,
    'query', v_q,
    'items', v_items
  );
END;
$$;

COMMENT ON FUNCTION public.ff_kiosk_search_products_v1(text, text, integer) IS
  'Búsqueda kiosko filtrada por catalog_mode. 126: excluye medicamentos/pendientes. Genéricos sin price/stock inventados.';

REVOKE ALL ON FUNCTION public.ff_kiosk_search_products_v1(text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_kiosk_search_products_v1(text, text, integer)
  TO anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 6) Gate preparing public_qr: valorado → ok (aceptación del cliente OPCIONAL)
--    Los RPC de cambio de estado (060/061/062/106) llaman a esta función.
--    Rechazo explícito del cliente sigue bloqueando. Sin escrituras en customer_accepted_at.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_public_qr_may_enter_preparing_v1(
  p_order public.pharmacy_orders
)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF p_order.source IS DISTINCT FROM 'public_qr' THEN
    RETURN 'ok';
  END IF;

  IF p_order.customer_rejected_at IS NOT NULL THEN
    RETURN 'quote_rejected';
  END IF;

  IF p_order.lines_valued_at IS NOT NULL THEN
    RETURN 'ok';
  END IF;

  IF COALESCE(p_order.quote_legacy_total_only, false) IS TRUE THEN
    RETURN 'ok';
  END IF;

  RETURN 'valuation_required';
END;
$$;

COMMENT ON FUNCTION public.ff_public_qr_may_enter_preparing_v1(public.pharmacy_orders) IS
  'Gate preparing public_qr (126). ok | valuation_required | quote_rejected. Valorado => ok sin customer_accepted_at.';

-- -----------------------------------------------------------------------------
-- 7) Backfill STAGING: marcar medicamentos Rx como excluded_medicine
--    SOLO classification_status. Nunca DELETE. Idempotente.
--    Incluye «ÁCIDO FUSÍDICO» (p. ej. ISDIN) por patrón fus.dic.
--    Revisar el conteo en NOTICE; revertir con el SQL de rollback si procede.
-- -----------------------------------------------------------------------------
DO $backfill$
DECLARE
  v_count integer;
BEGIN
  -- El trigger 074 exige catalog.manage/stock vía auth.uid(); en migraciones
  -- (rol postgres sin sesión) hay que desactivarlo solo para este UPDATE.
  ALTER TABLE public.pharmacy_products
    DISABLE TRIGGER pharmacy_products_enforce_catalog_write;

  UPDATE public.pharmacy_products pr
  SET classification_status = 'excluded_medicine'
  WHERE pr.classification_status IS DISTINCT FROM 'excluded_medicine'
    AND public.ff_public_catalog_name_looks_like_rx_v1(pr.name);

  GET DIAGNOSTICS v_count = ROW_COUNT;

  ALTER TABLE public.pharmacy_products
    ENABLE TRIGGER pharmacy_products_enforce_catalog_write;

  RAISE NOTICE '126: % producto(s) marcados excluded_medicine (solo classification_status).', v_count;
EXCEPTION
  WHEN OTHERS THEN
    ALTER TABLE public.pharmacy_products
      ENABLE TRIGGER pharmacy_products_enforce_catalog_write;
    RAISE;
END
$backfill$;

-- =============================================================================
-- ROLLBACK manual (staging):
--   -- a) Gate: reponer cuerpo 062 (quote_awaiting_customer_acceptance si valorado sin accept).
--   -- b) create_request: reponer cuerpo 072. Kiosk: reponer cuerpo 055.
--   -- c) DROP FUNCTION IF EXISTS public.ff_public_catalog_list_v1(text, text, integer, integer);
--   --    y reponer 055 (3 args).
--   -- d) DROP FUNCTION IF EXISTS public.ff_public_catalog_product_eligible_v1(text, text, text);
--   --    DROP FUNCTION IF EXISTS public.ff_public_catalog_name_looks_like_rx_v1(text);
--   --    DROP FUNCTION IF EXISTS public.ff_public_catalog_norm_v1(text);
--   -- e) Backfill: los productos marcados se pueden listar con
--   --    SELECT id, name FROM pharmacy_products WHERE classification_status='excluded_medicine';
--   --    y restaurar manualmente el estado previo (no se guardó histórico; ver NOTICE/conteo).
-- =============================================================================
