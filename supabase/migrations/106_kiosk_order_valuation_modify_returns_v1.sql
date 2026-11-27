-- =============================================================================
-- 106_kiosk_order_valuation_modify_returns_v1.sql
-- Valoración de líneas kiosko, modificación de pedido y devoluciones.
--
-- *** SOLO STAGING (dazfdcjscnpfvhcyjddt) HASTA AUTORIZACIÓN EXPLÍCITA. ***
-- *** NO APLICAR EN PRODUCCIÓN. No toca el catálogo de producción. ***
--
-- Depende de:
--   040 (pharmacy_orders / pharmacy_order_items / permisos orders.*)
--   057 (request_pending, pending_confirmation, transición de cobro)
--   058 (ff_update_pharmacy_order_payment_status_v1 — reemplazada aquí)
--   060 (availability_status en líneas)
--   062 (ff_update_pharmacy_order_status_v1 + gate public_qr — reemplazada aquí;
--        ff_hash_quote_token_v1, quote_legacy_total_only)
--   105 (ff_kiosk_create_order_v1 con PVP 0 — reemplazada aquí)
--
-- Contenido:
--   1) pharmacy_order_items.price_pending / returned_quantity (+ backfill)
--   2) Tablas de auditoría append-only + RLS (lectura; escritura solo vía RPC)
--   3) Helpers: ff_order_pending_price_product_names, mensaje de aviso
--   4) ff_confirm_kiosk_order_line_prices_v1
--   5) ff_update_pharmacy_order_status_v1   (REPLACE de 062)
--   6) ff_update_pharmacy_order_payment_status_v1 (REPLACE de 058)
--   7) ff_pharmacy_modify_order_lines_v1
--   8) ff_pharmacy_register_order_return_v1
--   9) ff_kiosk_create_order_v1 (REPLACE de 105: INSERT con price_pending)
--  10) ff_get_order_by_access_token_v1 (REPLACE de 105: items con price_pending)
--
-- Semántica de línea:
--   price_pending = true                  → SIN VALORAR (precio no confirmado)
--   price_pending = false AND unit_price=0 → GRATIS expresamente confirmado
--
-- Notas de diseño (desviaciones menores respecto a la petición, deliberadas):
--   * payment_status 'exempt' NO existe en el esquema (040/057): el equivalente
--     real es 'waived'. Las devoluciones aceptan 'paid' o 'waived' (o status
--     delivered).
--   * Backfill: unit_price = 0 → price_pending = true, EXCEPTO líneas
--     availability_status = 'unavailable' (public_qr: ya resueltas, excluidas
--     del total). Además el helper de pendientes ignora esas líneas y los
--     pedidos public_qr con quote_legacy_total_only (solo importe total).
--   * Trigger de sincronía: si unit_price > 0 o la línea queda 'unavailable',
--     price_pending se fuerza a false. Así la valoración public_qr (062), que
--     no conoce price_pending, no deja líneas "pendientes" tras valorar.
--   * ff_pharmacy_modify_order_lines_v1 NO admite pedidos public_qr (su flujo
--     de presupuesto/aceptación/versión tiene RPC propia).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Columnas en pharmacy_order_items
-- -----------------------------------------------------------------------------
DO $mig$
DECLARE
  v_price_pending_existed boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'pharmacy_order_items'
      AND column_name = 'price_pending'
  )
  INTO v_price_pending_existed;

  ALTER TABLE public.pharmacy_order_items
    ADD COLUMN IF NOT EXISTS price_pending boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS returned_quantity integer NOT NULL DEFAULT 0;

  -- Backfill SOLO la primera vez (re-ejecutar no debe convertir en "pendientes"
  -- líneas que la farmacia ya marcó expresamente como gratis).
  -- NO cambia unit_price ni totales de pedidos históricos.
  -- SOLO pedidos operativos abiertos: no reinterpretar ceros históricos en
  -- delivered/cancelled ni en paid/refunded/waived (ver correctiva 107).
  IF NOT v_price_pending_existed THEN
    UPDATE public.pharmacy_order_items i
    SET price_pending = true
    FROM public.pharmacy_orders o
    WHERE i.order_id = o.id
      AND i.unit_price = 0
      AND i.availability_status IS DISTINCT FROM 'unavailable'
      AND o.status NOT IN ('delivered', 'cancelled')
      AND o.payment_status NOT IN ('paid', 'refunded', 'waived');
  END IF;
END
$mig$;

ALTER TABLE public.pharmacy_order_items
  DROP CONSTRAINT IF EXISTS pharmacy_order_items_returned_quantity_chk;
ALTER TABLE public.pharmacy_order_items
  ADD CONSTRAINT pharmacy_order_items_returned_quantity_chk
  CHECK (returned_quantity >= 0 AND returned_quantity <= quantity);

COMMENT ON COLUMN public.pharmacy_order_items.price_pending IS
  'true = sin valorar; false + unit_price=0 = gratis expresamente confirmado.';
COMMENT ON COLUMN public.pharmacy_order_items.returned_quantity IS
  'Unidades ya devueltas (0..quantity). Solo se modifica vía ff_pharmacy_register_order_return_v1.';

CREATE INDEX IF NOT EXISTS pharmacy_order_items_price_pending_idx
  ON public.pharmacy_order_items (order_id)
  WHERE price_pending;

-- Sincronía: precio > 0 o línea no disponible ⇒ nunca "pendiente".
CREATE OR REPLACE FUNCTION public.ff_order_item_sync_price_pending_v1()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.unit_price > 0 OR NEW.availability_status = 'unavailable' THEN
    NEW.price_pending := false;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pharmacy_order_items_sync_price_pending
  ON public.pharmacy_order_items;
CREATE TRIGGER pharmacy_order_items_sync_price_pending
  BEFORE INSERT OR UPDATE OF unit_price, availability_status
  ON public.pharmacy_order_items
  FOR EACH ROW
  EXECUTE FUNCTION public.ff_order_item_sync_price_pending_v1();

-- -----------------------------------------------------------------------------
-- 2) Auditoría append-only
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pharmacy_order_line_price_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL
    REFERENCES public.pharmacies (id) ON DELETE RESTRICT,
  order_id uuid NOT NULL
    REFERENCES public.pharmacy_orders (id) ON DELETE RESTRICT,
  -- Sin FK: la línea puede eliminarse al modificar el pedido; el evento perdura.
  item_id uuid NOT NULL,
  actor_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  old_unit_price numeric(12, 2),
  new_unit_price numeric(12, 2),
  old_price_pending boolean,
  new_price_pending boolean,
  note text,
  CONSTRAINT pharmacy_order_line_price_events_note_chk
    CHECK (note IS NULL OR length(note) <= 280)
);

