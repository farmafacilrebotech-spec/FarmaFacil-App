[assert-staging] OK: target=staging env=.env.staging.local
[assert-staging] OK: supabase project ref=dazfdcjscnpfvhcyjddt (≠ producción)
CREATE OR REPLACE FUNCTION public.ff_pharmacy_assistant_consults_enabled(p_pharmacy_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_ent record;
  v_settings public.pharmacy_assistant_settings%ROWTYPE;
  v_mode text;
  v_flag boolean;
BEGIN
  IF p_pharmacy_id IS NULL THEN
    RETURN false;
  END IF;

  IF NOT public.ff_pharmacy_has_module(p_pharmacy_id, 'assistant_ai') THEN
    RETURN false;
  END IF;

  SELECT pe.status, pe.config
  INTO v_ent
  FROM public.pharmacy_entitlements pe
  INNER JOIN public.modules m ON m.id = pe.module_id
  WHERE pe.pharmacy_id = p_pharmacy_id
    AND m.key = 'assistant_ai'
  LIMIT 1;

  IF NOT FOUND OR v_ent.status NOT IN ('trial', 'active') THEN
    RETURN false;
  END IF;

  v_mode := coalesce(v_ent.config->>'mode', 'off');
  IF v_mode IS DISTINCT FROM 'contracted' THEN
    RETURN false;
  END IF;

  SELECT * INTO v_settings
  FROM public.pharmacy_assistant_settings s
  WHERE s.pharmacy_id = p_pharmacy_id;

  v_flag := coalesce(
    (v_ent.config->>'pharmacist_consult_enabled')::boolean,
    coalesce(v_settings.pharmacist_consult_enabled, false)
  );

  RETURN v_flag IS TRUE;
END;
$function$

