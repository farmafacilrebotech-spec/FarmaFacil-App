[prod-psql] OK: target=production ref=gsnohwsvjxpjfcsstnfd
CREATE OR REPLACE FUNCTION public.ff_assistant_effective_mode_v1(p_pharmacy_id uuid, p_status text, p_ends_at timestamp with time zone, p_config jsonb)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_mode text := coalesce(nullif(p_config->>'mode', ''), 'demo');
BEGIN
  IF v_mode = 'contracted' AND p_status = 'active' THEN
    RETURN 'contracted';
  END IF;

  IF p_status = 'trial'
     AND (p_ends_at IS NULL OR p_ends_at > now())
     AND EXISTS (
       SELECT 1
       FROM public.pharmacy_commercial_trials t
       WHERE t.pharmacy_id = p_pharmacy_id
         AND t.trial_plan_sku = 'ai_personalized'
         AND t.status = ANY (ARRAY['active', 'extended'])
         AND (t.ends_at IS NULL OR t.ends_at > now())
     ) THEN
    RETURN 'trial_personalized';
  END IF;

  RETURN 'demo';
END;
$function$