CREATE INDEX IF NOT EXISTS pharmacy_order_line_price_events_order_idx
  ON public.pharmacy_order_line_price_events (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS pharmacy_order_line_price_events_pharmacy_idx
  ON public.pharmacy_order_line_price_events (pharmacy_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.pharmacy_order_change_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL
    REFERENCES public.pharmacies (id) ON DELETE RESTRICT,
  order_id uuid NOT NULL
    REFERENCES public.pharmacy_orders (id) ON DELETE RESTRICT,
  actor_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  change_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT pharmacy_order_change_events_type_chk
    CHECK (length(btrim(change_type)) > 0 AND length(change_type) <= 64)
);

CREATE INDEX IF NOT EXISTS pharmacy_order_change_events_order_idx
  ON public.pharmacy_order_change_events (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS pharmacy_order_change_events_pharmacy_idx
  ON public.pharmacy_order_change_events (pharmacy_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.pharmacy_order_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL
    REFERENCES public.pharmacies (id) ON DELETE RESTRICT,
  order_id uuid NOT NULL
    REFERENCES public.pharmacy_orders (id) ON DELETE RESTRICT,
  actor_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  reason text NOT NULL,
  total_amount numeric(12, 2) NOT NULL
    CONSTRAINT pharmacy_order_returns_total_nonneg_chk CHECK (total_amount >= 0),
  kind text NOT NULL,
  CONSTRAINT pharmacy_order_returns_kind_chk
    CHECK (kind IN ('partial', 'total')),
  CONSTRAINT pharmacy_order_returns_reason_chk
    CHECK (length(btrim(reason)) > 0 AND length(reason) <= 500)
);

CREATE INDEX IF NOT EXISTS pharmacy_order_returns_order_idx
  ON public.pharmacy_order_returns (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS pharmacy_order_returns_pharmacy_idx
  ON public.pharmacy_order_returns (pharmacy_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.pharmacy_order_return_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  return_id uuid NOT NULL
    REFERENCES public.pharmacy_order_returns (id) ON DELETE RESTRICT,
  item_id uuid NOT NULL
    REFERENCES public.pharmacy_order_items (id) ON DELETE RESTRICT,
  quantity integer NOT NULL
    CONSTRAINT pharmacy_order_return_items_qty_pos_chk CHECK (quantity > 0),
  unit_price_applied numeric(12, 2) NOT NULL
    CONSTRAINT pharmacy_order_return_items_price_nonneg_chk CHECK (unit_price_applied >= 0),
  line_amount numeric(12, 2) NOT NULL
    CONSTRAINT pharmacy_order_return_items_amount_nonneg_chk CHECK (line_amount >= 0),
  CONSTRAINT pharmacy_order_return_items_amount_matches_chk
    CHECK (line_amount = round(unit_price_applied * quantity, 2))
);

CREATE INDEX IF NOT EXISTS pharmacy_order_return_items_return_idx
  ON public.pharmacy_order_return_items (return_id);
CREATE INDEX IF NOT EXISTS pharmacy_order_return_items_item_idx
  ON public.pharmacy_order_return_items (item_id);

COMMENT ON TABLE public.pharmacy_order_line_price_events IS
  'Auditoría append-only de cambios de precio/pendiente por línea (106).';
COMMENT ON TABLE public.pharmacy_order_change_events IS
  'Auditoría append-only de cambios de pedido (líneas, precios) (106).';
COMMENT ON TABLE public.pharmacy_order_returns IS
  'Devoluciones registradas (sin transferencia bancaria automática) (106).';
COMMENT ON TABLE public.pharmacy_order_return_items IS
  'Líneas devueltas con precio aplicado del pedido (no catálogo) (106).';

-- Guardia append-only: sin UPDATE/DELETE, salvo que un borrado de perfil ponga
-- actor_id a NULL (acción referencial ON DELETE SET NULL).
CREATE OR REPLACE FUNCTION public.ff_order_audit_append_only_guard_v1()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND to_jsonb(NEW) - 'actor_id' = to_jsonb(OLD) - 'actor_id'
     AND NEW.actor_id IS NULL THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Tabla de auditoría append-only: % no permitido en %.%',
    TG_OP, TG_TABLE_SCHEMA, TG_TABLE_NAME
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

DROP TRIGGER IF EXISTS pharmacy_order_line_price_events_append_only
  ON public.pharmacy_order_line_price_events;
CREATE TRIGGER pharmacy_order_line_price_events_append_only
  BEFORE UPDATE OR DELETE ON public.pharmacy_order_line_price_events
  FOR EACH ROW EXECUTE FUNCTION public.ff_order_audit_append_only_guard_v1();

DROP TRIGGER IF EXISTS pharmacy_order_change_events_append_only
  ON public.pharmacy_order_change_events;
CREATE TRIGGER pharmacy_order_change_events_append_only
  BEFORE UPDATE OR DELETE ON public.pharmacy_order_change_events
  FOR EACH ROW EXECUTE FUNCTION public.ff_order_audit_append_only_guard_v1();

DROP TRIGGER IF EXISTS pharmacy_order_returns_append_only
  ON public.pharmacy_order_returns;
CREATE TRIGGER pharmacy_order_returns_append_only
  BEFORE UPDATE OR DELETE ON public.pharmacy_order_returns
  FOR EACH ROW EXECUTE FUNCTION public.ff_order_audit_append_only_guard_v1();

-- return_items no tiene actor_id: guardia estricta.
CREATE OR REPLACE FUNCTION public.ff_order_return_items_append_only_guard_v1()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION 'Tabla de auditoría append-only: % no permitido en %.%',
    TG_OP, TG_TABLE_SCHEMA, TG_TABLE_NAME
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

DROP TRIGGER IF EXISTS pharmacy_order_return_items_append_only
  ON public.pharmacy_order_return_items;
CREATE TRIGGER pharmacy_order_return_items_append_only
  BEFORE UPDATE OR DELETE ON public.pharmacy_order_return_items
  FOR EACH ROW EXECUTE FUNCTION public.ff_order_return_items_append_only_guard_v1();

-- RLS: SELECT para miembros con orders.view / lectura plataforma.
-- INSERT solo vía RPC SECURITY DEFINER (sin policy INSERT, sin GRANT INSERT).
ALTER TABLE public.pharmacy_order_line_price_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pharmacy_order_change_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pharmacy_order_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pharmacy_order_return_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pharmacy_order_line_price_events_select
  ON public.pharmacy_order_line_price_events;
CREATE POLICY pharmacy_order_line_price_events_select
  ON public.pharmacy_order_line_price_events
  FOR SELECT TO authenticated
  USING (
    public.ff_has_platform_permission('platform.pharmacies.read')
    OR public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_can_read_pharmacy_operational(pharmacy_id)
      AND public.ff_has_pharmacy_permission(pharmacy_id, 'orders.view')
    )
  );

DROP POLICY IF EXISTS pharmacy_order_change_events_select
  ON public.pharmacy_order_change_events;
CREATE POLICY pharmacy_order_change_events_select
  ON public.pharmacy_order_change_events
  FOR SELECT TO authenticated
  USING (
    public.ff_has_platform_permission('platform.pharmacies.read')
    OR public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_can_read_pharmacy_operational(pharmacy_id)
      AND public.ff_has_pharmacy_permission(pharmacy_id, 'orders.view')
    )
  );

DROP POLICY IF EXISTS pharmacy_order_returns_select
  ON public.pharmacy_order_returns;
CREATE POLICY pharmacy_order_returns_select
  ON public.pharmacy_order_returns
  FOR SELECT TO authenticated
  USING (
    public.ff_has_platform_permission('platform.pharmacies.read')
    OR public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_can_read_pharmacy_operational(pharmacy_id)
      AND public.ff_has_pharmacy_permission(pharmacy_id, 'orders.view')
    )
  );

DROP POLICY IF EXISTS pharmacy_order_return_items_select
  ON public.pharmacy_order_return_items;
CREATE POLICY pharmacy_order_return_items_select
  ON public.pharmacy_order_return_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.pharmacy_order_returns r
      WHERE r.id = pharmacy_order_return_items.return_id
        AND (
          public.ff_has_platform_permission('platform.pharmacies.read')
          OR public.ff_has_platform_permission('platform.pharmacies.write')
          OR (
            public.ff_can_read_pharmacy_operational(r.pharmacy_id)
            AND public.ff_has_pharmacy_permission(r.pharmacy_id, 'orders.view')
          )
        )
    )
  );

REVOKE ALL ON TABLE public.pharmacy_order_line_price_events
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.pharmacy_order_change_events
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.pharmacy_order_returns
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.pharmacy_order_return_items
  FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.pharmacy_order_line_price_events TO authenticated;
GRANT SELECT ON TABLE public.pharmacy_order_change_events TO authenticated;
GRANT SELECT ON TABLE public.pharmacy_order_returns TO authenticated;
GRANT SELECT ON TABLE public.pharmacy_order_return_items TO authenticated;

GRANT SELECT, INSERT ON TABLE public.pharmacy_order_line_price_events TO service_role;
GRANT SELECT, INSERT ON TABLE public.pharmacy_order_change_events TO service_role;
GRANT SELECT, INSERT ON TABLE public.pharmacy_order_returns TO service_role;
GRANT SELECT, INSERT ON TABLE public.pharmacy_order_return_items TO service_role;

-- -----------------------------------------------------------------------------
-- 3) Helpers
-- -----------------------------------------------------------------------------
-- SECURITY INVOKER a propósito: respeta RLS de pharmacy_order_items (no filtra
-- nombres de productos de otras farmacias). Dentro de RPCs DEFINER corre como
-- propietario.
CREATE OR REPLACE FUNCTION public.ff_order_pending_price_product_names(
  p_order_id uuid
)
RETURNS text[]
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public
AS $$
  SELECT COALESCE(
    array_agg(i.product_name ORDER BY i.created_at, i.id),
    ARRAY[]::text[]
  )
  FROM public.pharmacy_order_items i
  JOIN public.pharmacy_orders o ON o.id = i.order_id
  WHERE i.order_id = p_order_id
    AND i.price_pending IS TRUE
    AND i.availability_status IS DISTINCT FROM 'unavailable'
    AND COALESCE(o.quote_legacy_total_only, false) IS NOT TRUE;
