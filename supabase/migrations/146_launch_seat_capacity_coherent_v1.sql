-- =============================================================================
-- 146_launch_seat_capacity_coherent_v1.sql
-- Disponibilidad y reserva nueva usan el mismo criterio:
--   ocupadas = filas status active (reservada o confirmada, una sola vez)
--   tope     = commercial_launch_cohort_counters.max_slots
--   libres   = max(tope − ocupadas, 0)
--
-- La lectura del tope bloquea la fila de la cohorte. Dos reservas a la vez
-- no pueden ocupar las dos el último hueco. Repetir la reserva de una
-- farmacia que ya está active no suma otra plaza. Confirmar no cambia
-- el estado y no ocupa otro hueco (ff_confirm_launch_seat_v1 no se toca).
--
-- used_slots deja de incrementarse a ciegas: un trigger lo iguala al
-- recuento real tras insertar, reactivar, liberar, caducar o borrar.
-- No borra reservas, pilotos ni contratos.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.ff_launch_2027_locked_capacity_v1()
RETURNS TABLE (max_slots integer, active_slots integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_max integer;
  v_active integer;
BEGIN
  SELECT c.max_slots
  INTO v_max
  FROM public.commercial_launch_cohort_counters c
  WHERE c.cohort_key = 'launch_2027'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT count(*)::integer
  INTO v_active
  FROM public.commercial_launch_seat_reservations r
  WHERE r.cohort_key = 'launch_2027'
    AND r.status = 'active';

  RETURN QUERY SELECT v_max, v_active;
END;
$$;

COMMENT ON FUNCTION public.ff_launch_2027_locked_capacity_v1() IS
  '146: bloquea launch_2027 y devuelve tope y plazas activas. No lista farmacias.';

REVOKE ALL ON FUNCTION public.ff_launch_2027_locked_capacity_v1() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_launch_2027_locked_capacity_v1()
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.ff_launch_2027_sync_used_slots_trg()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_active integer;
BEGIN
  SELECT count(*)::integer
  INTO v_active
  FROM public.commercial_launch_seat_reservations
  WHERE cohort_key = 'launch_2027'
    AND status = 'active';

  UPDATE public.commercial_launch_cohort_counters
  SET used_slots = v_active,
      updated_at = pg_catalog.now()
  WHERE cohort_key = 'launch_2027';

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.ff_launch_2027_sync_used_slots_trg() FROM PUBLIC;

DROP TRIGGER IF EXISTS commercial_launch_seat_reservations_sync_used
  ON public.commercial_launch_seat_reservations;
CREATE TRIGGER commercial_launch_seat_reservations_sync_used
  AFTER INSERT OR DELETE OR UPDATE OF status
  ON public.commercial_launch_seat_reservations
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.ff_launch_2027_sync_used_slots_trg();

-- Alinea el caché con las filas activas. No modifica reservas.
UPDATE public.commercial_launch_cohort_counters c
SET used_slots = sub.active_slots,
    updated_at = pg_catalog.now()
FROM (
  SELECT count(*)::integer AS active_slots
  FROM public.commercial_launch_seat_reservations r
  WHERE r.cohort_key = 'launch_2027'
    AND r.status = 'active'
) sub
WHERE c.cohort_key = 'launch_2027'
  AND c.used_slots IS DISTINCT FROM sub.active_slots;

-- -----------------------------------------------------------------------------
-- Reserva SA. Misma firma y permisos que 092. El cupo sale del recuento.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_reserve_launch_2027_seat_v1(
  p_pharmacy_id uuid,
  p_commercial_sku_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_now timestamptz := pg_catalog.now();
  v_sku text := lower(btrim(coalesce(p_commercial_sku_key, '')));
  v_list integer;
  v_promo integer;
  v_max integer;
  v_active integer;
  v_existing public.commercial_launch_seat_reservations%ROWTYPE;
  v_id uuid;
  v_event text;
  v_ttl integer := public.ff_launch_seat_default_ttl_days_v1('launch_2027');
  v_expires timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.ff_has_platform_permission('platform.subscriptions.manage') THEN
    RAISE EXCEPTION 'forbidden_subscriptions_manage' USING ERRCODE = '42501';
  END IF;

  v_list := public.ff_list_monthly_cents_v1(v_sku);
  v_promo := public.ff_launch_promo_cents_v1(v_sku);
  IF v_list IS NULL OR v_promo IS NULL THEN
    RAISE EXCEPTION 'launch_promo_invalid_sku'
      USING MESSAGE = 'SKU no elegible para promoción de lanzamiento.';
  END IF;

  v_expires := (v_now::date + v_ttl) + time '23:59:59';

  SELECT c.max_slots, c.active_slots
  INTO v_max, v_active
  FROM public.ff_launch_2027_locked_capacity_v1() c;

  IF v_max IS NULL THEN
    RAISE EXCEPTION 'launch_cohort_missing';
  END IF;

  SELECT * INTO v_existing
  FROM public.commercial_launch_seat_reservations
  WHERE cohort_key = 'launch_2027'
    AND pharmacy_id = p_pharmacy_id
  FOR UPDATE;

  IF FOUND AND v_existing.status = 'active' THEN
    IF v_existing.confirmed_at IS NOT NULL OR v_existing.commitment_kind IS NOT NULL THEN
      RAISE EXCEPTION 'launch_seat_already_confirmed'
        USING MESSAGE = 'La plaza ya está confirmada; no se modifica por reserva ordinaria.';
    END IF;
    UPDATE public.commercial_launch_seat_reservations
    SET commercial_sku_key = v_sku,
        list_monthly_cents = v_list,
        promo_monthly_cents = v_promo,
        expires_at = coalesce(expires_at, v_expires),
        updated_at = v_now
    WHERE id = v_existing.id;

    RETURN jsonb_build_object(
      'status', 'ok',
      'idempotent', true,
      'reservation_id', v_existing.id,
      'pharmacy_id', p_pharmacy_id,
      'expires_at', coalesce(v_existing.expires_at, v_expires),
      'slots_remaining', GREATEST(v_max - v_active, 0),
      'list_monthly_cents', v_list,
      'promo_monthly_cents', v_promo
    );
  END IF;

  IF v_active >= v_max THEN
    RAISE EXCEPTION 'launch_slots_exhausted'
      USING MESSAGE = 'No quedan plazas de lanzamiento 2027.';
  END IF;

  IF FOUND AND v_existing.status IN ('released', 'expired') THEN
    UPDATE public.commercial_launch_seat_reservations
    SET status = 'active',
        commercial_sku_key = v_sku,
        list_monthly_cents = v_list,
        promo_monthly_cents = v_promo,
        reserved_at = v_now,
        reserved_by = v_uid,
        reserved_by_kind = 'superadmin',
        released_at = NULL,
        release_reason = NULL,
        expired_at = NULL,
        expires_at = v_expires,
        extended_at = NULL,
        extended_by = NULL,
        extension_reason = NULL,
        confirmed_at = NULL,
        confirmed_by = NULL,
        commitment_kind = NULL,
        commitment_notes = NULL,
        updated_at = v_now
    WHERE id = v_existing.id
    RETURNING id INTO v_id;
    v_event := 're_reserved';
  ELSE
    INSERT INTO public.commercial_launch_seat_reservations (
      cohort_key, pharmacy_id, commercial_sku_key,
      list_monthly_cents, promo_monthly_cents, status,
      reserved_at, reserved_by, reserved_by_kind, expires_at
    ) VALUES (
      'launch_2027', p_pharmacy_id, v_sku,
      v_list, v_promo, 'active',
      v_now, v_uid, 'superadmin', v_expires
    )
    RETURNING id INTO v_id;
    v_event := 'reserved';
  END IF;

  INSERT INTO public.commercial_launch_seat_events (
    cohort_key, pharmacy_id, reservation_id, event_type, actor_id,
    commercial_sku_key, list_monthly_cents, promo_monthly_cents,
    metadata
  ) VALUES (
    'launch_2027', p_pharmacy_id, v_id, v_event, v_uid,
    v_sku, v_list, v_promo,
    jsonb_build_object('expires_at', v_expires, 'ttl_days', v_ttl)
  );

  RETURN jsonb_build_object(
    'status', 'ok',
    'idempotent', false,
    'reservation_id', v_id,
    'pharmacy_id', p_pharmacy_id,
    'expires_at', v_expires,
    'slots_remaining', GREATEST(v_max - (v_active + 1), 0),
    'list_monthly_cents', v_list,
    'promo_monthly_cents', v_promo
  );
END;
$$;

COMMENT ON FUNCTION public.ff_reserve_launch_2027_seat_v1(uuid, text) IS
  '146: reserva si las plazas activas son menos que max_slots. Idempotente si ya está active.';

-- -----------------------------------------------------------------------------
-- Reserva del titular. Misma regla de cupo. No libera, amplía ni confirma.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_holder_reserve_launch_2027_seat_v1(
  p_pharmacy_id uuid,
  p_commercial_sku_key text,
  p_ack_conditions boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_now timestamptz := pg_catalog.now();
  v_sku text := lower(btrim(coalesce(p_commercial_sku_key, '')));
  v_role text;
  v_list integer;
  v_promo integer;
  v_max integer;
  v_active integer;
  v_existing public.commercial_launch_seat_reservations%ROWTYPE;
  v_id uuid;
  v_ttl integer := public.ff_launch_seat_default_ttl_days_v1('launch_2027');
  v_expires timestamptz;
  v_event text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_pharmacy_id IS NULL THEN
    RAISE EXCEPTION 'pharmacy_id_required' USING ERRCODE = '23514';
  END IF;
  IF coalesce(p_ack_conditions, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'launch_holder_ack_required'
      USING MESSAGE = 'Debe aceptar las condiciones y la fecha de caducidad de la reserva.';
  END IF;

  v_role := public.ff_actor_pharmacy_role_key(p_pharmacy_id);
  IF v_role IS DISTINCT FROM 'PHARMACY_OWNER' THEN
    RAISE EXCEPTION 'forbidden_holder_reserve'
      USING ERRCODE = '42501',
            MESSAGE = 'Solo el titular (PHARMACY_OWNER) puede reservar la plaza promocional.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.pharmacies WHERE id = p_pharmacy_id) THEN
    RAISE EXCEPTION 'pharmacy_not_found' USING ERRCODE = 'P0002';
  END IF;

  v_list := public.ff_list_monthly_cents_v1(v_sku);
  v_promo := public.ff_launch_promo_cents_v1(v_sku);
  IF v_list IS NULL OR v_promo IS NULL THEN
    RAISE EXCEPTION 'launch_promo_invalid_sku'
      USING MESSAGE = 'Plan promocional no elegible (General / Personalizado / Asistente IA).';
  END IF;

  v_expires := (v_now::date + v_ttl) + time '23:59:59';

  SELECT c.max_slots, c.active_slots
  INTO v_max, v_active
  FROM public.ff_launch_2027_locked_capacity_v1() c;

  IF v_max IS NULL THEN
    RAISE EXCEPTION 'launch_cohort_missing';
  END IF;

  SELECT * INTO v_existing
  FROM public.commercial_launch_seat_reservations
  WHERE cohort_key = 'launch_2027'
    AND pharmacy_id = p_pharmacy_id
  FOR UPDATE;

  IF FOUND AND v_existing.status = 'active' THEN
    RETURN jsonb_build_object(
      'status', 'ok',
      'idempotent', true,
      'reservation_id', v_existing.id,
      'pharmacy_id', p_pharmacy_id,
      'expires_at', v_existing.expires_at,
      'commercial_sku_key', v_existing.commercial_sku_key,
      'slots_remaining', GREATEST(v_max - v_active, 0),
      'note', 'Ya existe una reserva activa; no se crea duplicado.'
    );
  END IF;

  IF v_active >= v_max THEN
    RAISE EXCEPTION 'launch_slots_exhausted'
      USING MESSAGE = 'No quedan plazas de lanzamiento 2027.';
  END IF;

  IF FOUND AND v_existing.status IN ('released', 'expired') THEN
    UPDATE public.commercial_launch_seat_reservations
    SET status = 'active',
        commercial_sku_key = v_sku,
        list_monthly_cents = v_list,
        promo_monthly_cents = v_promo,
        reserved_at = v_now,
        reserved_by = v_uid,
        reserved_by_kind = 'holder',
        released_at = NULL,
        release_reason = NULL,
        expired_at = NULL,
        expires_at = v_expires,
        extended_at = NULL,
        extended_by = NULL,
        extension_reason = NULL,
        confirmed_at = NULL,
        confirmed_by = NULL,
        commitment_kind = NULL,
        commitment_notes = NULL,
        updated_at = v_now
    WHERE id = v_existing.id
    RETURNING id INTO v_id;
    v_event := 're_reserved';
  ELSE
    INSERT INTO public.commercial_launch_seat_reservations (
      cohort_key, pharmacy_id, commercial_sku_key,
      list_monthly_cents, promo_monthly_cents, status,
      reserved_at, reserved_by, reserved_by_kind, expires_at
    ) VALUES (
      'launch_2027', p_pharmacy_id, v_sku,
      v_list, v_promo, 'active',
      v_now, v_uid, 'holder', v_expires
    )
    RETURNING id INTO v_id;
    v_event := 'holder_reserved';
  END IF;

  INSERT INTO public.commercial_launch_seat_events (
    cohort_key, pharmacy_id, reservation_id, event_type, actor_id,
    commercial_sku_key, list_monthly_cents, promo_monthly_cents,
    metadata
  ) VALUES (
    'launch_2027', p_pharmacy_id, v_id,
    CASE WHEN v_event = 're_reserved' THEN 're_reserved' ELSE 'holder_reserved' END,
    v_uid, v_sku, v_list, v_promo,
    jsonb_build_object(
      'actor_kind', 'holder',
      'expires_at', v_expires,
      'ttl_days', v_ttl,
      'ack_conditions', true
    )
  );

  PERFORM public.ff_write_audit_log(
    'commercial.launch_seat.holder_reserved',
    p_pharmacy_id,
    'commercial_launch_seat_reservation',
    v_id::text,
    jsonb_build_object(
      'sku', v_sku,
      'expires_at', v_expires,
      'actor_id', v_uid,
      'notify', 'superadmin_internal'
    ),
    NULL,
    NULL
  );

  PERFORM public.ff_record_activity_event(
    p_pharmacy_id,
    'commercial.launch_seat.holder_reserved',
    'Reserva promocional por titular',
    format('Titular reservó plaza launch_2027 (%s) hasta %s', v_sku, v_expires::text),
    jsonb_build_object(
      'reservation_id', v_id,
      'sku', v_sku,
      'expires_at', v_expires
    )
  );

  RETURN jsonb_build_object(
    'status', 'ok',
    'idempotent', false,
    'reservation_id', v_id,
    'pharmacy_id', p_pharmacy_id,
    'expires_at', v_expires,
    'ttl_days', v_ttl,
    'commercial_sku_key', v_sku,
    'list_monthly_cents', v_list,
    'promo_monthly_cents', v_promo,
    'slots_remaining', GREATEST(v_max - (v_active + 1), 0)
  );
END;
$$;

COMMENT ON FUNCTION public.ff_holder_reserve_launch_2027_seat_v1(uuid, text, boolean) IS
  '146: reserva del titular con el mismo cupo que el panel. Sin liberar, ampliar ni confirmar.';

-- -----------------------------------------------------------------------------
-- Liberar: bloquea la cohorte antes que la fila. El trigger alinea used_slots.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_release_launch_seat_v1(
  p_pharmacy_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_now timestamptz := pg_catalog.now();
  v_row public.commercial_launch_seat_reservations%ROWTYPE;
  v_reason text := NULLIF(btrim(coalesce(p_reason, '')), '');
  v_max integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF v_reason IS NULL OR char_length(v_reason) < 3 THEN
    RAISE EXCEPTION 'launch_release_reason_required'
      USING MESSAGE = 'Indique un motivo de liberación (mín. 3 caracteres).';
  END IF;

  SELECT c.max_slots
  INTO v_max
  FROM public.ff_launch_2027_locked_capacity_v1() c;

  IF v_max IS NULL THEN
    RAISE EXCEPTION 'launch_cohort_missing';
  END IF;

  SELECT * INTO v_row
  FROM public.commercial_launch_seat_reservations
  WHERE cohort_key = 'launch_2027'
    AND pharmacy_id = p_pharmacy_id
    AND status = 'active'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'ok', 'released', false, 'note', 'no_active_seat');
  END IF;

  IF v_row.confirmed_at IS NOT NULL OR v_row.commitment_kind IS NOT NULL THEN
    INSERT INTO public.commercial_launch_seat_events (
      cohort_key, pharmacy_id, reservation_id, event_type, actor_id, reason,
      commercial_sku_key, list_monthly_cents, promo_monthly_cents, metadata
    ) VALUES (
      'launch_2027', p_pharmacy_id, v_row.id, 'release_blocked', v_uid, v_reason,
      v_row.commercial_sku_key, v_row.list_monthly_cents, v_row.promo_monthly_cents,
      jsonb_build_object(
        'commitment_kind', v_row.commitment_kind,
        'confirmed_at', v_row.confirmed_at
      )
    );
    RAISE EXCEPTION 'launch_seat_committed'
      USING MESSAGE =
        'Plaza comprometida (contrato/factura/descuento). No se puede liberar de forma simple. Proceda por el flujo jurídico/comercial.';
  END IF;

  UPDATE public.commercial_launch_seat_reservations
  SET status = 'released',
      released_at = v_now,
      release_reason = v_reason,
      updated_at = v_now
  WHERE id = v_row.id;

  INSERT INTO public.commercial_launch_seat_events (
    cohort_key, pharmacy_id, reservation_id, event_type, actor_id, reason,
    commercial_sku_key, list_monthly_cents, promo_monthly_cents, metadata
  ) VALUES (
    'launch_2027', p_pharmacy_id, v_row.id, 'released', v_uid, v_reason,
    v_row.commercial_sku_key, v_row.list_monthly_cents, v_row.promo_monthly_cents,
    '{}'::jsonb
  );

  RETURN jsonb_build_object(
    'status', 'ok',
    'released', true,
    'reservation_id', v_row.id,
    'pharmacy_id', p_pharmacy_id
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- Caducidad: mismo orden de bloqueo. No resta el contador a mano.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_expire_launch_seats_v1(
  p_as_of timestamptz DEFAULT pg_catalog.now()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_now timestamptz := coalesce(p_as_of, pg_catalog.now());
  v_row record;
  v_count integer := 0;
  v_max integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT (
    public.ff_has_platform_permission('platform.subscriptions.manage')
    OR current_setting('role', true) = 'service_role'
  ) THEN
    IF NOT public.ff_has_platform_permission('platform.subscriptions.manage') THEN
      RAISE EXCEPTION 'forbidden_subscriptions_manage' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT c.max_slots
  INTO v_max
  FROM public.ff_launch_2027_locked_capacity_v1() c;

  IF v_max IS NULL THEN
    RAISE EXCEPTION 'launch_cohort_missing';
  END IF;

  FOR v_row IN
    SELECT r.*
    FROM public.commercial_launch_seat_reservations r
    WHERE r.cohort_key = 'launch_2027'
      AND r.status = 'active'
      AND r.confirmed_at IS NULL
      AND r.commitment_kind IS NULL
      AND r.expires_at IS NOT NULL
      AND r.expires_at < v_now
    FOR UPDATE OF r
  LOOP
    UPDATE public.commercial_launch_seat_reservations
    SET status = 'expired',
        expired_at = v_now,
        updated_at = v_now
    WHERE id = v_row.id;

    INSERT INTO public.commercial_launch_seat_events (
      cohort_key, pharmacy_id, reservation_id, event_type, actor_id, reason,
      commercial_sku_key, metadata
    ) VALUES (
      'launch_2027', v_row.pharmacy_id, v_row.id, 'expired', v_uid,
      'auto_expiry',
      v_row.commercial_sku_key,
      jsonb_build_object('expires_at', v_row.expires_at, 'as_of', v_now)
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object('status', 'ok', 'expired_count', v_count, 'as_of', v_now);
END;
$$;
