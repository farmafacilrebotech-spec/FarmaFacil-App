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

CREATE OR REPLACE FUNCTION public.ff_pharmacy_orders_assignment_guard_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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
$function$

CREATE OR REPLACE FUNCTION public.ff_pharmacy_order_items_assignment_guard_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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
$function$

CHECK ((action = ANY (ARRAY['claim'::text, 'handover'::text, 'reassign'::text])))