$$;

COMMENT ON FUNCTION public.ff_order_pending_price_product_names(uuid) IS
  'Nombres de producto de líneas price_pending (sin valorar). Ignora líneas no disponibles y pedidos legacy solo-total.';

REVOKE ALL ON FUNCTION public.ff_order_pending_price_product_names(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ff_order_pending_price_product_names(uuid)
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.ff_order_pending_price_message_v1(
  p_names text[]
)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT 'Faltan precios por valorar en: '
    || array_to_string(p_names[1:5], ', ')
    || CASE
         WHEN COALESCE(array_length(p_names, 1), 0) > 5
           THEN ' y ' || (array_length(p_names, 1) - 5)::text || ' más'
         ELSE ''
       END
    || '. Valora las líneas antes de continuar.';
$$;

REVOKE ALL ON FUNCTION public.ff_order_pending_price_message_v1(text[])
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ff_order_pending_price_message_v1(text[])
  TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4) Confirmar precios de líneas de pedido kiosko
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_confirm_kiosk_order_line_prices_v1(
  p_pharmacy_id uuid,
  p_order_id uuid,
  p_lines jsonb,
  p_expected_updated_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_order public.pharmacy_orders%ROWTYPE;
  v_item public.pharmacy_order_items%ROWTYPE;
  v_elem jsonb;
  v_item_id uuid;
  v_unit numeric;
  v_ids uuid[] := ARRAY[]::uuid[];
  v_prices numeric(12, 2)[] := ARRAY[]::numeric(12, 2)[];
  v_line_count integer;
  v_changed integer := 0;
  v_i integer;
  v_old_total numeric(12, 2);
  v_total numeric(12, 2);
  v_pending text[];
  v_new_payment text;
  v_now timestamptz := pg_catalog.now();
  v_confirmed boolean;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;

  IF p_pharmacy_id IS NULL OR p_order_id IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid_request');
  END IF;

  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' THEN
    RETURN jsonb_build_object('status', 'invalid_lines', 'reason', 'not_array');
  END IF;

  IF NOT (
    public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_is_active_member(p_pharmacy_id)
      AND public.ff_pharmacy_is_operable(p_pharmacy_id)
      AND public.ff_has_pharmacy_permission(p_pharmacy_id, 'orders.manage')
    )
  ) THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  SELECT * INTO v_order
  FROM public.pharmacy_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND OR v_order.pharmacy_id IS DISTINCT FROM p_pharmacy_id THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_order.source IS DISTINCT FROM 'kiosk' THEN
    RETURN jsonb_build_object(
      'status', 'not_kiosk_order',
      'message', 'Solo pedidos de kiosko. Los pedidos QR público usan su propia valoración.'
    );
  END IF;

  IF v_order.status = 'cancelled' THEN
    RETURN jsonb_build_object('status', 'order_cancelled');
  END IF;

  IF v_order.status = 'delivered' THEN
    RETURN jsonb_build_object('status', 'order_delivered');
  END IF;

  IF v_order.payment_status = 'paid' THEN
    RETURN jsonb_build_object('status', 'already_paid');
  END IF;

  IF v_order.payment_status = 'refunded' THEN
    RETURN jsonb_build_object('status', 'refunded');
  END IF;

  IF v_order.payment_status NOT IN ('unpaid', 'pending_confirmation') THEN
    RETURN jsonb_build_object(
      'status', 'invalid_payment_status',
      'payment_status', v_order.payment_status
    );
  END IF;

  IF p_expected_updated_at IS NOT NULL
     AND v_order.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RETURN jsonb_build_object(
      'status', 'concurrent_modification',
      'updated_at', v_order.updated_at
    );
  END IF;

  -- Bloquear todas las líneas del pedido.
  PERFORM 1
  FROM public.pharmacy_order_items
  WHERE order_id = v_order.id
  FOR UPDATE;

  SELECT count(*)::integer INTO v_line_count
  FROM public.pharmacy_order_items
  WHERE order_id = v_order.id;

  IF v_line_count = 0 THEN
    RETURN jsonb_build_object('status', 'empty_order');
  END IF;

  IF jsonb_array_length(p_lines) <> v_line_count THEN
    RETURN jsonb_build_object(
      'status', 'invalid_lines',
      'reason', 'count_mismatch',
      'expected', v_line_count,
      'got', jsonb_array_length(p_lines),
      'pending_product_names',
        to_jsonb(public.ff_order_pending_price_product_names(v_order.id))
    );
  END IF;

  -- Pasada 1: validar (sin escribir).
  FOR v_elem IN SELECT value FROM jsonb_array_elements(p_lines)
  LOOP
    IF jsonb_typeof(v_elem) <> 'object' THEN
      RETURN jsonb_build_object('status', 'invalid_lines', 'reason', 'bad_line');
    END IF;

    BEGIN
      v_item_id := (v_elem->>'item_id')::uuid;
    EXCEPTION WHEN OTHERS THEN
      v_item_id := NULL;
    END;

    IF v_item_id IS NULL THEN
      RETURN jsonb_build_object('status', 'invalid_lines', 'reason', 'bad_item_id');
    END IF;

    IF v_item_id = ANY (v_ids) THEN
      RETURN jsonb_build_object(
        'status', 'invalid_lines',
        'reason', 'duplicate_item',
        'item_id', v_item_id
      );
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.pharmacy_order_items
      WHERE id = v_item_id
        AND order_id = v_order.id
        AND pharmacy_id = p_pharmacy_id
    ) THEN
      RETURN jsonb_build_object(
        'status', 'invalid_lines',
        'reason', 'item_not_found',
        'item_id', v_item_id
      );
    END IF;

    BEGIN
      v_unit := (v_elem->>'unit_price')::numeric;
    EXCEPTION WHEN OTHERS THEN
      v_unit := NULL;
    END;

    IF v_unit IS NULL THEN
      RETURN jsonb_build_object(
        'status', 'invalid_amount',
        'reason', 'parse',
        'item_id', v_item_id
      );
    END IF;

    IF round(v_unit, 2) IS DISTINCT FROM v_unit THEN
      RETURN jsonb_build_object(
        'status', 'invalid_amount',
        'reason', 'scale',
        'item_id', v_item_id
      );
    END IF;

    -- 0 permitido: gratis expresamente confirmado.
    IF v_unit < 0 OR v_unit > 9999999.99 THEN
      RETURN jsonb_build_object(
        'status', 'invalid_amount',
        'reason', 'range',
        'item_id', v_item_id
      );
    END IF;

    v_ids := array_append(v_ids, v_item_id);
    v_prices := array_append(v_prices, round(v_unit, 2));
  END LOOP;

  v_old_total := v_order.total_amount;

  -- Pasada 2: aplicar solo diferencias (idempotente si no cambia nada).
  FOR v_i IN 1 .. COALESCE(array_length(v_ids, 1), 0)
  LOOP
    SELECT * INTO v_item
    FROM public.pharmacy_order_items
    WHERE id = v_ids[v_i];

    IF v_item.unit_price IS DISTINCT FROM v_prices[v_i]
       OR v_item.price_pending IS TRUE THEN
      UPDATE public.pharmacy_order_items
      SET
        unit_price = v_prices[v_i],
        line_total = round(v_prices[v_i] * quantity, 2),
        price_pending = false,
        availability_status = CASE
          WHEN availability_status = 'pending' THEN 'available'
          ELSE availability_status
        END,
        priced_at = v_now,
        priced_by = v_uid
      WHERE id = v_item.id;

      INSERT INTO public.pharmacy_order_line_price_events (
        pharmacy_id, order_id, item_id, actor_id,
        old_unit_price, new_unit_price,
        old_price_pending, new_price_pending,
        note
      )
      VALUES (
        v_order.pharmacy_id, v_order.id, v_item.id, v_uid,
        v_item.unit_price, v_prices[v_i],
        v_item.price_pending, false,
        'confirm_kiosk_line_prices'
      );

      v_changed := v_changed + 1;
    END IF;
  END LOOP;

  SELECT COALESCE(sum(line_total), 0)::numeric(12, 2) INTO v_total
  FROM public.pharmacy_order_items
  WHERE order_id = v_order.id;

  v_pending := public.ff_order_pending_price_product_names(v_order.id);
  v_confirmed := COALESCE(array_length(v_pending, 1), 0) = 0;

  IF v_order.payment_status = 'pending_confirmation' AND v_confirmed THEN
    v_new_payment := 'unpaid';
  ELSE
    v_new_payment := v_order.payment_status;
  END IF;

  IF v_changed = 0
     AND v_order.total_amount IS NOT DISTINCT FROM v_total
     AND v_order.payment_status IS NOT DISTINCT FROM v_new_payment
     AND (NOT v_confirmed OR v_order.amount_confirmed_at IS NOT NULL) THEN
    RETURN jsonb_build_object(
      'status', 'ok',
      'unchanged', true,
      'order_id', v_order.id,
      'order_status', v_order.status,
      'payment_status', v_order.payment_status,
      'total_amount', v_order.total_amount,
      'amount_confirmed', v_order.amount_confirmed_at IS NOT NULL,
      'pending_product_names', to_jsonb(v_pending),
      'updated_at', v_order.updated_at
    );
  END IF;

  UPDATE public.pharmacy_orders
  SET
    total_amount = v_total,
    amount_confirmed_at = CASE
      WHEN v_confirmed THEN COALESCE(amount_confirmed_at, v_now)
      ELSE NULL
    END,
    amount_confirmed_by = CASE
      WHEN v_confirmed THEN COALESCE(amount_confirmed_by, v_uid)
      ELSE NULL
    END,
    payment_status = v_new_payment,
    payment_changed_at = CASE
      WHEN payment_status IS DISTINCT FROM v_new_payment THEN v_now
      ELSE payment_changed_at
    END,
    payment_changed_by = CASE
      WHEN payment_status IS DISTINCT FROM v_new_payment THEN v_uid
      ELSE payment_changed_by
    END,
    updated_at = v_now
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  INSERT INTO public.pharmacy_order_change_events (
    pharmacy_id, order_id, actor_id, change_type, payload
  )
  VALUES (
    v_order.pharmacy_id, v_order.id, v_uid, 'kiosk_line_prices_confirmed',
    jsonb_build_object(
      'changed_lines', v_changed,
      'old_total', v_old_total,
      'new_total', v_total,
      'pending_product_names', to_jsonb(v_pending)
    )
  );

  RETURN jsonb_build_object(
    'status', 'ok',
    'unchanged', false,
    'order_id', v_order.id,
    'order_status', v_order.status,
    'payment_status', v_order.payment_status,
    'total_amount', v_order.total_amount,
    'currency', v_order.currency,
    'changed_lines', v_changed,
    'amount_confirmed', v_order.amount_confirmed_at IS NOT NULL,
    'amount_confirmed_at', v_order.amount_confirmed_at,
    'pending_product_names', to_jsonb(v_pending),
    'updated_at', v_order.updated_at
  );
