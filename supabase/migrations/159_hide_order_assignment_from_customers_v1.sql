-- =============================================================================
-- 159_hide_order_assignment_from_customers_v1.sql
-- B45: el cliente no puede leer responsable, hora ni autor de la asignación.
-- El panel de farmacia obtiene esos datos por RPC SECURITY DEFINER.
-- =============================================================================

REVOKE SELECT ON TABLE public.pharmacy_orders FROM authenticated;
REVOKE SELECT (
  assigned_to,
  assigned_at,
  assigned_by
) ON TABLE public.pharmacy_orders FROM PUBLIC, anon, authenticated;

GRANT SELECT (
  id,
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
  created_by_profile_id,
  status_changed_at,
  status_changed_by,
  payment_changed_at,
  payment_changed_by,
  created_at,
  updated_at,
  customer_name,
  customer_phone,
  privacy_accepted_at,
  customer_note,
  amount_confirmed_at,
  amount_confirmed_by,
  lines_valued_at,
  lines_valued_by,
  customer_accepted_at,
  customer_accepted_by,
  quote_legacy_total_only,
  quote_version,
  quote_expires_at,
  customer_rejected_at,
  customer_profile_id,
  origin_surface,
  origin_device_class
) ON TABLE public.pharmacy_orders TO authenticated;

GRANT SELECT ON TABLE public.pharmacy_orders TO service_role;

COMMENT ON COLUMN public.pharmacy_orders.assigned_to IS
  'Responsable interno actual. Solo panel farmacia vía RPC; el cliente no tiene SELECT.';
