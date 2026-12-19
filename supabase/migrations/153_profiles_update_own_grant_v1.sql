-- =============================================================================
-- 153_profiles_update_own_grant_v1.sql
-- El cliente no podía guardar nombre, apellidos, teléfono ni consentimiento:
-- Postgres denegaba el UPDATE (42501) antes de RLS, o el GRANT era demasiado
-- amplio según el entorno.
--
-- Esta migración:
-- 1) retira UPDATE de tabla a PUBLIC, anon y authenticated;
-- 2) concede UPDATE solo de columnas autorizadas a authenticated;
-- 3) deja RLS profiles_update_own: cada usuario solo su propia fila;
-- 4) bloquea cambios de campos protegidos aunque el GRANT se amplíe después.
--
-- Columnas autorizadas: first_name, last_name, full_name, phone,
-- marketing_consent_at, privacy_accepted_at, last_pharmacy_id, updated_at.
--
-- No abre id, email, account_kind, is_active, locale, timezone, avatar_url
-- ni created_at. El email de acceso se cambia en Auth, con confirmación propia.
-- last_pharmacy_id sigue siendo preferencia: el trigger exige membresía active
-- y nunca autoriza por sí solo. Roles, farmacia y permisos viven en otras tablas.
--
-- El trigger de protección no aplica a postgres, service_role ni
-- supabase_auth_admin (RPCs DEFINER y sincronización Auth→profiles).
-- Aplicación autorizada primero en STAGING. Producción pendiente.
-- =============================================================================

REVOKE UPDATE ON TABLE public.profiles FROM PUBLIC;
REVOKE UPDATE ON TABLE public.profiles FROM anon;
REVOKE UPDATE ON TABLE public.profiles FROM authenticated;

GRANT UPDATE (
  first_name,
  last_name,
  full_name,
  phone,
  marketing_consent_at,
  privacy_accepted_at,
  last_pharmacy_id,
  updated_at
) ON TABLE public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.ff_profiles_protect_authorized_update_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.email IS DISTINCT FROM OLD.email
       OR NEW.account_kind IS DISTINCT FROM OLD.account_kind
       OR NEW.is_active IS DISTINCT FROM OLD.is_active
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.locale IS DISTINCT FROM OLD.locale
       OR NEW.timezone IS DISTINCT FROM OLD.timezone
       OR NEW.avatar_url IS DISTINCT FROM OLD.avatar_url THEN
      RAISE EXCEPTION 'No se pueden modificar campos protegidos del perfil'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ff_profiles_protect_authorized_update_v1() FROM PUBLIC;

DROP TRIGGER IF EXISTS profiles_protect_authorized_update ON public.profiles;
CREATE TRIGGER profiles_protect_authorized_update
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.ff_profiles_protect_authorized_update_v1();
