-- =============================================================================
-- 107_price_pending_closed_orders_corrective_v1.sql
-- Correctiva de seguridad sobre el backfill de 106 (STAGING primero).
--
-- Problema: 106 marcó price_pending=true en TODAS las líneas con unit_price=0,
-- incluidos pedidos ya entregados / cancelados / cobrados / devueltos. Eso
-- reinterpreta ceros históricos como «pendiente de valoración» y puede afectar
-- gates o la lectura pública sin cambiar importes.
--
-- Esta migración:
--   * Pone price_pending=false en líneas unit_price=0 de pedidos FINALIZADOS
--     (status delivered|cancelled OR payment paid|refunded|waived).
--   * NO modifica unit_price, line_total, total_amount, status ni payment_status.
--   * NO escribe eventos de auditoría de precio (no hubo valoración real).
--   * Es idempotente.
--
-- Producción: aplicar SOLO tras autorización, DESPUÉS de 106 (o junto a 106
-- corregida). Ver 107_STAGING_APPLY_NOTES.md.
-- =============================================================================

DO $fix$
DECLARE
  v_cleared integer := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'pharmacy_order_items'
      AND column_name = 'price_pending'
  ) THEN
    RAISE NOTICE '107: columna price_pending ausente — nada que corregir';
    RETURN;
  END IF;

  UPDATE public.pharmacy_order_items i
  SET price_pending = false
  FROM public.pharmacy_orders o
  WHERE i.order_id = o.id
    AND i.price_pending IS TRUE
    AND i.unit_price = 0
    AND (
      o.status IN ('delivered', 'cancelled')
      OR o.payment_status IN ('paid', 'refunded', 'waived')
    );

  GET DIAGNOSTICS v_cleared = ROW_COUNT;
  RAISE NOTICE '107: price_pending cleared on % closed/historical zero-price lines',
    v_cleared;
END
$fix$;

COMMENT ON COLUMN public.pharmacy_order_items.price_pending IS
  'true = sin valorar (pedido operativo abierto). false + unit_price=0 = gratis '
  'expreso O cero histórico en pedido finalizado (no pendiente de acción). '
  'Backfill abierto: 106 (corregida) / 107.';
