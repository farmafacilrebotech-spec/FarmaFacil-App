-- Reversión de 153. Ejecutar solo con autorización.
-- PRODUCCIÓN previa: authenticated tenía SELECT, sin UPDATE de tabla.
-- STAGING previa: authenticated y anon tenían UPDATE de tabla completo.

DROP TRIGGER IF EXISTS profiles_protect_authorized_update ON public.profiles;
DROP FUNCTION IF EXISTS public.ff_profiles_protect_authorized_update_v1();

REVOKE UPDATE ON TABLE public.profiles FROM PUBLIC;
REVOKE UPDATE ON TABLE public.profiles FROM anon;
REVOKE UPDATE ON TABLE public.profiles FROM authenticated;

-- Descomentar SOLO el bloque del entorno que se revierte.

-- PRODUCCIÓN: volver a denegar UPDATE de profiles a authenticated.
-- (no GRANT)

-- STAGING: restaurar el GRANT amplio previo, solo si se autoriza esa reversión.
-- GRANT UPDATE ON TABLE public.profiles TO anon;
-- GRANT UPDATE ON TABLE public.profiles TO authenticated;
