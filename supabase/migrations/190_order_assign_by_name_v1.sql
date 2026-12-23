-- =============================================================================
-- 190_order_assign_by_name_v1.sql
-- B45: asignación organizativa por nombre, independiente de la sesión.
-- Cualquier cuenta con orders.manage puede gestionar los pedidos de su farmacia.
-- =============================================================================

ALTER TABLE public.pharmacy_order_assignment_events
  DROP CONSTRAINT IF EXISTS pharmacy_order_assignment_events_action_chk;

ALTER TABLE public.pharmacy_order_assignment_events
  ADD CONSTRAINT pharmacy_order_assignment_events_action_chk
  CHECK (action IN ('claim', 'handover', 'reassign', 'assign', 'unassign'));

COMMENT ON TABLE public.pharmacy_order_assignment_events IS
  'Historial interno de asignación de pedidos. Invisible para el cliente.';

CREATE OR REPLACE FUNCTION public.ff_order_assignee_display_name(
  p_profile_id uuid
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_name text;
  v_email text;
  v_dup boolean;
BEGIN
  SELECT
    COALESCE(
      NULLIF(btrim(concat_ws(
        ' ',
        NULLIF(btrim(p.first_name), ''),
        NULLIF(btrim(p.last_name), '')
      )), ''),
      NULLIF(btrim(p.full_name), '')
    ),
    NULLIF(btrim(p.email), '')
  INTO v_name, v_email
  FROM public.profiles p
  WHERE p.id = p_profile_id;

  IF NOT FOUND THEN
    RETURN p_profile_id::text;
  END IF;

  IF v_name IS NULL THEN
    RETURN COALESCE(v_email, p_profile_id::text);
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.profiles other
    WHERE other.id IS DISTINCT FROM p_profile_id
      AND COALESCE(
        NULLIF(btrim(concat_ws(
          ' ',
          NULLIF(btrim(other.first_name), ''),
          NULLIF(btrim(other.last_name), '')
        )), ''),
        NULLIF(btrim(other.full_name), '')
      ) = v_name
      AND EXISTS (
        SELECT 1
        FROM public.pharmacy_memberships mine
        INNER JOIN public.pharmacy_memberships theirs
          ON theirs.pharmacy_id = mine.pharmacy_id
         AND theirs.profile_id = other.id
         AND theirs.status = 'active'
        WHERE mine.profile_id = p_profile_id
          AND mine.status = 'active'
          AND public.ff_profile_can_manage_pharmacy_orders(mine.pharmacy_id, p_profile_id)
          AND public.ff_profile_can_manage_pharmacy_orders(mine.pharmacy_id, other.id)
      )
  )
  INTO v_dup;

  IF v_dup THEN
    RETURN v_name || ' · ' || COALESCE(v_email, p_profile_id::text);
  END IF;

  RETURN v_name;
END;
$$;

