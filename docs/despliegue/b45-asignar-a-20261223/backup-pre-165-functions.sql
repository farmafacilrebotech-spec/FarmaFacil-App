CREATE OR REPLACE FUNCTION public.ff_actor_can_mutate_pharmacy_order(p_pharmacy_id uuid, p_order_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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
$function$

CREATE OR REPLACE FUNCTION public.ff_claim_pharmacy_order_v1(p_pharmacy_id uuid, p_order_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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
$function$

CREATE OR REPLACE FUNCTION public.ff_handover_pharmacy_order_v1(p_pharmacy_id uuid, p_order_id uuid, p_to_profile_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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
$function$

CREATE OR REPLACE FUNCTION public.ff_order_assignee_display_name(p_profile_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT COALESCE(NULLIF(btrim(p.full_name), ''), 'Compañero')
  FROM public.profiles p
  WHERE p.id = p_profile_id;
$function$

CREATE OR REPLACE FUNCTION public.ff_reassign_pharmacy_order_v1(p_pharmacy_id uuid, p_order_id uuid, p_to_profile_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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
$function$

