-- =============================================================================
-- 151_kiosk_indicative_unit_price_v1.sql
-- Conserva el precio orientativo registrado al crear la línea del pedido.
-- La confirmación de valoración puede cambiar unit_price; este importe no se
-- sobrescribe. No registra cobros ni cambia el estado operativo del pedido.
-- =============================================================================

ALTER TABLE public.pharmacy_order_items
  ADD COLUMN IF NOT EXISTS indicative_unit_price numeric(12, 2);

COMMENT ON COLUMN public.pharmacy_order_items.indicative_unit_price IS
  'Precio orientativo original de la línea. NULL = sin precio al crear el pedido. No se actualiza al confirmar la valoración.';

-- Recuperar el orientativo de pedidos ya guardados.
-- Si la farmacia ya cambió el precio, el primer evento conserva el importe anterior.
UPDATE public.pharmacy_order_items i
SET indicative_unit_price = src.indicative
FROM (
  SELECT
    i2.id,
    COALESCE(
      (
        SELECT e.old_unit_price
        FROM public.pharmacy_order_line_price_events e
        WHERE e.item_id = i2.id
          AND e.old_unit_price IS NOT NULL
          AND e.old_unit_price > 0
        ORDER BY e.created_at ASC
        LIMIT 1
      ),
      CASE
        WHEN i2.unit_price > 0 THEN i2.unit_price
        ELSE NULL
      END
    ) AS indicative
  FROM public.pharmacy_order_items i2
  WHERE i2.indicative_unit_price IS NULL
) src
WHERE i.id = src.id
  AND src.indicative IS NOT NULL;

CREATE OR REPLACE FUNCTION public.ff_order_item_keep_indicative_price_v1()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.unit_price IS NOT NULL AND NEW.unit_price > 0 THEN
      NEW.indicative_unit_price := round(NEW.unit_price, 2);
    ELSE
      NEW.indicative_unit_price := NULL;
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE: el orientativo original no se pisa.
  -- Solo se admite rellenarlo una vez si todavía estaba vacío.
  IF OLD.indicative_unit_price IS NOT NULL THEN
    NEW.indicative_unit_price := OLD.indicative_unit_price;
  ELSIF NEW.indicative_unit_price IS NOT NULL AND NEW.indicative_unit_price > 0 THEN
    NEW.indicative_unit_price := round(NEW.indicative_unit_price, 2);
  ELSIF OLD.price_pending IS TRUE AND OLD.unit_price > 0 THEN
    NEW.indicative_unit_price := round(OLD.unit_price, 2);
  ELSE
    NEW.indicative_unit_price := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_order_item_keep_indicative_price
  ON public.pharmacy_order_items;
CREATE TRIGGER trg_order_item_keep_indicative_price
  BEFORE INSERT OR UPDATE ON public.pharmacy_order_items
  FOR EACH ROW
  EXECUTE FUNCTION public.ff_order_item_keep_indicative_price_v1();

COMMENT ON FUNCTION public.ff_order_item_keep_indicative_price_v1() IS
  '151: guarda el precio orientativo al insertar la línea y lo conserva al confirmar o corregir unit_price.';