END;
$$;

COMMENT ON FUNCTION public.ff_confirm_kiosk_order_line_prices_v1(uuid, uuid, jsonb, timestamptz) IS
  'Valora TODAS las líneas de un pedido kiosko (unit_price >= 0; 0 = gratis expreso). Auditoría por línea; idempotente. orders.manage.';

REVOKE ALL ON FUNCTION public.ff_confirm_kiosk_order_line_prices_v1(uuid, uuid, jsonb, timestamptz)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ff_confirm_kiosk_order_line_prices_v1(uuid, uuid, jsonb, timestamptz)
  TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5) REPLACE ff_update_pharmacy_order_status_v1 (base: 062 L1101+)
--    + gate: ready / delivered exigen líneas valoradas (cualquier source).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_update_pharmacy_order_status_v1(
  p_pharmacy_id uuid,
  p_order_id uuid,
  p_new_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_order public.pharmacy_orders%ROWTYPE;
  v_new text := lower(btrim(COALESCE(p_new_status, '')));
  v_gate text;
  v_pending text[];
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;

  IF NOT (
    public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_is_active_member(p_pharmacy_id)
      AND public.ff_pharmacy_is_operable(p_pharmacy_id)
      AND public.ff_has_pharmacy_permission(p_pharmacy_id, 'orders.manage')
    )
  ) THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  SELECT * INTO v_order
  FROM public.pharmacy_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND OR v_order.pharmacy_id IS DISTINCT FROM p_pharmacy_id THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_new = v_order.status THEN
    RETURN jsonb_build_object(
      'status', 'ok',
      'unchanged', true,
      'order_id', v_order.id,
      'order_status', v_order.status,
      'payment_status', v_order.payment_status
    );
  END IF;

  -- Transiciones permitidas (espejo 057/040).
  IF NOT (
    (v_order.status = 'request_pending' AND v_new IN ('preparing', 'cancelled'))
    OR (v_order.status = 'preparing' AND v_new IN ('ready', 'cancelled'))
    OR (v_order.status = 'ready' AND v_new IN ('delivered', 'cancelled'))
    OR (v_order.status = 'pending_payment' AND v_new IN ('preparing', 'cancelled'))
  ) THEN
    RETURN jsonb_build_object(
      'status', 'invalid_transition',
      'from', v_order.status,
      'to', v_new
    );
  END IF;

  IF v_order.source = 'public_qr'
     AND (
       (v_new = 'preparing' AND v_order.status = 'request_pending')
       OR (v_new = 'ready' AND v_order.status = 'preparing')
     ) THEN
    v_gate := public.ff_public_qr_may_enter_preparing_v1(v_order);
    IF v_gate = 'valuation_required' THEN
      RETURN jsonb_build_object(
        'status', 'valuation_required',
        'message', 'Confirma disponibilidad y precios por producto antes de continuar.'
      );
    END IF;
    IF v_gate = 'quote_awaiting_customer_acceptance' THEN
      RETURN jsonb_build_object(
        'status', 'quote_awaiting_customer_acceptance',
        'message', 'Presupuesto pendiente de aceptación del cliente.'
      );
    END IF;
    IF v_gate = 'quote_rejected' THEN
      RETURN jsonb_build_object(
        'status', 'quote_rejected',
        'message', 'El cliente rechazó el presupuesto. No se puede preparar este pedido.'
      );
    END IF;
  END IF;

  -- 106: cualquier source — no pasar a listo/entregado con líneas sin valorar.
  -- (preparing / request_pending → preparing siguen permitidos con pendientes.)
  IF v_new IN ('ready', 'delivered') THEN
    v_pending := public.ff_order_pending_price_product_names(v_order.id);
    IF COALESCE(array_length(v_pending, 1), 0) > 0 THEN
      RETURN jsonb_build_object(
        'status', 'valuation_required',
        'message', public.ff_order_pending_price_message_v1(v_pending),
        'pending_product_names', to_jsonb(v_pending)
      );
    END IF;
  END IF;

  UPDATE public.pharmacy_orders
  SET
    status = v_new,
    status_changed_at = pg_catalog.now(),
    status_changed_by = v_uid,
    updated_at = pg_catalog.now()
  WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'status', 'ok',
    'unchanged', false,
    'order_id', v_order.id,
    'order_status', v_new,
    'payment_status', v_order.payment_status
  );
END;
$$;

COMMENT ON FUNCTION public.ff_update_pharmacy_order_status_v1(uuid, uuid, text) IS
  'Cambia status operativo. Gate public_qr (062) + 106: ready/delivered bloqueados con líneas price_pending (valuation_required).';

REVOKE ALL ON FUNCTION public.ff_update_pharmacy_order_status_v1(uuid, uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ff_update_pharmacy_order_status_v1(uuid, uuid, text)
  TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 6) REPLACE ff_update_pharmacy_order_payment_status_v1 (base: 058)
