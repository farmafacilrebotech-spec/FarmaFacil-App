CREATE OR REPLACE FUNCTION public.ff_sync_pharmacy_assistant_consult_flag_v1(p_pharmacy_id uuid, p_enabled boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_module_id uuid;
BEGIN
  IF p_pharmacy_id IS NULL THEN
    RETURN;
  END IF;

  SELECT m.id INTO v_module_id
  FROM public.modules m
  WHERE m.key = 'assistant_ai'
  LIMIT 1;

  IF v_module_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.pharmacy_entitlements pe
  SET
    config = coalesce(pe.config, '{}'::jsonb) || jsonb_build_object(
      'pharmacist_consult_enabled', coalesce(p_enabled, false)
    ),
    updated_at = now()
  WHERE pe.pharmacy_id = p_pharmacy_id
    AND pe.module_id = v_module_id;

  INSERT INTO public.pharmacy_assistant_settings (pharmacy_id)
  VALUES (p_pharmacy_id)
  ON CONFLICT (pharmacy_id) DO NOTHING;

  UPDATE public.pharmacy_assistant_settings s
  SET
    pharmacist_consult_enabled = coalesce(p_enabled, false),
    updated_at = now()
  WHERE s.pharmacy_id = p_pharmacy_id;
END;
$function$

