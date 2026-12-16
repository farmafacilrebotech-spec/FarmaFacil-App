-- 145: CON-08 — Finalizar consulta farmacia sin exigir mensaje adicional.
-- Conserva historial; reapertura sigue en ff_pharmacy_assistant_reopen_consult_v1.
-- Solo STAGING hasta validación. No altera contratos comerciales.

CREATE OR REPLACE FUNCTION public.ff_pharmacy_assistant_resolve_consult_v1(
  p_pharmacy_id uuid,
  p_consult_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.pharmacy_assistant_consultations%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthorized');
  END IF;

  IF NOT (
    public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_can_read_pharmacy_operational(p_pharmacy_id)
      AND public.ff_has_pharmacy_permission(p_pharmacy_id, 'assistant.consults.manage')
    )
  ) THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  SELECT * INTO v_row
  FROM public.pharmacy_assistant_consultations c
  WHERE c.id = p_consult_id
  FOR UPDATE;

  IF NOT FOUND OR v_row.pharmacy_id IS DISTINCT FROM p_pharmacy_id THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_row.status = 'resolved' THEN
    RETURN jsonb_build_object(
      'status', 'ok',
      'unchanged', true,
      'consult_status', 'resolved',
      'channel', v_row.channel
    );
  END IF;

  IF v_row.status = 'expired' THEN
    RETURN jsonb_build_object('status', 'expired');
  END IF;

  -- Finalizar es acción independiente de «Enviar mensaje».
  -- No se exige un mensaje nuevo ni historial de réplica del farmacéutico.
  UPDATE public.pharmacy_assistant_consultations
  SET
    status = 'resolved',
    resolved_at = pg_catalog.now(),
    resolved_by = v_uid,
    updated_at = pg_catalog.now(),
    pharmacy_last_read_at = pg_catalog.now()
  WHERE id = v_row.id;

  RETURN jsonb_build_object(
    'status', 'ok',
    'unchanged', false,
    'consult_status', 'resolved',
    'channel', v_row.channel
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ff_pharmacy_assistant_resolve_consult_v1(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_pharmacy_assistant_resolve_consult_v1(uuid, uuid)
  TO authenticated, service_role;
