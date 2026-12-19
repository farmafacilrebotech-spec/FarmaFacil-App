import { createClient } from '@/lib/supabase/server';
import { requirePharmacyCatalogAccess } from '@/lib/auth/access';
import { resolveAvailabilityFromStock } from '@/lib/catalog/stock-policy';
import {
  PENDING_CLASSIFICATION_NAME,
  PENDING_CLASSIFICATION_SLUG,
} from '@/lib/catalog/taxonomy';
import { buildPharmacyCatalogSearchOrFilter } from '@/lib/pharmacies/catalog-search';
import {
  mapPharmacyProduct,
  type PharmacyProduct,
  type PharmacyProductInput,
  type PharmacyProductRow,
  type ProductListFilters,
} from '@/lib/pharmacies/products-types';

export type ProductsResult =
  | {
      ok: true;
      products: PharmacyProduct[];
      categories: string[];
      total: number;
      page: number;
      pageSize: number;
    }
  | { ok: false; error: string };

const LIST_SELECT =
  'id, pharmacy_id, sku, ean, national_code, name, brand, category, source_family, subcategory, price, stock, min_stock, is_active, is_featured, source, source_ref, availability_status, master_catalog_id, created_at, updated_at';

/**
 * Columnas para contraste de importación (dedup + diff de campos).
 * Incluye `description`: sin ella el preview ve descripción vacía aunque
 * esté persistida → falsos «actualizar» en reimportaciones idempotentes (CAT-17).
 */
const IDENTITY_SELECT =
  'id, pharmacy_id, sku, ean, national_code, name, description, brand, category, source_family, price, stock, min_stock, is_active, is_featured, source, source_ref, availability_status, created_at, updated_at';

async function activeCatalogMode(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  pharmacyId: string
): Promise<'generic' | 'own'> {
  const { data } = await supabase
    .from('pharmacy_settings')
    .select('catalog_mode')
    .eq('pharmacy_id', pharmacyId)
    .maybeSingle();
  return data?.catalog_mode === 'own' ? 'own' : 'generic';
}

function hideRetiredGenerics<T>(query: T, mode: 'generic' | 'own'): T {
  if (mode !== 'own') return query;
  return (query as { neq: (column: string, value: string) => T }).neq(
    'source',
    'generic'
  );
}

function resolvePaging(filters: ProductListFilters): {
  page: number;
  pageSize: number;
  offset: number;
} {
  const pageSize = Math.min(
    Math.max(
      Number(filters.pageSize ?? filters.limit ?? 50) || 50,
      1
    ),
    100
  );
  const page = Math.max(Number(filters.page ?? 1) || 1, 1);
  const offset =
    filters.offset != null
      ? Math.max(Number(filters.offset) || 0, 0)
      : (page - 1) * pageSize;
  return { page: Math.floor(offset / pageSize) + 1, pageSize, offset };
}

function applyProductFilters(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query: any,
  filters: ProductListFilters
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): any {
  const status = filters.status ?? 'all';
  if (status === 'active') {
    query = query
      .eq('is_active', true)
      .neq('category', PENDING_CLASSIFICATION_NAME)
      .neq('category', PENDING_CLASSIFICATION_SLUG);
  } else if (status === 'inactive') {
    query = query
      .eq('is_active', false)
      .neq('category', PENDING_CLASSIFICATION_NAME)
      .neq('category', PENDING_CLASSIFICATION_SLUG);
  } else if (status === 'pending') {
    query = query.in('category', [
      PENDING_CLASSIFICATION_NAME,
      PENDING_CLASSIFICATION_SLUG,
    ]);
  } else if (status === 'uncategorized') {
    // Sin categoría comercial (null o vacío). «Pendiente de clasificar» tiene texto.
    query = query.or('category.is.null,category.eq.');
  }

  if (filters.category && filters.category !== 'all') {
    query = query.eq('category', filters.category);
  }

  const searchOr = buildPharmacyCatalogSearchOrFilter(filters.q);
  if (searchOr) {
    query = query.or(searchOr);
  }
  return query;
}

/**
 * Lista productos de la farmacia tras comprobar membership active.
 * Paginación y filtros en servidor (count exacto sobre el conjunto filtrado).
 * No confía en pharmacyId del cliente más allá de filtrar memberships autorizadas.
 */