--    + gate: paid exige líneas valoradas (cualquier source).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_update_pharmacy_order_payment_status_v1(
  p_pharmacy_id uuid,
  p_order_id uuid,
  p_new_payment_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_order public.pharmacy_orders%ROWTYPE;
  v_new text := lower(btrim(COALESCE(p_new_payment_status, '')));
  v_pending text[];
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;

  IF p_pharmacy_id IS NULL OR p_order_id IS NULL OR length(v_new) = 0 THEN
    RETURN jsonb_build_object('status', 'invalid_request');
  END IF;

  IF NOT (
    public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_is_active_member(p_pharmacy_id)
      AND public.ff_pharmacy_is_operable(p_pharmacy_id)
      AND public.ff_has_pharmacy_permission(p_pharmacy_id, 'orders.manage')
    )
  ) THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  SELECT *
  INTO v_order
  FROM public.pharmacy_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND OR v_order.pharmacy_id IS DISTINCT FROM p_pharmacy_id THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF
    v_new = 'paid'
    AND v_order.source = 'public_qr'
    AND v_order.amount_confirmed_at IS NULL
  THEN
    RETURN jsonb_build_object('status', 'amount_not_confirmed');
  END IF;

  IF NOT public.ff_pharmacy_order_payment_transition_allowed(
    v_order.payment_status,
    v_new
  ) THEN
    RETURN jsonb_build_object(
      'status', 'invalid_transition',
      'from', v_order.payment_status,
      'to', v_new
    );
  END IF;

  IF v_order.payment_status = v_new THEN
    RETURN jsonb_build_object(
      'status', 'ok',
      'unchanged', true,
      'order_id', v_order.id,
      'order_status', v_order.status,
      'payment_status', v_order.payment_status
    );
  END IF;

  -- 106: cualquier source — no cobrar con líneas sin valorar.
  -- (refunded desde paid sigue permitido; no se evalúa aquí.)
  IF v_new = 'paid' THEN
    v_pending := public.ff_order_pending_price_product_names(v_order.id);
    IF COALESCE(array_length(v_pending, 1), 0) > 0 THEN
      RETURN jsonb_build_object(
        'status', 'valuation_required',
        'message', public.ff_order_pending_price_message_v1(v_pending),
        'pending_product_names', to_jsonb(v_pending)
      );
    END IF;
  END IF;

  UPDATE public.pharmacy_orders
  SET
    payment_status = v_new,
    payment_changed_at = pg_catalog.now(),
    payment_changed_by = v_uid,
    updated_at = pg_catalog.now()
  WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'status', 'ok',
    'unchanged', false,
    'order_id', v_order.id,
    'order_status', v_order.status,
    'payment_status', v_new
  );
END;
$$;

COMMENT ON FUNCTION public.ff_update_pharmacy_order_payment_status_v1(uuid, uuid, text) IS
  'Cambia payment_status. public_qr → paid exige amount_confirmed_at (058). 106: paid bloqueado con líneas price_pending (valuation_required).';

REVOKE ALL ON FUNCTION public.ff_update_pharmacy_order_payment_status_v1(uuid, uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ff_update_pharmacy_order_payment_status_v1(uuid, uuid, text)
  TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 7) Modificar líneas de un pedido existente (misma identidad de pedido)
