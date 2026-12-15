/**
 * Mapeo verificado: categorías del catálogo maestro (8) → iconos SVG
 * en public/images/catalog-proposal/categories/.
 *
 * Hay 8 iconos de categoría (no 12). Los 12 de formats/ son envases
 * ilustrativos y NO se usan como categorías.
 *
 * Taxonomía 26: ver resolveCatalogCategoryIcon en taxonomy.ts.
 */

import {
  listCommercialCategories,
  resolveCategoryLabel,
} from './taxonomy.ts';

export const MASTER_CATALOG_CATEGORY_COUNT = 8;

/** Cubo para productos sin categoría comercial FarmaFácil validada. */
export const PUBLIC_CATALOG_OTROS_LABEL = 'Otros';

export type MasterCategoryIcon = {
  /** Nombre exacto en _validated_master.json / pharmacy_products.category */
  categoryName: string;
  /** Ruta pública del SVG corporativo */
  iconSrc: string;
  /** Clave estable para tests / data-attrs */
  slug: string;
};

/**
 * Correspondencias 1:1 con las 8 categorías del maestro FarmaFácil.
 * No inventar categorías adicionales.
 */
export const MASTER_CATEGORY_ICONS: readonly MasterCategoryIcon[] = [
  {
    categoryName: 'Bebé y maternidad',
    slug: 'bebe-maternidad',
    iconSrc: '/images/catalog-proposal/categories/bebe-maternidad.svg',
  },
  {
    categoryName: 'Bienestar y cuidado estacional',
    slug: 'bienestar-estacional',
    iconSrc: '/images/catalog-proposal/categories/bienestar-estacional.svg',
  },
  {
    categoryName: 'Cuidado capilar',
    slug: 'cuidado-capilar',
    iconSrc: '/images/catalog-proposal/categories/cuidado-capilar.svg',
  },
  {
    categoryName: 'Cuidado corporal e higiene',
    slug: 'cuidado-corporal',
    iconSrc: '/images/catalog-proposal/categories/cuidado-corporal.svg',
  },
  {
    categoryName: 'Cuidado facial',
    slug: 'cuidado-facial',
    iconSrc: '/images/catalog-proposal/categories/cuidado-facial.svg',
  },
  {
    categoryName: 'Higiene bucodental',
    slug: 'higiene-bucodental',
    iconSrc: '/images/catalog-proposal/categories/higiene-bucodental.svg',
  },
  {
    categoryName: 'Primeros auxilios y cuidado en casa',
    slug: 'primeros-auxilios',
    iconSrc: '/images/catalog-proposal/categories/primeros-auxilios.svg',
  },
  {
    categoryName: 'Protección solar',
    slug: 'proteccion-solar',
    iconSrc: '/images/catalog-proposal/categories/proteccion-solar.svg',
  },
] as const;

const byName = new Map(
  MASTER_CATEGORY_ICONS.map((row) => [row.categoryName.toLowerCase(), row])
);

export function resolveMasterCategoryIcon(
  categoryName: string | null | undefined
): MasterCategoryIcon | null {
  if (!categoryName?.trim()) return null;
  return byName.get(categoryName.trim().toLowerCase()) ?? null;
}

/**
 * Resuelve la etiqueta comercial FarmaFácil de un producto público.
 * Marcas, familias de origen u OTROS crudos → null (cubo «Otros»).
 */
export function resolvePublicCatalogCategoryLabel(
  category: string | null | undefined
): string | null {
  const resolved = resolveCategoryLabel(category);
  if (!resolved || !resolved.isCommercial) return null;
  return resolved.name;
}

/**
 * Chips del catálogo público QR/PWA.
 * - Solo taxonomía comercial validada (legacy 8 → 26).
 * - «Otros» al final si hay productos sin categoría comercial.
 * - Si no hay ninguna comercial aplicable → [] (no mostrar filtro redundante).
 * - Incluye «Todas» como primer chip cuando hay comerciales.
 */
export function listPublicCatalogCategoryChips(
  items: readonly { category: string | null }[]
): string[] {
  const commercialPresent = new Set<string>();
  let hasOtros = false;
  for (const item of items) {
    const label = resolvePublicCatalogCategoryLabel(item.category);
    if (label) commercialPresent.add(label);
    else hasOtros = true;
  }
  if (commercialPresent.size === 0) {
    // Sin categorías comerciales: no mostrar solo «Otros» / filtro vacío.
    return [];
  }
  const ordered: string[] = ['Todas'];
  for (const cat of listCommercialCategories()) {
    if (commercialPresent.has(cat.name)) ordered.push(cat.name);
  }
  if (hasOtros) ordered.push(PUBLIC_CATALOG_OTROS_LABEL);
  return ordered;
}

/** Categorías presentes en un listado (orden del maestro, luego extras). */
export function listCategoriesFromItems(
  items: readonly { category: string | null }[]
): string[] {
  const present = new Set(
    items
      .map((i) => i.category?.trim())
      .filter((c): c is string => Boolean(c))
  );
  const ordered: string[] = [];
  for (const row of MASTER_CATEGORY_ICONS) {
    if (present.has(row.categoryName)) {
      ordered.push(row.categoryName);
      present.delete(row.categoryName);
    }
  }
  const extras = Array.from(present).sort((a, b) => a.localeCompare(b, 'es'));
  for (const name of extras) {
    ordered.push(name);
  }
  return ordered;
}
