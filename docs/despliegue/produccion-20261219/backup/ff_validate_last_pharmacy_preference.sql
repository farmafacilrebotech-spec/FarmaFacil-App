CREATE OR REPLACE FUNCTION public.ff_validate_last_pharmacy_preference()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF NEW.last_pharmacy_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF public.ff_has_platform_permission('platform.pharmacies.read')
     OR public.ff_has_platform_permission('platform.support.enter_pharmacy_context') THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.pharmacy_memberships m
    WHERE m.pharmacy_id = NEW.last_pharmacy_id
      AND m.profile_id = NEW.id
      AND m.status = 'active'
  ) THEN
    RAISE EXCEPTION 'last_pharmacy_id inválido: requiere membresía active o permiso de plataforma';
  END IF;

  RETURN NEW;
END;
$function$

