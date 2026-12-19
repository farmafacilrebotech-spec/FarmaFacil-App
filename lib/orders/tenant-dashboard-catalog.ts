/**
 * Contador del dashboard: catálogo efectivo del plan, no un recuento bruto
 * ni una resta fija de genéricos retirados.
 */

export type DashboardCatalogMode = 'generic' | 'own';

export function parseDashboardCatalogMode(
  value: unknown
): DashboardCatalogMode {
  return value === 'own' ? 'own' : 'generic';
}

/** Misma regla que ff_pharmacy_product_visible_in_active_catalog. */
export function isProductVisibleInEffectiveCatalog(
  source: string | null | undefined,
  catalogMode: DashboardCatalogMode
): boolean {
  const src = String(source ?? '');
  if (catalogMode === 'own') {
    return src === 'manual' || src === 'import' || src === 'demo';
  }
  return src === 'generic' || src === 'demo';
}

export function countEffectiveCatalogProducts(
  products: Array<{
    source?: string | null;
    isActive?: boolean | null;
    stock?: number | null;
  }>,
  catalogMode: DashboardCatalogMode
): { active: number; availableWithStock: number } {
  let active = 0;
  let availableWithStock = 0;
  for (const product of products) {
    if (product.isActive !== true) continue;
    if (!isProductVisibleInEffectiveCatalog(product.source, catalogMode)) {
      continue;
    }
    active += 1;
    if (typeof product.stock === 'number' && product.stock > 0) {
      availableWithStock += 1;
    }
  }
  return { active, availableWithStock };
}
