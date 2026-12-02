-- =============================================================================
-- 125 — Índice (pharmacy_id, name) para ORDER BY name en listados paginados
-- Evidencia EXPLAIN (Fase7, 2101 filas): Seq Scan + top-N heapsort ~2.6 ms.
-- El índice existente es (pharmacy_id, lower(name)) y NO sirve para ORDER BY name.
-- Se crea índice adicional; no se elimina ninguno.
-- Autorizado STAGING 02/12/2026 (cierre rendimiento).
-- =============================================================================

CREATE INDEX IF NOT EXISTS pharmacy_products_pharmacy_name_sort_idx
  ON public.pharmacy_products (pharmacy_id, name);

COMMENT ON INDEX public.pharmacy_products_pharmacy_name_sort_idx IS
  'Listados/paginación ORDER BY name por farmacia (perf 02/12/2026).';
