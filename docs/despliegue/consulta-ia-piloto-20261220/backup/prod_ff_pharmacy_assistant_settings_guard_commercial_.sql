[prod-psql] OK: target=production ref=gsnohwsvjxpjfcsstnfd
CREATE OR REPLACE FUNCTION public.ff_pharmacy_assistant_settings_guard_commercial_()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.pharmacist_consult_enabled IS DISTINCT FROM false
       AND NOT public.ff_has_platform_permission('platform.entitlements.manage') THEN
      NEW.pharmacist_consult_enabled := false;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.pharmacist_consult_enabled IS DISTINCT FROM OLD.pharmacist_consult_enabled
       AND NOT public.ff_has_platform_permission('platform.entitlements.manage') THEN
      RAISE EXCEPTION USING ERRCODE = '42501',
        MESSAGE = 'Solo FarmaFácil puede activar o desactivar las consultas al farmacéutico.';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$function$

