// Límites del catálogo público QR (puro; sin dependencias de servidor).

/** Límite por defecto: exploración (sin búsqueda). */
export const PUBLIC_CATALOG_BROWSE_LIMIT = 60;
/** Límite por defecto: búsqueda en servidor. */
export const PUBLIC_CATALOG_SEARCH_LIMIT = 50;
/** Tope del RPC (mig. 126). */
export const PUBLIC_CATALOG_MAX_LIMIT = 100;

/** Límite efectivo (puro/testeable): por defecto 50 búsqueda / 60 exploración, tope 100. */
export function resolvePublicCatalogLimit(input: {
  query?: string | null;
  limit?: number | null;
}): number {
  const hasQuery = Boolean(input.query && input.query.trim());
  const base =
    typeof input.limit === 'number' && Number.isFinite(input.limit)
      ? Math.floor(input.limit)
      : hasQuery
        ? PUBLIC_CATALOG_SEARCH_LIMIT
        : PUBLIC_CATALOG_BROWSE_LIMIT;
  return Math.max(1, Math.min(base, PUBLIC_CATALOG_MAX_LIMIT));
}