export async function listPharmacyProducts(
  pharmacyId: string,
  filters: ProductListFilters = {}
): Promise<ProductsResult> {
  const access = await requirePharmacyCatalogAccess(pharmacyId, 'read');
  if (!access.ok) {
    return { ok: false, error: 'No autorizado.' };
  }

  const supabase = createClient();
  const { page, pageSize, offset } = resolvePaging(filters);
  const mode = await activeCatalogMode(supabase, pharmacyId);

  const searchTerm = filters.q?.trim();
  if (searchTerm) {
    const rpc = await supabase.rpc('ff_pharmacy_catalog_list_v1', {
      p_pharmacy_id: pharmacyId,
      p_query: searchTerm,
      p_category: filters.category && filters.category !== 'all' ? filters.category : null,
      p_status: filters.status ?? 'all',
      p_limit: pageSize,
      p_offset: offset,
    });
    if (!rpc.error && rpc.data && typeof rpc.data === 'object') {
      const payload = rpc.data as Record<string, unknown>;
      if (payload.status === 'forbidden') {
        return { ok: false, error: 'No autorizado.' };
      }
      if (payload.status === 'ok') {
        const rows = Array.isArray(payload.items) ? payload.items : [];
        const products = rows.map((row) =>
          mapPharmacyProduct({
            ...(row as PharmacyProductRow),
            description: (row as PharmacyProductRow).description ?? null,
          })
        );
        const categories = await listPharmacyProductCategories(pharmacyId, mode);
        return {
          ok: true,
          products,
          categories,
          total: typeof payload.total === 'number' ? payload.total : products.length,
          page,
          pageSize,
        };
      }
    }
  }

  let query = hideRetiredGenerics(
    supabase
      .from('pharmacy_products')
      .select(LIST_SELECT, { count: 'exact' })
      .eq('pharmacy_id', pharmacyId)
      .order('name', { ascending: true }),
    mode
  );

  query = applyProductFilters(query, filters);
  query = query.range(offset, offset + pageSize - 1);

  let { data, error, count } = await query;

  if (
    error &&
    (error.message.includes('source') ||
      error.message.includes('subcategory') ||
      error.message.includes('availability_status') ||
      error.message.includes('master_catalog_id') ||
      error.message.includes('national_code') ||
      error.message.includes('source_family') ||
      error.code === '42703' ||
      error.code === 'PGRST204')
  ) {
    let fallback = hideRetiredGenerics(
      supabase
        .from('pharmacy_products')
        .select(
          'id, pharmacy_id, sku, ean, name, brand, category, price, stock, min_stock, is_active, is_featured, source, source_ref, created_at, updated_at',
          { count: 'exact' }
        )
        .eq('pharmacy_id', pharmacyId)
        .order('name', { ascending: true }),
      mode
    );
    fallback = applyProductFilters(fallback, filters);
    fallback = fallback.range(offset, offset + pageSize - 1);
    const retried = await fallback;
    data = retried.data as typeof data;
    error = retried.error;
    count = retried.count;
  }

  if (error) {
    console.error('[products] list', error.code, error.message);
    if (error.code === '42P01' || error.message.includes('does not exist')) {
      return {
        ok: false,
        error:
          'El catálogo aún no está disponible en la base de datos. Aplica la migración 020.',
      };
    }
    return { ok: false, error: 'No se ha podido cargar el catálogo.' };
  }

  const products = (data as PharmacyProductRow[] | null ?? []).map((row) =>
    mapPharmacyProduct({ ...row, description: row.description ?? null })
  );

  // Categorías del catálogo completo (no solo la página) para filtros.
  const categories = await listPharmacyProductCategories(pharmacyId, mode);

  return {
    ok: true,
    products,
    categories,
    total: typeof count === 'number' ? count : products.length,
    page,
    pageSize,
  };
}

/**
 * Identidades ligeras para import/dedup (todo el catálogo, columnas mínimas).
 * No sustituye el listado paginado de UI.
 */
export async function listPharmacyProductIdentities(
  pharmacyId: string
): Promise<
  | { ok: true; products: PharmacyProduct[] }
  | { ok: false; error: string }
> {
  const access = await requirePharmacyCatalogAccess(pharmacyId, 'read');
  if (!access.ok) {
    return { ok: false, error: 'No autorizado.' };
  }
  const supabase = createClient();
  const mode = await activeCatalogMode(supabase, pharmacyId);
  const pageSize = 1000;
  const products: PharmacyProduct[] = [];
  for (let offset = 0; offset < 20_000; offset += pageSize) {
    let { data, error } = await hideRetiredGenerics(
      supabase
        .from('pharmacy_products')
        .select(IDENTITY_SELECT)
        .eq('pharmacy_id', pharmacyId)
        .order('id', { ascending: true })
        .range(offset, offset + pageSize - 1),
      mode
    );
    if (
      error &&
      (error.message.includes('national_code') ||
        error.message.includes('source_family') ||
        error.code === '42703' ||
        error.code === 'PGRST204')
    ) {
      const fallback = await hideRetiredGenerics(
        supabase
          .from('pharmacy_products')
          .select(
            'id, pharmacy_id, sku, ean, name, description, brand, category, price, stock, min_stock, is_active, is_featured, source, source_ref, availability_status, created_at, updated_at'
          )
          .eq('pharmacy_id', pharmacyId)
          .order('id', { ascending: true })
          .range(offset, offset + pageSize - 1),
        mode
      );
      data = fallback.data as typeof data;
      error = fallback.error;
    }
    if (error) {
      console.error('[products] identities', error.code, error.message);
      return { ok: false, error: 'No se ha podido cargar el catálogo.' };
    }
    const rows = (data as PharmacyProductRow[] | null) ?? [];
    for (const row of rows) {
      products.push(
        mapPharmacyProduct({ ...row, description: row.description ?? null })
      );
    }
    if (rows.length < pageSize) break;
  }
  return { ok: true, products };
}

