import { z } from 'zod';

export type PharmacyProduct = {
  id: string;
  pharmacyId: string;
  sku: string | null;
  ean: string | null;
  /** Código Nacional (CN). */
  nationalCode: string | null;
  name: string;
  description: string | null;
  brand: string | null;
  category: string | null;
  /** Familia/grupo del fichero de origen (no es taxonomía FF). */
  sourceFamily: string | null;
  price: number;
  stock: number;
  minStock: number;
  isActive: boolean;
  isFeatured: boolean;
  source: 'manual' | 'import' | 'demo' | 'generic';
  sourceRef: string | null;
  subcategory: string | null;
  availabilityStatus:
    | 'confirm_with_pharmacy'
    | 'available'
    | 'on_request'
    | 'unavailable'
    | null;
  masterCatalogId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PharmacyProductRow = {
  id: string;
  pharmacy_id: string;
  sku: string | null;
  ean: string | null;
  national_code?: string | null;
  name: string;
  description: string | null;
  brand: string | null;
  category: string | null;
  source_family?: string | null;
  price: number | string;
  stock: number;
  min_stock: number;
  is_active: boolean;
  is_featured: boolean;
  source?: string | null;
  source_ref?: string | null;
  subcategory?: string | null;
  availability_status?: string | null;
  master_catalog_id?: string | null;
  created_at: string;
  updated_at: string;
};

function mapSource(
  source: string | null | undefined
): PharmacyProduct['source'] {
  if (
    source === 'demo' ||
    source === 'import' ||
    source === 'manual' ||
    source === 'generic'
  ) {
    return source;
  }
  return 'manual';
}

function mapAvailability(
  value: string | null | undefined
): PharmacyProduct['availabilityStatus'] {
  if (
    value === 'confirm_with_pharmacy' ||
    value === 'available' ||
    value === 'on_request' ||
    value === 'unavailable'
  ) {
    return value;
  }
  return null;
}

export function mapPharmacyProduct(row: PharmacyProductRow): PharmacyProduct {
  return {
    id: row.id,
    pharmacyId: row.pharmacy_id,
    sku: row.sku,
    ean: row.ean,
    nationalCode: row.national_code ?? null,
    name: row.name,
    description: row.description,
    brand: row.brand,
    category: row.category,
    sourceFamily: row.source_family ?? null,
    price: typeof row.price === 'string' ? Number(row.price) : row.price,
    stock: row.stock,
    minStock: row.min_stock,
    isActive: row.is_active,
    isFeatured: row.is_featured,
    source: mapSource(row.source),
    sourceRef: row.source_ref ?? null,
    subcategory: row.subcategory ?? null,
    availabilityStatus: mapAvailability(row.availability_status),
    masterCatalogId: row.master_catalog_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const optionalText = z
  .string()
  .trim()
  .max(200)
  .optional()
  .nullable()
  .transform((v) => {
    if (v == null) return null;
    const t = v.trim();
    return t.length > 0 ? t : null;
  });

export const pharmacyProductInputSchema = z.object({
  sku: optionalText,
  ean: optionalText,
  nationalCode: optionalText,
  name: z.string().trim().min(1, 'El nombre es obligatorio.').max(200),
  description: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .nullable()
    .transform((v) => {
      if (v == null) return null;
      const t = v.trim();
      return t.length > 0 ? t : null;
    }),
  brand: optionalText,
  category: optionalText,
  sourceFamily: optionalText,
  price: z.coerce.number().min(0, 'El PVP no puede ser negativo.').max(999999.99),
  stock: z.coerce.number().int('El stock debe ser entero.').min(0).max(10_000_000),
  minStock: z.coerce
    .number()
    .int('El stock mínimo debe ser entero.')
    .min(0)
    .max(10_000_000),
  isActive: z.boolean().optional().default(true),
  isFeatured: z.boolean().optional().default(false),
});

export type PharmacyProductInput = z.infer<typeof pharmacyProductInputSchema>;

export type ProductListFilters = {
  q?: string;
  category?: string;
  /**
   * all | active | inactive | pending (etiqueta Pendiente de clasificar) |
   * uncategorized (category null/vacía, sin ser pendiente).
   */
  status?: 'all' | 'active' | 'inactive' | 'pending' | 'uncategorized';
  /** Página 1-based (alternativa a offset). */
  page?: number;
  /** Tamaño de página (default 50, max 100). */
  pageSize?: number;
  /** @deprecated Prefer page/pageSize. Límite absoluto de filas. */
  limit?: number;
  /** Offset 0-based para paginación servidor. */
  offset?: number;
};
