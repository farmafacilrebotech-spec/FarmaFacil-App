-- =============================================================================
-- 140_pharmacy_products_on_request_availability_v1.sql
-- Stock físico independiente de visibilidad comercial.
--
-- Añade availability_status = 'on_request' («Disponible bajo pedido») para
-- distinguir stock cero informado de stock desconocido
-- (confirm_with_pharmacy = «Consultar disponibilidad»).
--
-- NO toca Maestro, CIMA, tarifas ni APK.
-- NO aplica is_active automáticamente por stock.
-- Solo STAGING salvo autorización expresa de Pilar para producción.
-- =============================================================================

ALTER TABLE public.pharmacy_products
  DROP CONSTRAINT IF EXISTS pharmacy_products_availability_status_chk;

ALTER TABLE public.pharmacy_products
  ADD CONSTRAINT pharmacy_products_availability_status_chk
  CHECK (
    availability_status = ANY (
      ARRAY[
        'confirm_with_pharmacy',
        'available',
        'on_request',
        'unavailable'
      ]
    )
  );

COMMENT ON COLUMN public.pharmacy_products.availability_status IS
  'available=En stock; on_request=Disponible bajo pedido (stock informado 0); '
  'confirm_with_pharmacy=Consultar disponibilidad (stock no informado); '
  'unavailable=oculto a solicitud (decisión manual). Independiente de is_active.';

CREATE OR REPLACE FUNCTION public.ff_resolve_product_availability_from_stock(
  p_stock_provided boolean,
  p_stock numeric
) RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN NOT COALESCE(p_stock_provided, false) OR p_stock IS NULL
      THEN 'confirm_with_pharmacy'
    WHEN p_stock > 0 THEN 'available'
    ELSE 'on_request'
  END;
$$;

COMMENT ON FUNCTION public.ff_resolve_product_availability_from_stock(boolean, numeric) IS
  '140: etiqueta comercial desde stock informado. No devuelve unavailable.';

-- No backfill masivo: el histórico con stock=0 + available se interpreta en
-- UI como «En stock» hasta reimportación o edición. Las nuevas importaciones
-- escriben on_request / confirm_with_pharmacy según stockProvided.
