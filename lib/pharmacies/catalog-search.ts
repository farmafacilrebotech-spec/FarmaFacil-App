/**
 * Búsqueda del catálogo profesional (servidor).
 * Nombre, SKU, CN, EAN, marca y categoría. Compatible con filtros y paginación.
 * El RPC 155 aplica además búsqueda sin tildes.
 */

export function normalizePharmacyCatalogSearchTerm(
  raw: string | null | undefined
): string {
  return (raw ?? '')
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
}

export function buildPharmacyCatalogSearchOrFilter(
  raw: string | null | undefined
): string | null {
  const escaped = (raw ?? '').trim().replace(/[%_,]/g, '');
  if (!escaped) return null;
  return [
    `name.ilike.%${escaped}%`,
    `sku.ilike.%${escaped}%`,
    `ean.ilike.%${escaped}%`,
    `national_code.ilike.%${escaped}%`,
    `brand.ilike.%${escaped}%`,
    `category.ilike.%${escaped}%`,
  ].join(',');
}