/** Categorías distintas de la farmacia (payload ligero). */
export async function listPharmacyProductCategories(
  pharmacyId: string,
  mode?: 'generic' | 'own'
): Promise<string[]> {
  const supabase = createClient();
  const catalogMode = mode ?? (await activeCatalogMode(supabase, pharmacyId));
  const { data, error } = await hideRetiredGenerics(
    supabase
      .from('pharmacy_products')
      .select('category')
      .eq('pharmacy_id', pharmacyId)
      .not('category', 'is', null)
      .limit(5000),
    catalogMode
  );

  if (error || !data) {
    console.error('[products] categories', error?.code, error?.message);
    return [];
  }

  return Array.from(
    new Set(
      data
        .map((r) => String((r as { category?: string | null }).category ?? '').trim())
        .filter((c) => c.length > 0)
    )
  ).sort((a, b) => a.localeCompare(b, 'es'));
}

export async function getPharmacyProduct(
  pharmacyId: string,
  productId: string
): Promise<{ ok: true; product: PharmacyProduct } | { ok: false; error: string }> {
  const access = await requirePharmacyCatalogAccess(pharmacyId, 'read');
  if (!access.ok) {
    return { ok: false, error: 'No autorizado.' };
  }

  const supabase = createClient();
  const mode = await activeCatalogMode(supabase, pharmacyId);
  const { data, error } = await hideRetiredGenerics(
    supabase
      .from('pharmacy_products')
      .select(
        'id, pharmacy_id, sku, ean, national_code, name, description, brand, category, source_family, subcategory, price, stock, min_stock, is_active, is_featured, source, source_ref, availability_status, master_catalog_id, created_at, updated_at'
      )
      .eq('pharmacy_id', pharmacyId)
      .eq('id', productId),
    mode
  ).maybeSingle();

  if (error || !data) {
    return { ok: false, error: 'Producto no encontrado.' };
  }

  return { ok: true, product: mapPharmacyProduct(data as PharmacyProductRow) };
}

export function toProductInsert(
  pharmacyId: string,
  profileId: string,
  input: PharmacyProductInput,
  meta?: { source?: 'manual' | 'import' | 'demo'; sourceRef?: string | null }
) {
  const payload: Record<string, unknown> = {
    pharmacy_id: pharmacyId,
    sku: input.sku,
    ean: input.ean,
    national_code: input.nationalCode ?? null,
    name: input.name.trim(),
    description: input.description,
    brand: input.brand,
    category: input.category,
    source_family: input.sourceFamily ?? null,
    price: input.price,
    stock: input.stock,
    min_stock: input.minStock,
    // Alta manual: el stock del formulario cuenta como informado.
    availability_status: resolveAvailabilityFromStock({
      stockProvided: true,
      stock: input.stock,
    }),
    is_active: input.isActive ?? true,
    is_featured: input.isFeatured ?? false,
    created_by: profileId,
    updated_by: profileId,
  };
  if (meta?.source) {
    payload.source = meta.source;
    payload.source_ref = meta.sourceRef ?? null;
  }
  return payload;
}

export function toProductUpdate(
  profileId: string,
  input: PharmacyProductInput,
  options?: { keepUnavailable?: boolean }
) {
  return {
    sku: input.sku,
    ean: input.ean,
    national_code: input.nationalCode ?? null,
    name: input.name.trim(),
    description: input.description,
    brand: input.brand,
    category: input.category,
    source_family: input.sourceFamily ?? null,
    price: input.price,
    stock: input.stock,
    min_stock: input.minStock,
    // Edición de stock no desactiva; respeta ocultación manual (unavailable).
    availability_status: resolveAvailabilityFromStock({
      stockProvided: true,
      stock: input.stock,
      keepUnavailable: options?.keepUnavailable === true,
    }),
    is_active: input.isActive ?? true,
    is_featured: input.isFeatured ?? false,
    updated_by: profileId,
  };
}
