-- =============================================================================
-- 159_staff_orders_manage_and_assignment_v1.sql
-- P05: el Empleado (STAFF) gestiona pedidos igual que el Farmacéutico.
-- B45: «Me encargo», relevo, reasignación supervisada e historial.
--
-- Conserva restricciones STAFF: stock, precios de catálogo, usuarios, kioskos
-- y configuración. No expone datos internos al cliente.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) P05: STAFF obtiene orders.manage. Usuarios existentes heredan por rol.
-- -----------------------------------------------------------------------------
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.key = 'STAFF'
  AND p.key = 'orders.manage'
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2) Asignación en el pedido
-- -----------------------------------------------------------------------------
ALTER TABLE public.pharmacy_orders
  ADD COLUMN IF NOT EXISTS assigned_to uuid
    REFERENCES public.profiles (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assigned_at timestamptz,
  ADD COLUMN IF NOT EXISTS assigned_by uuid
    REFERENCES public.profiles (id) ON DELETE SET NULL;

COMMENT ON COLUMN public.pharmacy_orders.assigned_to IS
  'Responsable interno actual. Solo panel farmacia; no se expone al cliente.';
COMMENT ON COLUMN public.pharmacy_orders.assigned_at IS
  'Momento de la asignación vigente.';
COMMENT ON COLUMN public.pharmacy_orders.assigned_by IS
  'Quién dejó la asignación vigente (claim, relevo o reasignación).';

CREATE INDEX IF NOT EXISTS pharmacy_orders_assigned_to_idx
  ON public.pharmacy_orders (pharmacy_id, assigned_to)
  WHERE assigned_to IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.pharmacy_order_assignment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL
    REFERENCES public.pharmacies (id) ON DELETE CASCADE,
  order_id uuid NOT NULL
    REFERENCES public.pharmacy_orders (id) ON DELETE CASCADE,
  action text NOT NULL,
  from_profile_id uuid
    REFERENCES public.profiles (id) ON DELETE SET NULL,
  to_profile_id uuid
    REFERENCES public.profiles (id) ON DELETE SET NULL,
  actor_profile_id uuid NOT NULL
    REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT pharmacy_order_assignment_events_action_chk
    CHECK (action IN ('claim', 'handover', 'reassign'))
);

COMMENT ON TABLE public.pharmacy_order_assignment_events IS
  'Historial interno de Me encargo, relevo y reasignación. Invisible para el cliente.';

CREATE INDEX IF NOT EXISTS pharmacy_order_assignment_events_order_idx
  ON public.pharmacy_order_assignment_events (order_id, created_at DESC);

ALTER TABLE public.pharmacy_order_assignment_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pharmacy_order_assignment_events_select
  ON public.pharmacy_order_assignment_events;
CREATE POLICY pharmacy_order_assignment_events_select
  ON public.pharmacy_order_assignment_events
  FOR SELECT TO authenticated
  USING (
    public.ff_has_platform_permission('platform.pharmacies.read')
    OR public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_can_read_pharmacy_operational(pharmacy_id)
      AND public.ff_has_pharmacy_permission(pharmacy_id, 'orders.view')
    )
  );

