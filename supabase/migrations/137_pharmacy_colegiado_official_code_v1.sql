-- =============================================================================
-- 137_pharmacy_colegiado_official_code_v1.sql
-- Colegiado del titular + código oficial de oficina (opcionales).
-- Distintos de id interno, publicId, pairing kiosko y QR.
-- STAGING only. No condicionan alta neutra / piloto / contratación.
-- Los RPC de alta no se reescriben: la app puede guardar estos campos
-- en el alta (UPDATE post-create) o en General (SuperAdmin).
-- =============================================================================

DO $guard$
BEGIN
  IF lower(COALESCE(current_setting('app.ff_environment', true), '')) = 'production' THEN
    RAISE EXCEPTION '137: migración solo para STAGING (app.ff_environment=production).';
  END IF;
END
$guard$;

ALTER TABLE public.pharmacies
  ADD COLUMN IF NOT EXISTS titular_colegiado text,
  ADD COLUMN IF NOT EXISTS official_pharmacy_code text;

COMMENT ON COLUMN public.pharmacies.titular_colegiado IS
  '137: nº colegiado/a del farmacéutico titular. Opcional. No es NIF ni id interno.';
COMMENT ON COLUMN public.pharmacies.official_pharmacy_code IS
  '137: código oficial identificativo de la oficina de farmacia. Opcional. Distinto de id, publicId, pairing kiosko y QR.';
