-- 143_kiosk_create_order_eligibility_guard_v1.sql
-- STAGING: revalida elegibilidad / unavailable / catalog_mode al crear pedido kiosko.
-- Cierra el agujero: list/search ocultan Rx pero create_order solo miraba is_active+price.
-- Sin Maestro/CIMA. Sin borrar productos.

CREATE OR REPLACE FUNCTION public.ff_kiosk_create_order_v1(p_credential_hash text, p_items jsonb, p_client_request_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_session public.pharmacy_device_sessions%ROWTYPE;
  v_device public.pharmacy_devices%ROWTYPE;
  v_request_id text;
  v_existing public.pharmacy_orders%ROWTYPE;
  v_item jsonb;
  v_product_id uuid;
  v_qty integer;
  v_product public.pharmacy_products%ROWTYPE;
  v_line_total numeric(12, 2);
  v_total numeric(12, 2) := 0;
  v_next bigint;
  v_order_id uuid;
  v_display text;
  v_lines jsonb := '[]'::jsonb;
  v_seen uuid[] := ARRAY[]::uuid[];
  v_pending_count integer := 0;
BEGIN
  v_request_id := nullif(btrim(COALESCE(p_client_request_id, '')), '');
  IF v_request_id IS NULL OR length(v_request_id) > 128 THEN
    RETURN jsonb_build_object('status', 'invalid_request');
  END IF;

  IF p_credential_hash IS NULL OR length(btrim(p_credential_hash)) = 0 THEN
    RETURN jsonb_build_object('status', 'session_invalid');
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RETURN jsonb_build_object('status', 'empty_cart');
  END IF;

  IF jsonb_array_length(p_items) > 50 THEN
    RETURN jsonb_build_object('status', 'invalid_cart');
  END IF;

  SELECT *
  INTO v_session
  FROM public.pharmacy_device_sessions
  WHERE credential_hash = btrim(p_credential_hash)
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'session_invalid');
  END IF;

  IF v_session.revoked_at IS NOT NULL OR v_session.expires_at <= pg_catalog.now() THEN
    RETURN jsonb_build_object('status', 'session_revoked');
  END IF;

  SELECT *
  INTO v_device
  FROM public.pharmacy_devices
  WHERE id = v_session.device_id
  FOR UPDATE;

  IF NOT FOUND OR v_device.status <> 'active' OR v_device.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'session_revoked');
  END IF;

  IF v_device.pharmacy_id IS DISTINCT FROM v_session.pharmacy_id THEN
    RETURN jsonb_build_object('status', 'session_invalid');
  END IF;

  IF NOT public.ff_kiosk_pharmacy_runtime_allowed(v_session.pharmacy_id) THEN
    RETURN jsonb_build_object('status', 'commercially_blocked');
  END IF;

  SELECT *
  INTO v_existing
  FROM public.pharmacy_orders
  WHERE pharmacy_id = v_session.pharmacy_id
    AND client_request_id = v_request_id;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'status', 'ok',
      'idempotent', true,
      'order_id', v_existing.id,
      'pharmacy_id', v_existing.pharmacy_id,
      'order_number', v_existing.order_number,
      'display_number', v_existing.display_number,
      'order_status', v_existing.status,
      'payment_status', v_existing.payment_status,
      'total_amount', v_existing.total_amount,
      'currency', v_existing.currency,
      'created_at', v_existing.created_at
    );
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

    IF v_qty IS NULL OR v_qty < 1 OR v_qty > 99 THEN
      RETURN jsonb_build_object('status', 'invalid_quantity');
    END IF;

    SELECT *
    INTO v_product
    FROM public.pharmacy_products
    WHERE id = v_product_id
    FOR SHARE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object(
        'status', 'product_not_found',
        'product_id', v_product_id
      );
    END IF;

    IF v_product.pharmacy_id IS DISTINCT FROM v_session.pharmacy_id THEN
      RETURN jsonb_build_object(
        'status', 'product_wrong_pharmacy',
        'product_id', v_product_id
      );
    END IF;

    IF v_product.is_active IS NOT TRUE THEN
      RETURN jsonb_build_object(
        'status', 'product_inactive',
        'product_id', v_product_id
      );
    END IF;

    -- 143: no pedidos kiosko de no elegibles / unavailable / fuera de modo catálogo.
    IF COALESCE(v_product.availability_status::text, '') = 'unavailable' THEN
      RETURN jsonb_build_object(
        'status', 'product_unavailable',
        'product_id', v_product_id
      );
    END IF;

    IF NOT public.ff_public_catalog_product_eligible_v1(
      v_product.name,
      v_product.category,
      COALESCE(v_product.classification_status::text, '')
    ) THEN
      RETURN jsonb_build_object(
        'status', 'product_not_requestable',
        'product_id', v_product_id
      );
    END IF;

    IF NOT public.ff_pharmacy_product_visible_in_active_catalog(
      v_product.source,
      public.ff_pharmacy_catalog_mode(v_session.pharmacy_id)
    ) THEN
      RETURN jsonb_build_object(
        'status', 'product_not_requestable',
        'product_id', v_product_id
      );
    END IF;

    -- PVP 0 = pendiente de valoración (no gratuito implícito).
    IF v_product.price IS NULL OR v_product.price < 0 THEN
      RETURN jsonb_build_object(
        'status', 'invalid_cart',
        'product_id', v_product_id
      );
    END IF;

    IF v_product.price = 0 THEN
      v_pending_count := v_pending_count + 1;
    END IF;

    v_line_total := round(v_product.price * v_qty, 2);
    v_total := v_total + v_line_total;

    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'product_name', v_product.name,
        'quantity', v_qty,
        'unit_price', v_product.price,
        'line_total', v_line_total
      )
    );
  END LOOP;

  -- Permite total 0 si hay líneas (todas pendientes de valoración).
  IF v_total < 0 THEN
    RETURN jsonb_build_object('status', 'invalid_total');
  END IF;

  IF jsonb_array_length(v_lines) = 0 THEN
    RETURN jsonb_build_object('status', 'empty_cart');
  END IF;

  INSERT INTO public.pharmacy_order_counters (pharmacy_id, last_number, updated_at)
  VALUES (v_session.pharmacy_id, 0, pg_catalog.now())
  ON CONFLICT (pharmacy_id) DO NOTHING;

  UPDATE public.pharmacy_order_counters
  SET
    last_number = last_number + 1,
    updated_at = pg_catalog.now()
  WHERE pharmacy_id = v_session.pharmacy_id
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
    client_request_id
  )
  VALUES (
    v_session.pharmacy_id,
    v_next,
    v_display,
    'kiosk',
    v_device.id,
    v_session.id,
    'pending_payment',
    'unpaid',
    v_total,
    'EUR',
    v_request_id
  )
  RETURNING id INTO v_order_id;

  INSERT INTO public.pharmacy_order_items (
    order_id,
    pharmacy_id,
    product_id,
    product_name,
    quantity,
    unit_price,
    line_total,
    price_pending
  )
  SELECT
    v_order_id,
    v_session.pharmacy_id,
    (elem->>'product_id')::uuid,
    elem->>'product_name',
    (elem->>'quantity')::integer,
    (elem->>'unit_price')::numeric,
    (elem->>'line_total')::numeric,
    ((elem->>'unit_price')::numeric = 0)
  FROM jsonb_array_elements(v_lines) AS elem;

  UPDATE public.pharmacy_device_sessions
  SET last_seen_at = pg_catalog.now()
  WHERE id = v_session.id;

  UPDATE public.pharmacy_devices
  SET last_seen_at = pg_catalog.now()
  WHERE id = v_device.id;

  RETURN jsonb_build_object(
    'status', 'ok',
    'idempotent', false,
    'order_id', v_order_id,
    'pharmacy_id', v_session.pharmacy_id,
    'order_number', v_next,
    'display_number', v_display,
    'order_status', 'pending_payment',
    'payment_status', 'unpaid',
    'total_amount', v_total,
    'currency', 'EUR',
    'items', v_lines,
    'pending_valuation_lines', v_pending_count
  );
END;
$function$;

COMMENT ON FUNCTION public.ff_kiosk_create_order_v1(text, jsonb, text) IS
  '106/143: crea pedido kiosko; rechaza no elegibles (Rx/EFG), unavailable y fuera de catalog_mode.';