--    Nunca cambia order_number / display_number / access tokens ni crea pedido.
--    p_confirm = false → vista previa (dry_run): se aplica y se revierte en un
--    sub-bloque (savepoint) → no queda ningún efecto.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_pharmacy_modify_order_lines_v1(
  p_pharmacy_id uuid,
  p_order_id uuid,
  p_ops jsonb,
  p_expected_updated_at timestamptz DEFAULT NULL,
  p_confirm boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_order public.pharmacy_orders%ROWTYPE;
  v_item public.pharmacy_order_items%ROWTYPE;
  v_product public.pharmacy_products%ROWTYPE;
  v_elem jsonb;
  v_op text;
  v_item_id uuid;
  v_product_id uuid;
  v_qty integer;
  v_unit numeric;
  v_new_item_id uuid;
  v_now timestamptz := pg_catalog.now();
  v_old_total numeric(12, 2);
  v_new_total numeric(12, 2);
  v_line_count integer;
  v_pending text[];
  v_confirmed boolean;
  v_applied jsonb := '[]'::jsonb;
  v_lines jsonb;
  v_result jsonb;
  v_dry boolean := NOT COALESCE(p_confirm, false);
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;

  IF p_pharmacy_id IS NULL OR p_order_id IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid_request');
  END IF;

  IF p_ops IS NULL
     OR jsonb_typeof(p_ops) <> 'array'
     OR jsonb_array_length(p_ops) = 0
     OR jsonb_array_length(p_ops) > 100 THEN
    RETURN jsonb_build_object('status', 'invalid_ops', 'reason', 'shape');
  END IF;

  IF NOT (
    public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_is_active_member(p_pharmacy_id)
      AND public.ff_pharmacy_is_operable(p_pharmacy_id)
      AND public.ff_has_pharmacy_permission(p_pharmacy_id, 'orders.manage')
    )
  ) THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  SELECT * INTO v_order
  FROM public.pharmacy_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND OR v_order.pharmacy_id IS DISTINCT FROM p_pharmacy_id THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_order.source = 'public_qr' THEN
    RETURN jsonb_build_object(
      'status', 'not_supported_for_source',
      'message', 'Los pedidos QR público se modifican con su flujo de presupuesto.'
    );
  END IF;

  IF v_order.status = 'cancelled' THEN
    RETURN jsonb_build_object('status', 'order_cancelled');
  END IF;

  IF v_order.status = 'delivered' THEN
    RETURN jsonb_build_object('status', 'order_delivered');
  END IF;

  IF v_order.payment_status NOT IN ('unpaid', 'pending_confirmation') THEN
    RETURN jsonb_build_object(
      'status', 'payment_status_not_modifiable',
      'payment_status', v_order.payment_status,
      'message', 'Solo se puede modificar un pedido sin cobrar.'
    );
  END IF;

  IF p_expected_updated_at IS NOT NULL
     AND v_order.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RETURN jsonb_build_object(
      'status', 'concurrent_modification',
      'updated_at', v_order.updated_at
    );
  END IF;

  v_old_total := v_order.total_amount;

  -- Sub-bloque transaccional: cualquier error de validación o la vista previa
  -- hacen ROLLBACK de lo aplicado (las variables PL/pgSQL no se revierten).
  BEGIN
    PERFORM 1
    FROM public.pharmacy_order_items
    WHERE order_id = v_order.id
    FOR UPDATE;

    FOR v_elem IN SELECT value FROM jsonb_array_elements(p_ops)
    LOOP
      IF jsonb_typeof(v_elem) <> 'object' THEN
        v_result := jsonb_build_object('status', 'invalid_ops', 'reason', 'bad_op');
        RAISE EXCEPTION USING ERRCODE = 'PF001', MESSAGE = 'ff_rollback';
      END IF;

      v_op := lower(btrim(COALESCE(v_elem->>'op', '')));

      BEGIN
        v_item_id := (v_elem->>'item_id')::uuid;
      EXCEPTION WHEN OTHERS THEN
        v_item_id := NULL;
      END;

      BEGIN
        v_qty := (v_elem->>'quantity')::integer;
      EXCEPTION WHEN OTHERS THEN
        v_qty := NULL;
      END;

      IF v_op = 'set_qty' THEN
        IF v_item_id IS NULL OR v_qty IS NULL OR v_qty < 1 OR v_qty > 99 THEN
          v_result := jsonb_build_object(
            'status', 'invalid_ops', 'reason', 'set_qty', 'item_id', v_item_id
          );
          RAISE EXCEPTION USING ERRCODE = 'PF001', MESSAGE = 'ff_rollback';
        END IF;

        SELECT * INTO v_item
        FROM public.pharmacy_order_items
        WHERE id = v_item_id AND order_id = v_order.id;

        IF NOT FOUND THEN
          v_result := jsonb_build_object(
            'status', 'invalid_ops', 'reason', 'item_not_found', 'item_id', v_item_id
          );
          RAISE EXCEPTION USING ERRCODE = 'PF001', MESSAGE = 'ff_rollback';
        END IF;

        IF v_qty < v_item.returned_quantity THEN
          v_result := jsonb_build_object(
            'status', 'invalid_quantity', 'item_id', v_item_id
          );
          RAISE EXCEPTION USING ERRCODE = 'PF001', MESSAGE = 'ff_rollback';
        END IF;

        UPDATE public.pharmacy_order_items
        SET
          quantity = v_qty,
          line_total = round(unit_price * v_qty, 2)
        WHERE id = v_item.id;

        v_applied := v_applied || jsonb_build_array(jsonb_build_object(
          'op', 'set_qty',
          'item_id', v_item.id,
          'product_name', v_item.product_name,
          'old_quantity', v_item.quantity,
          'new_quantity', v_qty
        ));

      ELSIF v_op = 'remove' THEN
        IF v_item_id IS NULL THEN
          v_result := jsonb_build_object(
            'status', 'invalid_ops', 'reason', 'remove'
          );
          RAISE EXCEPTION USING ERRCODE = 'PF001', MESSAGE = 'ff_rollback';
        END IF;

        SELECT * INTO v_item
        FROM public.pharmacy_order_items
        WHERE id = v_item_id AND order_id = v_order.id;

        IF NOT FOUND THEN
          v_result := jsonb_build_object(
            'status', 'invalid_ops', 'reason', 'item_not_found', 'item_id', v_item_id
          );
          RAISE EXCEPTION USING ERRCODE = 'PF001', MESSAGE = 'ff_rollback';
        END IF;

        IF v_item.returned_quantity > 0 THEN
          v_result := jsonb_build_object(
            'status', 'item_has_returns', 'item_id', v_item_id
          );
          RAISE EXCEPTION USING ERRCODE = 'PF001', MESSAGE = 'ff_rollback';
        END IF;

        DELETE FROM public.pharmacy_order_items WHERE id = v_item.id;

        v_applied := v_applied || jsonb_build_array(jsonb_build_object(
          'op', 'remove',
          'item_id', v_item.id,
          'product_name', v_item.product_name,
          'old_quantity', v_item.quantity,
          'old_unit_price', v_item.unit_price,
          'old_price_pending', v_item.price_pending
        ));

      ELSIF v_op = 'add' THEN
        BEGIN
          v_product_id := (v_elem->>'product_id')::uuid;
        EXCEPTION WHEN OTHERS THEN
          v_product_id := NULL;
        END;

        IF v_product_id IS NULL OR v_qty IS NULL OR v_qty < 1 OR v_qty > 99 THEN
          v_result := jsonb_build_object('status', 'invalid_ops', 'reason', 'add');
          RAISE EXCEPTION USING ERRCODE = 'PF001', MESSAGE = 'ff_rollback';
        END IF;

        SELECT * INTO v_product
        FROM public.pharmacy_products
        WHERE id = v_product_id
        FOR SHARE;

        IF NOT FOUND THEN
          v_result := jsonb_build_object(
            'status', 'product_not_found', 'product_id', v_product_id
          );
          RAISE EXCEPTION USING ERRCODE = 'PF001', MESSAGE = 'ff_rollback';
        END IF;

        IF v_product.pharmacy_id IS DISTINCT FROM p_pharmacy_id THEN
          v_result := jsonb_build_object(
            'status', 'product_wrong_pharmacy', 'product_id', v_product_id
          );
          RAISE EXCEPTION USING ERRCODE = 'PF001', MESSAGE = 'ff_rollback';
        END IF;

        IF v_product.is_active IS NOT TRUE THEN
          v_result := jsonb_build_object(
            'status', 'product_inactive', 'product_id', v_product_id
          );
          RAISE EXCEPTION USING ERRCODE = 'PF001', MESSAGE = 'ff_rollback';
        END IF;

        IF EXISTS (
          SELECT 1
          FROM public.pharmacy_order_items
          WHERE order_id = v_order.id AND product_id = v_product_id
        ) THEN
          v_result := jsonb_build_object(
            'status', 'duplicate_product_in_order',
            'product_id', v_product_id,
            'message', 'El producto ya está en el pedido. Usa set_qty.'
          );
          RAISE EXCEPTION USING ERRCODE = 'PF001', MESSAGE = 'ff_rollback';
        END IF;

        INSERT INTO public.pharmacy_order_items (
          order_id, pharmacy_id, product_id, product_name,
          quantity, unit_price, line_total,
          price_pending, availability_status
        )
        VALUES (
          v_order.id, v_order.pharmacy_id, v_product.id, v_product.name,
          v_qty, v_product.price, round(v_product.price * v_qty, 2),
          (v_product.price = 0),
          CASE WHEN v_product.price = 0 THEN 'pending' ELSE 'available' END
        )
        RETURNING id INTO v_new_item_id;

        INSERT INTO public.pharmacy_order_line_price_events (
          pharmacy_id, order_id, item_id, actor_id,
          old_unit_price, new_unit_price,
          old_price_pending, new_price_pending, note
        )
        VALUES (
          v_order.pharmacy_id, v_order.id, v_new_item_id, v_uid,
          NULL, v_product.price,
          NULL, (v_product.price = 0), 'add_line'
        );

        v_applied := v_applied || jsonb_build_array(jsonb_build_object(
          'op', 'add',
          'item_id', v_new_item_id,
          'product_id', v_product.id,
          'product_name', v_product.name,
          'new_quantity', v_qty,
          'new_unit_price', v_product.price,
          'new_price_pending', (v_product.price = 0)
        ));

      ELSIF v_op = 'set_price' THEN
        BEGIN
          v_unit := (v_elem->>'unit_price')::numeric;
        EXCEPTION WHEN OTHERS THEN
          v_unit := NULL;
        END;

        IF v_item_id IS NULL
           OR v_unit IS NULL
           OR round(v_unit, 2) IS DISTINCT FROM v_unit
           OR v_unit < 0
           OR v_unit > 9999999.99 THEN
          v_result := jsonb_build_object(
            'status', 'invalid_amount', 'item_id', v_item_id
          );
          RAISE EXCEPTION USING ERRCODE = 'PF001', MESSAGE = 'ff_rollback';
        END IF;

        v_unit := round(v_unit, 2);

        SELECT * INTO v_item
        FROM public.pharmacy_order_items
        WHERE id = v_item_id AND order_id = v_order.id;

        IF NOT FOUND THEN
          v_result := jsonb_build_object(
            'status', 'invalid_ops', 'reason', 'item_not_found', 'item_id', v_item_id
          );
          RAISE EXCEPTION USING ERRCODE = 'PF001', MESSAGE = 'ff_rollback';
        END IF;

        IF v_item.returned_quantity > 0 THEN
          v_result := jsonb_build_object(
            'status', 'item_has_returns', 'item_id', v_item_id
          );
          RAISE EXCEPTION USING ERRCODE = 'PF001', MESSAGE = 'ff_rollback';
        END IF;

        UPDATE public.pharmacy_order_items
        SET
          unit_price = v_unit,
          line_total = round(v_unit * quantity, 2),
          price_pending = false,
          availability_status = CASE
            WHEN availability_status = 'pending' THEN 'available'
            ELSE availability_status
          END,
          priced_at = v_now,
          priced_by = v_uid
        WHERE id = v_item.id;

        INSERT INTO public.pharmacy_order_line_price_events (
          pharmacy_id, order_id, item_id, actor_id,
          old_unit_price, new_unit_price,
          old_price_pending, new_price_pending, note
        )
        VALUES (
          v_order.pharmacy_id, v_order.id, v_item.id, v_uid,
          v_item.unit_price, v_unit,
          v_item.price_pending, false, 'modify_set_price'
        );

        v_applied := v_applied || jsonb_build_array(jsonb_build_object(
          'op', 'set_price',
          'item_id', v_item.id,
          'product_name', v_item.product_name,
          'old_unit_price', v_item.unit_price,
          'new_unit_price', v_unit
        ));

      ELSE
        v_result := jsonb_build_object(
          'status', 'invalid_ops', 'reason', 'unknown_op', 'op', v_op
        );
        RAISE EXCEPTION USING ERRCODE = 'PF001', MESSAGE = 'ff_rollback';
      END IF;
    END LOOP;

    SELECT count(*)::integer INTO v_line_count
    FROM public.pharmacy_order_items
    WHERE order_id = v_order.id;

    IF v_line_count = 0 THEN
      v_result := jsonb_build_object(
        'status', 'empty_order',
        'message', 'El pedido no puede quedar sin líneas. Cancélalo en su lugar.'
      );
      RAISE EXCEPTION USING ERRCODE = 'PF001', MESSAGE = 'ff_rollback';
    END IF;

    SELECT COALESCE(sum(line_total), 0)::numeric(12, 2) INTO v_new_total
    FROM public.pharmacy_order_items
    WHERE order_id = v_order.id;

    v_pending := public.ff_order_pending_price_product_names(v_order.id);
    v_confirmed := COALESCE(array_length(v_pending, 1), 0) = 0;

    UPDATE public.pharmacy_orders
    SET
      total_amount = v_new_total,
      amount_confirmed_at = CASE
        WHEN v_confirmed THEN COALESCE(amount_confirmed_at, v_now)
        ELSE NULL
      END,
      amount_confirmed_by = CASE
        WHEN v_confirmed THEN COALESCE(amount_confirmed_by, v_uid)
        ELSE NULL
      END,
      updated_at = v_now
    WHERE id = v_order.id;

    INSERT INTO public.pharmacy_order_change_events (
      pharmacy_id, order_id, actor_id, change_type, payload
    )
    VALUES (
      v_order.pharmacy_id, v_order.id, v_uid, 'lines_modified',
      jsonb_build_object(
        'ops', v_applied,
        'old_total', v_old_total,
        'new_total', v_new_total,
        'pending_product_names', to_jsonb(v_pending)
      )
    );

    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'item_id', i.id,
          'product_id', i.product_id,
          'product_name', i.product_name,
          'quantity', i.quantity,
          'unit_price', i.unit_price,
          'line_total', i.line_total,
          'price_pending', i.price_pending
        )
        ORDER BY i.created_at, i.id
      ),
      '[]'::jsonb
    )
    INTO v_lines
    FROM public.pharmacy_order_items i
    WHERE i.order_id = v_order.id;

    v_result := jsonb_build_object(
      'status', CASE WHEN v_dry THEN 'dry_run' ELSE 'ok' END,
      'dry_run', v_dry,
      'order_id', v_order.id,
      'display_number', v_order.display_number,
      'order_status', v_order.status,
      'payment_status', v_order.payment_status,
      'old_total_amount', v_old_total,
      'total_amount', v_new_total,
      'currency', v_order.currency,
      'lines', v_lines,
      'pending_product_names', to_jsonb(v_pending),
      'amount_confirmed', v_confirmed,
      'applied_ops', v_applied,
      'updated_at', CASE WHEN v_dry THEN v_order.updated_at ELSE v_now END
    );

    IF v_dry THEN
      RAISE EXCEPTION USING ERRCODE = 'PF001', MESSAGE = 'ff_rollback';
    END IF;
  EXCEPTION
    WHEN SQLSTATE 'PF001' THEN
      NULL;
  END;

  RETURN COALESCE(v_result, jsonb_build_object('status', 'invalid_request'));