GRANT SELECT ON TABLE public.pharmacy_order_assignment_events TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.pharmacy_order_assignment_events
  FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3) Helpers de supervisión y mutación
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_pharmacy_membership_role_key(
  p_pharmacy_id uuid
)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT r.key
  FROM public.pharmacy_memberships m
  INNER JOIN public.roles r ON r.id = m.role_id
  WHERE m.pharmacy_id = p_pharmacy_id
    AND m.profile_id = (SELECT auth.uid())
    AND m.status = 'active'
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.ff_can_supervise_pharmacy_orders(
  p_pharmacy_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT
    public.ff_has_platform_permission('platform.pharmacies.write')
    OR public.ff_pharmacy_membership_role_key(p_pharmacy_id) IN (
      'PHARMACY_OWNER',
      'PHARMACY_ADMIN',
      'PHARMACIST'
    );
$$;

CREATE OR REPLACE FUNCTION public.ff_profile_can_manage_pharmacy_orders(
  p_pharmacy_id uuid,
  p_profile_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.pharmacy_memberships m
    INNER JOIN public.role_permissions rp ON rp.role_id = m.role_id
    INNER JOIN public.permissions p ON p.id = rp.permission_id
    WHERE m.pharmacy_id = p_pharmacy_id
      AND m.profile_id = p_profile_id
      AND m.status = 'active'
      AND p.key = 'orders.manage'
  );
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
  v_assigned uuid;
BEGIN
  IF v_uid IS NULL OR p_pharmacy_id IS NULL OR p_order_id IS NULL THEN
    RETURN false;
  END IF;

  IF public.ff_has_platform_permission('platform.pharmacies.write') THEN
    RETURN true;
  END IF;

  IF NOT (
    public.ff_is_active_member(p_pharmacy_id)
    AND public.ff_pharmacy_is_operable(p_pharmacy_id)
    AND public.ff_has_pharmacy_permission(p_pharmacy_id, 'orders.manage')
  ) THEN
    RETURN false;
  END IF;

  SELECT o.assigned_to
  INTO v_assigned
  FROM public.pharmacy_orders o
  WHERE o.id = p_order_id
    AND o.pharmacy_id = p_pharmacy_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_assigned IS NULL OR v_assigned = v_uid THEN
    RETURN true;
  END IF;

  RETURN public.ff_can_supervise_pharmacy_orders(p_pharmacy_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.ff_order_assignee_display_name(
  p_profile_id uuid
)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT COALESCE(NULLIF(btrim(p.full_name), ''), 'Compañero')
  FROM public.profiles p
  WHERE p.id = p_profile_id;
$$;

REVOKE ALL ON FUNCTION public.ff_pharmacy_membership_role_key(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ff_can_supervise_pharmacy_orders(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ff_profile_can_manage_pharmacy_orders(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ff_actor_can_mutate_pharmacy_order(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ff_order_assignee_display_name(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.ff_pharmacy_membership_role_key(uuid)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ff_can_supervise_pharmacy_orders(uuid)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ff_profile_can_manage_pharmacy_orders(uuid, uuid)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ff_actor_can_mutate_pharmacy_order(uuid, uuid)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ff_order_assignee_display_name(uuid)
  TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4) Guardas: solo RPCs de asignación cambian assigned_*; mutación staff
--    de un pedido asignado queda en responsable o supervisión.
-- -----------------------------------------------------------------------------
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
      RAISE EXCEPTION 'La asignación del pedido solo puede cambiarse con Me encargo, relevo o reasignación.'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.assigned_to IS NULL THEN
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

  -- RPCs de cliente/kiosko conservan auth.uid() del actor. Sin uid (migraciones)
  -- no se bloquea para no romper mantenimiento.
  IF v_uid IS NULL THEN
    RETURN NEW;
  END IF;

  IF public.ff_actor_can_mutate_pharmacy_order(OLD.pharmacy_id, OLD.id) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Este pedido está asignado a otra persona.'
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS pharmacy_orders_assignment_guard
  ON public.pharmacy_orders;
CREATE TRIGGER pharmacy_orders_assignment_guard
  BEFORE UPDATE ON public.pharmacy_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.ff_pharmacy_orders_assignment_guard_v1();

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
  v_assigned uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_order_id := OLD.order_id;
    v_pharmacy_id := OLD.pharmacy_id;
  ELSE
    v_order_id := NEW.order_id;
    v_pharmacy_id := NEW.pharmacy_id;
  END IF;

  SELECT o.assigned_to
  INTO v_assigned
  FROM public.pharmacy_orders o
  WHERE o.id = v_order_id
    AND o.pharmacy_id = v_pharmacy_id;

  IF v_assigned IS NULL OR v_uid IS NULL THEN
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

  RAISE EXCEPTION 'Este pedido está asignado a otra persona.'
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS pharmacy_order_items_assignment_guard
  ON public.pharmacy_order_items;
CREATE TRIGGER pharmacy_order_items_assignment_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.pharmacy_order_items
  FOR EACH ROW
  EXECUTE FUNCTION public.ff_pharmacy_order_items_assignment_guard_v1();

-- -----------------------------------------------------------------------------
-- 5) RPCs de asignación
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ff_claim_pharmacy_order_v1(
  p_pharmacy_id uuid,
  p_order_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_order public.pharmacy_orders%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;
  IF p_pharmacy_id IS NULL OR p_order_id IS NULL THEN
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
    AND pharmacy_id = p_pharmacy_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_order.assigned_to IS NOT NULL THEN
    IF v_order.assigned_to = v_uid THEN
      RETURN jsonb_build_object(
        'status', 'ok',
        'unchanged', true,
        'order_id', v_order.id,
        'assigned_to', v_order.assigned_to,
        'assigned_at', v_order.assigned_at
      );
    END IF;
    RETURN jsonb_build_object(
      'status', 'already_assigned',
      'assigned_to', v_order.assigned_to,
      'assigned_at', v_order.assigned_at,
      'assignee_name', public.ff_order_assignee_display_name(v_order.assigned_to)
    );
  END IF;

  PERFORM pg_catalog.set_config('ff.order_assignment', '1', true);

  UPDATE public.pharmacy_orders
  SET
    assigned_to = v_uid,
    assigned_at = pg_catalog.now(),
    assigned_by = v_uid,
    updated_at = pg_catalog.now()
  WHERE id = v_order.id
    AND pharmacy_id = p_pharmacy_id
    AND assigned_to IS NULL
  RETURNING * INTO v_order;

  IF NOT FOUND THEN
    SELECT *
    INTO v_order
    FROM public.pharmacy_orders
    WHERE id = p_order_id
      AND pharmacy_id = p_pharmacy_id;
    RETURN jsonb_build_object(
      'status', 'already_assigned',
      'assigned_to', v_order.assigned_to,
      'assigned_at', v_order.assigned_at,
      'assignee_name', public.ff_order_assignee_display_name(v_order.assigned_to)
    );
  END IF;

  INSERT INTO public.pharmacy_order_assignment_events (
    pharmacy_id, order_id, action, from_profile_id, to_profile_id, actor_profile_id
  ) VALUES (
    p_pharmacy_id, v_order.id, 'claim', NULL, v_uid, v_uid
  );

  RETURN jsonb_build_object(
    'status', 'ok',
    'unchanged', false,
    'order_id', v_order.id,
    'assigned_to', v_order.assigned_to,
    'assigned_at', v_order.assigned_at,
    'assignee_name', public.ff_order_assignee_display_name(v_uid)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.ff_handover_pharmacy_order_v1(
  p_pharmacy_id uuid,
  p_order_id uuid,
  p_to_profile_id uuid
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
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;
  IF p_pharmacy_id IS NULL OR p_order_id IS NULL OR p_to_profile_id IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid_request');
  END IF;
  IF p_to_profile_id = v_uid THEN
    RETURN jsonb_build_object('status', 'invalid_request');
  END IF;

  IF NOT (
    public.ff_is_active_member(p_pharmacy_id)
    AND public.ff_pharmacy_is_operable(p_pharmacy_id)
    AND public.ff_has_pharmacy_permission(p_pharmacy_id, 'orders.manage')
  ) THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  IF NOT public.ff_profile_can_manage_pharmacy_orders(p_pharmacy_id, p_to_profile_id) THEN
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

  IF v_order.assigned_to IS DISTINCT FROM v_uid THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  v_from := v_order.assigned_to;
  PERFORM pg_catalog.set_config('ff.order_assignment', '1', true);

  UPDATE public.pharmacy_orders
  SET
    assigned_to = p_to_profile_id,
    assigned_at = pg_catalog.now(),
    assigned_by = v_uid,
    updated_at = pg_catalog.now()
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  INSERT INTO public.pharmacy_order_assignment_events (
    pharmacy_id, order_id, action, from_profile_id, to_profile_id, actor_profile_id
  ) VALUES (
    p_pharmacy_id, v_order.id, 'handover', v_from, p_to_profile_id, v_uid
  );

  RETURN jsonb_build_object(
    'status', 'ok',
    'order_id', v_order.id,
    'assigned_to', v_order.assigned_to,
    'assigned_at', v_order.assigned_at,
    'assignee_name', public.ff_order_assignee_display_name(p_to_profile_id)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.ff_reassign_pharmacy_order_v1(
  p_pharmacy_id uuid,
  p_order_id uuid,
  p_to_profile_id uuid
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
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;
  IF p_pharmacy_id IS NULL OR p_order_id IS NULL OR p_to_profile_id IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid_request');
  END IF;

  IF NOT public.ff_can_supervise_pharmacy_orders(p_pharmacy_id) THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  IF NOT (
    public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_is_active_member(p_pharmacy_id)
      AND public.ff_pharmacy_is_operable(p_pharmacy_id)
    )
  ) THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  IF NOT public.ff_profile_can_manage_pharmacy_orders(p_pharmacy_id, p_to_profile_id) THEN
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

  IF v_order.assigned_to IS NOT DISTINCT FROM p_to_profile_id THEN
    RETURN jsonb_build_object(
      'status', 'ok',
      'unchanged', true,
      'order_id', v_order.id,
      'assigned_to', v_order.assigned_to,
      'assigned_at', v_order.assigned_at
    );
  END IF;

  v_from := v_order.assigned_to;
  PERFORM pg_catalog.set_config('ff.order_assignment', '1', true);

  UPDATE public.pharmacy_orders
  SET
    assigned_to = p_to_profile_id,
    assigned_at = pg_catalog.now(),
    assigned_by = v_uid,
    updated_at = pg_catalog.now()
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  INSERT INTO public.pharmacy_order_assignment_events (
    pharmacy_id, order_id, action, from_profile_id, to_profile_id, actor_profile_id
  ) VALUES (
    p_pharmacy_id, v_order.id, 'reassign', v_from, p_to_profile_id, v_uid
  );

  RETURN jsonb_build_object(
    'status', 'ok',
    'unchanged', false,
    'order_id', v_order.id,
    'assigned_to', v_order.assigned_to,
    'assigned_at', v_order.assigned_at,
    'assignee_name', public.ff_order_assignee_display_name(p_to_profile_id)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.ff_list_pharmacy_order_assignments_v1(
  p_pharmacy_id uuid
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

  RETURN jsonb_build_object(
    'status', 'ok',
    'assignments', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'order_id', o.id,
        'assigned_to', o.assigned_to,
        'assigned_at', o.assigned_at,
        'assigned_by', o.assigned_by,
        'assignee_name', public.ff_order_assignee_display_name(o.assigned_to)
      ))
      FROM public.pharmacy_orders o
      WHERE o.pharmacy_id = p_pharmacy_id
        AND o.assigned_to IS NOT NULL
    ), '[]'::jsonb),
    'members', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'profile_id', m.profile_id,
        'display_name', public.ff_order_assignee_display_name(m.profile_id),
        'role_key', r.key
      ) ORDER BY public.ff_order_assignee_display_name(m.profile_id))
      FROM public.pharmacy_memberships m
      INNER JOIN public.roles r ON r.id = m.role_id
      WHERE m.pharmacy_id = p_pharmacy_id
        AND m.status = 'active'
        AND public.ff_profile_can_manage_pharmacy_orders(p_pharmacy_id, m.profile_id)
    ), '[]'::jsonb)
  );
END;
$$;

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
      ) ORDER BY e.created_at DESC)
      FROM public.pharmacy_order_assignment_events e
      WHERE e.pharmacy_id = p_pharmacy_id
        AND e.order_id = p_order_id
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ff_claim_pharmacy_order_v1(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ff_handover_pharmacy_order_v1(uuid, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ff_reassign_pharmacy_order_v1(uuid, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ff_list_pharmacy_order_assignments_v1(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ff_list_pharmacy_order_assignment_events_v1(uuid, uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.ff_claim_pharmacy_order_v1(uuid, uuid)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ff_handover_pharmacy_order_v1(uuid, uuid, uuid)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ff_reassign_pharmacy_order_v1(uuid, uuid, uuid)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ff_list_pharmacy_order_assignments_v1(uuid)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ff_list_pharmacy_order_assignment_events_v1(uuid, uuid)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.ff_claim_pharmacy_order_v1(uuid, uuid) IS
  'Asignación exclusiva y atómica de un pedido sin responsable. Requiere orders.manage.';
COMMENT ON FUNCTION public.ff_handover_pharmacy_order_v1(uuid, uuid, uuid) IS
  'Relevo: solo el responsable vigente puede pasar el pedido a otro miembro con orders.manage.';
COMMENT ON FUNCTION public.ff_reassign_pharmacy_order_v1(uuid, uuid, uuid) IS
  'Reasignación supervisada por Owner, Admin, Farmacéutico o plataforma.';
