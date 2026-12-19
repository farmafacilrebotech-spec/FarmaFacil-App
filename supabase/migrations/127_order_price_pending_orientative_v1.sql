-- =============================================================================
-- 127_order_price_pending_orientative_v1.sql
-- P0 (STAGING) — coherencia de precios orientativos vs confirmados.
--
-- Problema: al crear un pedido QR/kiosko se copia el PVP de catálogo en
-- unit_price. El trigger 106 ponía price_pending=false si unit_price>0, aunque
-- availability_status siguiera 'pending'. Efecto:
--   * /o mostraba importes como definitivos
--   * el panel no precargaba borradores (solo si available) → 0,00 y Confirmar
--     deshabilitado
--
-- Regla:
--   * availability = pending  → price_pending = true  (unit_price puede ser
--     sugerencia/estimado de catálogo)
--   * availability = available → price_pending = false (confirmado; 0 = gratis)
--   * availability = unavailable → price_pending = false
--
-- NO borra pedidos ni históricos. NO toca CIMA/Cartera/producción.
-- Abortar si app.ff_environment = 'production'.
-- =============================================================================

DO $guard$
BEGIN
  IF lower(COALESCE(current_setting('app.ff_environment', true), '')) = 'production' THEN
    RAISE EXCEPTION '127: migración solo para STAGING (app.ff_environment=production).';
  END IF;
END
$guard$;

CREATE OR REPLACE FUNCTION public.ff_order_item_sync_price_pending_v1()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.availability_status = 'unavailable' THEN
    NEW.price_pending := false;
  ELSIF NEW.availability_status = 'available' THEN
    -- Valoración/confirmación de farmacia: 0 € = gratis expreso.
    NEW.price_pending := false;
  ELSE
    -- pending u otro: el PVP de catálogo es orientativo hasta confirmar.
    NEW.price_pending := true;
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.ff_order_item_sync_price_pending_v1() IS
  '127: price_pending=false solo si available/unavailable; pending conserva estimado (unit_price orientativo).';

-- Backfill: pedidos abiertos aún sin valorar con PVP copiado y price_pending=false.
DO $backfill$
DECLARE
  v_count integer;
BEGIN
  UPDATE public.pharmacy_order_items i
  SET price_pending = true
  FROM public.pharmacy_orders o
  WHERE i.order_id = o.id
    AND i.availability_status = 'pending'
    AND i.price_pending IS DISTINCT FROM true
    AND o.lines_valued_at IS NULL
    AND o.status IN ('request_pending', 'pending_payment', 'preparing', 'ready')
    AND o.status IS DISTINCT FROM 'cancelled'
    AND o.status IS DISTINCT FROM 'delivered';

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RAISE NOTICE '127: % línea(s) abiertas marcadas price_pending=true (orientativo).', v_count;
END
$backfill$;
