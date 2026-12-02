-- =============================================================================
-- 122 — Token de seguimiento /o/{token} para pedidos Catálogo QR (invitado)
-- + metadatos de origen (superficie / dispositivo) sin inventar histórico.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Metadatos de origen (nullable; no backfill inventado)
-- -----------------------------------------------------------------------------
ALTER TABLE public.pharmacy_orders
  ADD COLUMN IF NOT EXISTS origin_surface text;

ALTER TABLE public.pharmacy_orders
  ADD COLUMN IF NOT EXISTS origin_device_class text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'pharmacy_orders_origin_surface_chk'
  ) THEN
    ALTER TABLE public.pharmacy_orders
      ADD CONSTRAINT pharmacy_orders_origin_surface_chk
      CHECK (
        origin_surface IS NULL
        OR origin_surface = ANY (ARRAY['qr_catalog', 'customer_app', 'kiosk', 'counter', 'other'])
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'pharmacy_orders_origin_device_class_chk'
  ) THEN
    ALTER TABLE public.pharmacy_orders
      ADD CONSTRAINT pharmacy_orders_origin_device_class_chk
      CHECK (
        origin_device_class IS NULL
        OR origin_device_class = ANY (ARRAY['mobile', 'desktop', 'other', 'unknown'])
      );
  END IF;
END $$;

COMMENT ON COLUMN public.pharmacy_orders.origin_surface IS
  'Superficie de captura al crear el pedido (qr_catalog|customer_app|…). NULL = desconocido/histórico.';
COMMENT ON COLUMN public.pharmacy_orders.origin_device_class IS
  'Clase de dispositivo al crear (mobile|desktop|…). NULL = desconocido/histórico.';

-- -----------------------------------------------------------------------------
-- 2) Emitir token de consulta para pedido public_qr (por public_id + client_request_id)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_public_qr_issue_order_access_token_v1(
  p_public_id text,
  p_client_request_id text,
  p_token_plaintext text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_ep public.public_entrypoints%ROWTYPE;
  v_order public.pharmacy_orders%ROWTYPE;
  v_hash text;
  v_token_id uuid;
  v_expires timestamptz;
  v_public_id text;
  v_request_id text;
BEGIN
  v_public_id := lower(nullif(btrim(COALESCE(p_public_id, '')), ''));
  v_request_id := nullif(btrim(COALESCE(p_client_request_id, '')), '');

  IF v_public_id IS NULL
     OR v_request_id IS NULL
     OR length(v_request_id) < 8
     OR length(v_request_id) > 128
     OR p_token_plaintext IS NULL
     OR length(p_token_plaintext) < 43
     OR length(p_token_plaintext) > 128
     OR p_token_plaintext ~ '\s' THEN
    RETURN jsonb_build_object('status', 'invalid_request');
  END IF;

  SELECT * INTO v_ep
  FROM public.public_entrypoints
  WHERE public_id = v_public_id
    AND is_active IS TRUE
    AND (expires_at IS NULL OR expires_at > pg_catalog.now());

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT * INTO v_order
  FROM public.pharmacy_orders
  WHERE pharmacy_id = v_ep.pharmacy_id
    AND client_request_id = v_request_id
    AND source = 'public_qr'
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  -- Ventana corta: evita emitir tokens de pedidos ajenos reutilizando un request_id viejo.
  IF v_order.created_at < (pg_catalog.now() - interval '2 hours') THEN
    RETURN jsonb_build_object('status', 'expired');
  END IF;

  v_hash := public.ff_hash_quote_token_v1(p_token_plaintext);
  v_expires := pg_catalog.now() + interval '90 days';

  UPDATE public.pharmacy_order_access_tokens
  SET revoked_at = pg_catalog.now()
  WHERE order_id = v_order.id
    AND purpose = 'status_view'
    AND revoked_at IS NULL
    AND consumed_at IS NULL;

  INSERT INTO public.pharmacy_order_access_tokens (
    pharmacy_id,
    order_id,
    token_hash,
    purpose,
    expires_at
  )
  VALUES (
    v_order.pharmacy_id,
    v_order.id,
    v_hash,
    'status_view',
    v_expires
  )
  RETURNING id INTO v_token_id;

  RETURN jsonb_build_object(
    'status', 'ok',
    'token_id', v_token_id,
    'order_id', v_order.id,
    'display_number', v_order.display_number,
    'expires_at', v_expires
  );
END;
$$;

COMMENT ON FUNCTION public.ff_public_qr_issue_order_access_token_v1(text, text, text) IS
  'Emite token opaco /o/{token} para pedido public_qr recién creado (hash only). Sin claim por teléfono.';

REVOKE ALL ON FUNCTION public.ff_public_qr_issue_order_access_token_v1(text, text, text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_public_qr_issue_order_access_token_v1(text, text, text)
  TO anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3) Persistir origen en creación de solicitud QR (si se pasan parámetros nuevos)
--    Se añade helper UPDATE usable desde la app tras crear (no reescribe 072 completo).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_public_qr_set_order_origin_v1(
  p_public_id text,
  p_client_request_id text,
  p_origin_surface text,
  p_origin_device_class text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_ep public.public_entrypoints%ROWTYPE;
  v_order public.pharmacy_orders%ROWTYPE;
  v_surface text;
  v_device text;
BEGIN
  v_surface := nullif(btrim(COALESCE(p_origin_surface, '')), '');
  v_device := nullif(btrim(COALESCE(p_origin_device_class, '')), '');

  IF v_surface IS NOT NULL
     AND v_surface <> ALL (ARRAY['qr_catalog', 'customer_app', 'kiosk', 'counter', 'other']) THEN
    v_surface := NULL;
  END IF;
  IF v_device IS NOT NULL
     AND v_device <> ALL (ARRAY['mobile', 'desktop', 'other', 'unknown']) THEN
    v_device := NULL;
  END IF;

  SELECT * INTO v_ep
  FROM public.public_entrypoints
  WHERE public_id = lower(nullif(btrim(COALESCE(p_public_id, '')), ''))
    AND is_active IS TRUE
    AND (expires_at IS NULL OR expires_at > pg_catalog.now());
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT * INTO v_order
  FROM public.pharmacy_orders
  WHERE pharmacy_id = v_ep.pharmacy_id
    AND client_request_id = nullif(btrim(COALESCE(p_client_request_id, '')), '')
    AND source = 'public_qr'
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_order.created_at < (pg_catalog.now() - interval '2 hours') THEN
    RETURN jsonb_build_object('status', 'expired');
  END IF;

  -- No sobrescribir un origen ya sellado.
  UPDATE public.pharmacy_orders
  SET
    origin_surface = COALESCE(origin_surface, v_surface),
    origin_device_class = COALESCE(origin_device_class, v_device),
    updated_at = pg_catalog.now()
  WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'status', 'ok',
    'order_id', v_order.id,
    'origin_surface', COALESCE(v_order.origin_surface, v_surface),
    'origin_device_class', COALESCE(v_order.origin_device_class, v_device)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ff_public_qr_set_order_origin_v1(text, text, text, text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_public_qr_set_order_origin_v1(text, text, text, text)
  TO anon, authenticated, service_role;