END;
$$;

COMMENT ON FUNCTION public.ff_pharmacy_modify_order_lines_v1(uuid, uuid, jsonb, timestamptz, boolean) IS
  'Modifica líneas (set_qty/remove/add/set_price) de un pedido sin cobrar, sin cambiar identidad/token. p_confirm=false → dry_run. Excluye public_qr. orders.manage.';

REVOKE ALL ON FUNCTION public.ff_pharmacy_modify_order_lines_v1(uuid, uuid, jsonb, timestamptz, boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ff_pharmacy_modify_order_lines_v1(uuid, uuid, jsonb, timestamptz, boolean)
  TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 8) Registrar devolución (sin transferencia bancaria automática)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_pharmacy_register_order_return_v1(
  p_pharmacy_id uuid,
  p_order_id uuid,
  p_items jsonb,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_order public.pharmacy_orders%ROWTYPE;
  v_item public.pharmacy_order_items%ROWTYPE;
  v_elem jsonb;
  v_item_id uuid;
  v_qty integer;
  v_reason text := btrim(COALESCE(p_reason, ''));
  v_ids uuid[] := ARRAY[]::uuid[];
  v_qtys integer[] := ARRAY[]::integer[];
  v_i integer;
  v_total numeric(12, 2) := 0;
  v_line numeric(12, 2);
  v_remaining integer;
  v_kind text;
  v_return_id uuid;
  v_new_payment text;
  v_now timestamptz := pg_catalog.now();
  v_pending text[];
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;

  IF p_pharmacy_id IS NULL OR p_order_id IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid_request');
  END IF;

  IF length(v_reason) = 0 OR length(v_reason) > 500 THEN
    RETURN jsonb_build_object(
      'status', 'invalid_reason',
      'message', 'Indica el motivo de la devolución (máx. 500 caracteres).'
    );
  END IF;

  IF p_items IS NULL
     OR jsonb_typeof(p_items) <> 'array'
     OR jsonb_array_length(p_items) = 0
     OR jsonb_array_length(p_items) > 100 THEN
    RETURN jsonb_build_object('status', 'invalid_items', 'reason', 'shape');
  END IF;

  IF NOT (
    public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_is_active_member(p_pharmacy_id)
      AND public.ff_pharmacy_is_operable(p_pharmacy_id)
      AND public.ff_has_pharmacy_permission(p_pharmacy_id, 'orders.manage')
    )
  ) THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  SELECT * INTO v_order
  FROM public.pharmacy_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND OR v_order.pharmacy_id IS DISTINCT FROM p_pharmacy_id THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_order.status = 'cancelled' THEN
    RETURN jsonb_build_object('status', 'order_cancelled');
  END IF;

  IF v_order.payment_status = 'refunded' THEN
    RETURN jsonb_build_object('status', 'already_refunded');
  END IF;

  -- 'exempt' no existe en el esquema: el equivalente es 'waived'.
  IF NOT (
    v_order.payment_status IN ('paid', 'waived')
    OR v_order.status = 'delivered'
  ) THEN
    RETURN jsonb_build_object(
      'status', 'return_not_allowed',
      'order_status', v_order.status,
      'payment_status', v_order.payment_status,
      'message', 'Solo se registran devoluciones de pedidos cobrados o entregados.'
    );
  END IF;

  -- Bloquear líneas del pedido.
  PERFORM 1
  FROM public.pharmacy_order_items
  WHERE order_id = v_order.id
  FOR UPDATE;

  -- Pasada 1: validar.
  FOR v_elem IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    IF jsonb_typeof(v_elem) <> 'object' THEN
      RETURN jsonb_build_object('status', 'invalid_items', 'reason', 'bad_line');
    END IF;

    BEGIN
      v_item_id := (v_elem->>'item_id')::uuid;
    EXCEPTION WHEN OTHERS THEN
      v_item_id := NULL;
    END;

    BEGIN
      v_qty := (v_elem->>'quantity')::integer;
    EXCEPTION WHEN OTHERS THEN
      v_qty := NULL;
    END;

    IF v_item_id IS NULL OR v_qty IS NULL OR v_qty <= 0 THEN
      RETURN jsonb_build_object('status', 'invalid_items', 'reason', 'bad_line');
    END IF;

    IF v_item_id = ANY (v_ids) THEN
      RETURN jsonb_build_object(
        'status', 'invalid_items',
        'reason', 'duplicate_item',
        'item_id', v_item_id
      );
    END IF;

    SELECT * INTO v_item
    FROM public.pharmacy_order_items
    WHERE id = v_item_id
      AND order_id = v_order.id
      AND pharmacy_id = p_pharmacy_id;

    IF NOT FOUND THEN
      RETURN jsonb_build_object(
        'status', 'invalid_items',
        'reason', 'item_not_found',
        'item_id', v_item_id
      );
    END IF;

    IF v_item.price_pending IS TRUE
       AND v_item.availability_status IS DISTINCT FROM 'unavailable' THEN
      v_pending := public.ff_order_pending_price_product_names(v_order.id);
      RETURN jsonb_build_object(
        'status', 'valuation_required',
        'item_id', v_item_id,
        'message', public.ff_order_pending_price_message_v1(v_pending),
        'pending_product_names', to_jsonb(v_pending)
      );
    END IF;

    IF v_qty > (v_item.quantity - v_item.returned_quantity) THEN
      RETURN jsonb_build_object(
        'status', 'return_quantity_exceeded',
        'item_id', v_item_id,
        'returnable', v_item.quantity - v_item.returned_quantity,
        'requested', v_qty
      );
    END IF;

    v_ids := array_append(v_ids, v_item_id);
    v_qtys := array_append(v_qtys, v_qty);
    v_total := v_total + round(v_item.unit_price * v_qty, 2);
  END LOOP;

  -- Unidades que quedarían sin devolver tras esta devolución (la tabla es
  -- append-only: el kind se decide antes del INSERT).
  SELECT COALESCE(sum(quantity - returned_quantity), 0)::integer
  INTO v_remaining
  FROM public.pharmacy_order_items
  WHERE order_id = v_order.id;

  v_remaining := v_remaining - (
    SELECT COALESCE(sum(q), 0)::integer FROM unnest(v_qtys) AS q
  );

  v_kind := CASE WHEN v_remaining = 0 THEN 'total' ELSE 'partial' END;

  INSERT INTO public.pharmacy_order_returns (
    pharmacy_id, order_id, actor_id, created_at,
    reason, total_amount, kind
  )
  VALUES (
    v_order.pharmacy_id, v_order.id, v_uid, v_now,
    v_reason, v_total, v_kind
  )
  RETURNING id INTO v_return_id;

  -- Pasada 2: aplicar con el precio APLICADO de la línea (no catálogo).
  FOR v_i IN 1 .. array_length(v_ids, 1)
  LOOP
    SELECT * INTO v_item
    FROM public.pharmacy_order_items
    WHERE id = v_ids[v_i];

    v_line := round(v_item.unit_price * v_qtys[v_i], 2);

    INSERT INTO public.pharmacy_order_return_items (
      return_id, item_id, quantity, unit_price_applied, line_amount
    )
    VALUES (
      v_return_id, v_item.id, v_qtys[v_i], v_item.unit_price, v_line
    );

    UPDATE public.pharmacy_order_items
    SET returned_quantity = returned_quantity + v_qtys[v_i]
    WHERE id = v_item.id;
  END LOOP;

  -- Devolución total de un pedido cobrado → refunded. Parcial → sigue paid.
  v_new_payment := v_order.payment_status;
  IF v_kind = 'total' AND v_order.payment_status = 'paid' THEN
    v_new_payment := 'refunded';
  END IF;

  UPDATE public.pharmacy_orders
  SET
    payment_status = v_new_payment,
    payment_changed_at = CASE
      WHEN payment_status IS DISTINCT FROM v_new_payment THEN v_now
      ELSE payment_changed_at
    END,
    payment_changed_by = CASE
      WHEN payment_status IS DISTINCT FROM v_new_payment THEN v_uid
      ELSE payment_changed_by
    END,
    updated_at = v_now
  WHERE id = v_order.id;

  INSERT INTO public.pharmacy_order_change_events (
    pharmacy_id, order_id, actor_id, change_type, payload
  )
  VALUES (
    v_order.pharmacy_id, v_order.id, v_uid, 'return_registered',
    jsonb_build_object(
      'return_id', v_return_id,
      'kind', v_kind,
      'total_amount', v_total,
      'reason', v_reason,
      'payment_status_before', v_order.payment_status,
      'payment_status_after', v_new_payment
    )
  );

  RETURN jsonb_build_object(
    'status', 'ok',
    'return_id', v_return_id,
    'order_id', v_order.id,
    'kind', v_kind,
    'total_amount', v_total,
    'currency', v_order.currency,
    'order_status', v_order.status,
    'payment_status', v_new_payment,
    'remaining_units', v_remaining,
    'bank_transfer', false,
    'updated_at', v_now
  );