CREATE OR REPLACE FUNCTION public.ff_actor_can_mutate_pharmacy_order(
  p_pharmacy_id uuid,
  p_order_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
BEGIN
  IF v_uid IS NULL OR p_pharmacy_id IS NULL OR p_order_id IS NULL THEN
    RETURN false;
  END IF;

  IF public.ff_has_platform_permission('platform.pharmacies.write') THEN
    RETURN EXISTS (
      SELECT 1
      FROM public.pharmacy_orders o
      WHERE o.id = p_order_id
        AND o.pharmacy_id = p_pharmacy_id
    );
  END IF;

  IF NOT (
    public.ff_is_active_member(p_pharmacy_id)
    AND public.ff_pharmacy_is_operable(p_pharmacy_id)
    AND public.ff_has_pharmacy_permission(p_pharmacy_id, 'orders.manage')
  ) THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.pharmacy_orders o
    WHERE o.id = p_order_id
      AND o.pharmacy_id = p_pharmacy_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.ff_pharmacy_orders_assignment_guard_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_staff_changed boolean;
BEGIN
  IF NEW.assigned_to IS DISTINCT FROM OLD.assigned_to
     OR NEW.assigned_at IS DISTINCT FROM OLD.assigned_at
     OR NEW.assigned_by IS DISTINCT FROM OLD.assigned_by THEN
    IF current_setting('ff.order_assignment', true) IS DISTINCT FROM '1' THEN
      RAISE EXCEPTION 'La asignación del pedido solo puede cambiarse desde Asignar a.'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  v_staff_changed :=
    NEW.status IS DISTINCT FROM OLD.status
    OR NEW.payment_status IS DISTINCT FROM OLD.payment_status
    OR NEW.total_amount IS DISTINCT FROM OLD.total_amount
    OR NEW.amount_confirmed_at IS DISTINCT FROM OLD.amount_confirmed_at
    OR NEW.amount_confirmed_by IS DISTINCT FROM OLD.amount_confirmed_by
    OR NEW.lines_valued_at IS DISTINCT FROM OLD.lines_valued_at
    OR NEW.lines_valued_by IS DISTINCT FROM OLD.lines_valued_by
    OR NEW.quote_version IS DISTINCT FROM OLD.quote_version
    OR NEW.quote_expires_at IS DISTINCT FROM OLD.quote_expires_at;

  IF NOT v_staff_changed THEN
    RETURN NEW;
  END IF;

  IF v_uid IS NULL THEN
    RETURN NEW;
  END IF;

  IF public.ff_actor_can_mutate_pharmacy_order(OLD.pharmacy_id, OLD.id) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'No tienes permiso para gestionar este pedido.'
    USING ERRCODE = '42501';
END;
$$;

CREATE OR REPLACE FUNCTION public.ff_pharmacy_order_items_assignment_guard_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_order_id uuid;
  v_pharmacy_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_order_id := OLD.order_id;
    v_pharmacy_id := OLD.pharmacy_id;
  ELSE
    v_order_id := NEW.order_id;
    v_pharmacy_id := NEW.pharmacy_id;
  END IF;

  IF v_uid IS NULL THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF public.ff_actor_can_mutate_pharmacy_order(v_pharmacy_id, v_order_id) THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'No tienes permiso para gestionar este pedido.'
    USING ERRCODE = '42501';
END;
$$;

DROP FUNCTION IF EXISTS public.ff_assign_pharmacy_order_v1(uuid, uuid, uuid);

CREATE OR REPLACE FUNCTION public.ff_assign_pharmacy_order_v1(
  p_pharmacy_id uuid,
  p_order_id uuid,
  p_to_profile_id uuid DEFAULT NULL,
  p_expected_assigned_to uuid DEFAULT NULL,
  p_enforce_expected boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_order public.pharmacy_orders%ROWTYPE;
  v_from uuid;
  v_action text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;
  IF p_pharmacy_id IS NULL OR p_order_id IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid_request');
  END IF;

  IF NOT public.ff_actor_can_mutate_pharmacy_order(p_pharmacy_id, p_order_id) THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  IF p_to_profile_id IS NOT NULL
     AND NOT public.ff_profile_can_manage_pharmacy_orders(p_pharmacy_id, p_to_profile_id) THEN
    RETURN jsonb_build_object('status', 'invalid_assignee');
  END IF;

  SELECT *
  INTO v_order
  FROM public.pharmacy_orders
  WHERE id = p_order_id
    AND pharmacy_id = p_pharmacy_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF p_enforce_expected
     AND v_order.assigned_to IS DISTINCT FROM p_expected_assigned_to THEN
    RETURN jsonb_build_object(
      'status', 'conflict',
      'order_id', v_order.id,
      'assigned_to', v_order.assigned_to,
      'assigned_at', v_order.assigned_at,
      'assigned_by', v_order.assigned_by,
      'assignee_name', CASE
        WHEN v_order.assigned_to IS NULL THEN NULL
        ELSE public.ff_order_assignee_display_name(v_order.assigned_to)
      END
    );
  END IF;

  IF v_order.assigned_to IS NOT DISTINCT FROM p_to_profile_id THEN
    RETURN jsonb_build_object(
      'status', 'ok',
      'unchanged', true,
      'order_id', v_order.id,
      'assigned_to', v_order.assigned_to,
      'assigned_at', v_order.assigned_at,
      'assigned_by', v_order.assigned_by,
      'assignee_name', CASE
        WHEN v_order.assigned_to IS NULL THEN NULL
        ELSE public.ff_order_assignee_display_name(v_order.assigned_to)
      END
    );
  END IF;

  v_from := v_order.assigned_to;
  v_action := CASE WHEN p_to_profile_id IS NULL THEN 'unassign' ELSE 'assign' END;

  PERFORM pg_catalog.set_config('ff.order_assignment', '1', true);

  UPDATE public.pharmacy_orders
  SET
    assigned_to = p_to_profile_id,
    assigned_at = CASE WHEN p_to_profile_id IS NULL THEN NULL ELSE pg_catalog.now() END,
    assigned_by = CASE WHEN p_to_profile_id IS NULL THEN NULL ELSE v_uid END,
    updated_at = pg_catalog.now()
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  INSERT INTO public.pharmacy_order_assignment_events (
    pharmacy_id, order_id, action, from_profile_id, to_profile_id, actor_profile_id
  ) VALUES (
    p_pharmacy_id, v_order.id, v_action, v_from, p_to_profile_id, v_uid
  );

  RETURN jsonb_build_object(
    'status', 'ok',
    'unchanged', false,
    'order_id', v_order.id,
    'assigned_to', v_order.assigned_to,
    'assigned_at', v_order.assigned_at,
    'assigned_by', v_order.assigned_by,
    'assignee_name', CASE
      WHEN v_order.assigned_to IS NULL THEN NULL
      ELSE public.ff_order_assignee_display_name(v_order.assigned_to)
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ff_assign_pharmacy_order_v1(uuid, uuid, uuid, uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_assign_pharmacy_order_v1(uuid, uuid, uuid, uuid, boolean)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.ff_assign_pharmacy_order_v1(uuid, uuid, uuid, uuid, boolean) IS
  'Asigna el pedido al trabajador elegido por nombre, o lo deja sin asignar. El actor es la sesión autenticada.';

CREATE OR REPLACE FUNCTION public.ff_list_pharmacy_order_assignment_events_v1(
  p_pharmacy_id uuid,
  p_order_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;
  IF NOT (
    public.ff_has_platform_permission('platform.pharmacies.read')
    OR public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_is_active_member(p_pharmacy_id)
      AND public.ff_has_pharmacy_permission(p_pharmacy_id, 'orders.view')
    )
  ) THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.pharmacy_orders o
    WHERE o.id = p_order_id
      AND o.pharmacy_id = p_pharmacy_id
  ) THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  RETURN jsonb_build_object(
    'status', 'ok',
    'events', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', e.id,
        'action', e.action,
        'from_name', CASE
          WHEN e.from_profile_id IS NULL THEN NULL
          ELSE public.ff_order_assignee_display_name(e.from_profile_id)
        END,
        'to_name', CASE
          WHEN e.to_profile_id IS NULL THEN NULL
          ELSE public.ff_order_assignee_display_name(e.to_profile_id)
        END,
        'actor_name', public.ff_order_assignee_display_name(e.actor_profile_id),
        'created_at', e.created_at
      ) ORDER BY e.created_at DESC, e.id DESC)
      FROM public.pharmacy_order_assignment_events e
      WHERE e.pharmacy_id = p_pharmacy_id
        AND e.order_id = p_order_id
    ), '[]'::jsonb)
  );
END;
$$;