END;
$$;

COMMENT ON FUNCTION public.ff_pharmacy_register_order_return_v1(uuid, uuid, jsonb, text) IS
  'Registra devolución parcial/total con precio aplicado. Bumpea returned_quantity (anti doble devolución). Total de pedido paid → refunded. Sin transferencia bancaria.';

REVOKE ALL ON FUNCTION public.ff_pharmacy_register_order_return_v1(uuid, uuid, jsonb, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ff_pharmacy_register_order_return_v1(uuid, uuid, jsonb, text)
  TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 9) REPLACE ff_kiosk_create_order_v1 (base: 105) — INSERT con price_pending
--    price_pending = (unit_price = 0). Resto idéntico a 105.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_kiosk_create_order_v1(
  p_credential_hash text,
  p_items jsonb,
  p_client_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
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
$$;

COMMENT ON FUNCTION public.ff_kiosk_create_order_v1(text, jsonb, text) IS
  'Crea pedido kiosko. PVP 0 permitido: línea price_pending=true (sin valorar). Precios servidor; idempotente.';

REVOKE ALL ON FUNCTION public.ff_kiosk_create_order_v1(text, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_kiosk_create_order_v1(text, jsonb, text)
  TO anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 10) REPLACE ff_get_order_by_access_token_v1 (base: 105) — expone price_pending
--     por línea para que la vista pública distinga «Gratis» (false + 0) de
--     «Pendiente de valoración» (true). Resto idéntico a 105.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_get_order_by_access_token_v1(
  p_token_plaintext text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_hash text;
  v_tok public.pharmacy_order_access_tokens%ROWTYPE;
  v_order public.pharmacy_orders%ROWTYPE;
  v_pharmacy_name text;
  v_items jsonb;
BEGIN
  IF p_token_plaintext IS NULL
     OR length(btrim(p_token_plaintext)) < 43
     OR length(p_token_plaintext) > 128 THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  v_hash := public.ff_hash_quote_token_v1(btrim(p_token_plaintext));

  SELECT * INTO v_tok
  FROM public.pharmacy_order_access_tokens
  WHERE token_hash = v_hash;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_tok.revoked_at IS NOT NULL OR v_tok.expires_at <= pg_catalog.now() THEN
    RETURN jsonb_build_object('status', 'expired');
  END IF;

  SELECT * INTO v_order
  FROM public.pharmacy_orders
  WHERE id = v_tok.order_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT COALESCE(
    nullif(btrim(ps.visible_name), ''),
    nullif(btrim(p.name), ''),
    'Farmacia'
  )
  INTO v_pharmacy_name
  FROM public.pharmacies p
  LEFT JOIN public.pharmacy_settings ps ON ps.pharmacy_id = p.id
  WHERE p.id = v_order.pharmacy_id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'product_name', i.product_name,
        'quantity', i.quantity,
        'unit_price', i.unit_price,
        'line_total', i.line_total,
        'price_pending', i.price_pending
      )
      ORDER BY i.created_at
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM public.pharmacy_order_items i
  WHERE i.order_id = v_order.id;

  RETURN jsonb_build_object(
    'status', 'ok',
    'order', jsonb_build_object(
      'display_number', v_order.display_number,
      'order_status', v_order.status,
      'payment_status', v_order.payment_status,
      'total_amount', v_order.total_amount,
      'currency', COALESCE(v_order.currency, 'EUR'),
      'pharmacy_name', COALESCE(v_pharmacy_name, 'Farmacia'),
      'created_at', v_order.created_at,
      'items', v_items
    )
  );
END;
$$;

COMMENT ON FUNCTION public.ff_get_order_by_access_token_v1(text) IS
  'Consulta pública de pedido por token opaco (E2). Sin teléfonos ni PII ajena. 106: items incluyen price_pending.';

REVOKE ALL ON FUNCTION public.ff_get_order_by_access_token_v1(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_get_order_by_access_token_v1(text)
  TO anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- DOWN (manual, solo staging; NO ejecutar en producción)
-- -----------------------------------------------------------------------------
-- DROP FUNCTION IF EXISTS public.ff_pharmacy_register_order_return_v1(uuid, uuid, jsonb, text);
-- DROP FUNCTION IF EXISTS public.ff_pharmacy_modify_order_lines_v1(uuid, uuid, jsonb, timestamptz, boolean);
-- DROP FUNCTION IF EXISTS public.ff_confirm_kiosk_order_line_prices_v1(uuid, uuid, jsonb, timestamptz);
-- DROP FUNCTION IF EXISTS public.ff_order_pending_price_message_v1(text[]);
-- DROP FUNCTION IF EXISTS public.ff_order_pending_price_product_names(uuid);
-- (restaurar cuerpos previos: ff_update_pharmacy_order_status_v1 desde 062 L1101+,
--  ff_update_pharmacy_order_payment_status_v1 desde 058, ff_kiosk_create_order_v1 y
--  ff_get_order_by_access_token_v1 desde 105)
-- DROP TRIGGER IF EXISTS pharmacy_order_items_sync_price_pending ON public.pharmacy_order_items;
-- DROP FUNCTION IF EXISTS public.ff_order_item_sync_price_pending_v1();
-- DROP TABLE IF EXISTS public.pharmacy_order_return_items;
-- DROP TABLE IF EXISTS public.pharmacy_order_returns;
-- DROP TABLE IF EXISTS public.pharmacy_order_change_events;
-- DROP TABLE IF EXISTS public.pharmacy_order_line_price_events;
-- DROP FUNCTION IF EXISTS public.ff_order_audit_append_only_guard_v1();
-- DROP FUNCTION IF EXISTS public.ff_order_return_items_append_only_guard_v1();
-- ALTER TABLE public.pharmacy_order_items DROP CONSTRAINT IF EXISTS pharmacy_order_items_returned_quantity_chk;
-- ALTER TABLE public.pharmacy_order_items DROP COLUMN IF EXISTS returned_quantity;
-- ALTER TABLE public.pharmacy_order_items DROP COLUMN IF EXISTS price_pending;
