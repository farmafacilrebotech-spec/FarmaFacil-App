/**
 * Búsqueda de productos del catálogo de la farmacia para «Modificar pedido».
 * Aislada por pharmacyId; exige orders.manage (mismo gate que la modificación).
 * Stock no bloqueante: se informa, no se filtra por stock.
 */

import { createClient } from '@/lib/supabase/server';
import {
  classifyCatalogPrice,
  formatCatalogPriceLabel,
  PRICE_COPY,
} from '@/lib/catalog/price-display';
import { requireOrdersManage } from '@/lib/orders/authz';
import {
  escapeIlikeFragment,
  normalizeProductSearchQuery,
} from '@/lib/orders/search-products-for-order-query';

export type OrderProductSearchHit = {
  id: string;
  name: string;
  brand: string | null;
  sku: string | null;
  ean: string | null;
  nationalCode: string | null;
  price: number;
  priceLabel: string;
  pricePending: boolean;
  stock: number;
  /** Reservado: el catálogo actual no expone imagen. */
  imageUrl: string | null;
};

export type SearchProductsForOrderResult =
  | { ok: true; products: OrderProductSearchHit[]; query: string }
  | { ok: false; error: string; code?: string };

export {
  escapeIlikeFragment,
  normalizeProductSearchQuery,
} from '@/lib/orders/search-products-for-order-query';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type ProductRow = {
  id: string;
  name: string;
  brand: string | null;
  sku: string | null;
  ean: string | null;
  national_code?: string | null;
  price: number | string;
  stock: number;
};

function mapHit(row: ProductRow): OrderProductSearchHit {
  const price =
    typeof row.price === 'string' ? Number(row.price) : Number(row.price);
  const pending = classifyCatalogPrice(price) === 'pending';
  return {
    id: row.id,
    name: row.name,
    brand: row.brand,
    sku: row.sku,
    ean: row.ean,
    nationalCode: row.national_code ?? null,
    price: Number.isFinite(price) ? price : 0,
    priceLabel: pending
      ? PRICE_COPY.pendingValuation
      : formatCatalogPriceLabel(price),
    pricePending: pending,
    stock: row.stock,
    imageUrl: null,
  };
}

/**
 * Busca productos activos de la farmacia por nombre, marca, SKU, CN o EAN.
 * Si la query es un UUID exacto, intenta coincidencia por id.
 */
export async function searchProductsForOrder(input: {
  pharmacyId: string;
  query: string;
  limit?: number;
}): Promise<SearchProductsForOrderResult> {
  const auth = await requireOrdersManage(input.pharmacyId);
  if (!auth.ok) {
    return { ok: false, error: auth.error, code: 'forbidden' };
  }

  const query = normalizeProductSearchQuery(input.query);
  if (query.length < 2 && !UUID_RE.test(query)) {
    return { ok: true, products: [], query };
  }

  const limit = Math.min(Math.max(input.limit ?? 12, 1), 30);
  const supabase = createClient();

  const selectCols =
    'id, name, brand, sku, ean, national_code, price, stock';

  if (UUID_RE.test(query)) {
    const { data, error } = await supabase
      .from('pharmacy_products')
      .select(selectCols)
      .eq('pharmacy_id', input.pharmacyId)
      .eq('id', query)
      .eq('is_active', true)
      .maybeSingle();
    if (error) {
      console.error('[orders] product search by id', error.message);
      return {
        ok: false,
        error: 'No se ha podido buscar en el catálogo.',
        code: 'network_error',
      };
    }
    return {
      ok: true,
      query,
      products: data ? [mapHit(data as ProductRow)] : [],
    };
  }

  const escaped = escapeIlikeFragment(query);
  if (escaped.length < 2) {
    return { ok: true, products: [], query };
  }

  let { data, error } = await supabase
    .from('pharmacy_products')
    .select(selectCols)
    .eq('pharmacy_id', input.pharmacyId)
    .eq('is_active', true)
    .or(
      `name.ilike.%${escaped}%,brand.ilike.%${escaped}%,sku.ilike.%${escaped}%,ean.ilike.%${escaped}%,national_code.ilike.%${escaped}%`
    )
    .order('name', { ascending: true })
    .limit(limit);

  // Compat: si national_code aún no existe en el esquema tipado/cache.
  if (
    error &&
    (error.message.includes('national_code') ||
      error.code === '42703' ||
      error.code === 'PGRST204')
  ) {
    const retried = await supabase
      .from('pharmacy_products')
      .select('id, name, brand, sku, ean, price, stock')
      .eq('pharmacy_id', input.pharmacyId)
      .eq('is_active', true)
      .or(
        `name.ilike.%${escaped}%,brand.ilike.%${escaped}%,sku.ilike.%${escaped}%,ean.ilike.%${escaped}%`
      )
      .order('name', { ascending: true })
      .limit(limit);
    data = retried.data as typeof data;
    error = retried.error;
  }

  if (error) {
    console.error('[orders] product search', error.message);
    return {
      ok: false,
      error: 'No se ha podido buscar en el catálogo.',
      code: 'network_error',
    };
  }

  return {
    ok: true,
    query,
    products: ((data as ProductRow[] | null) ?? []).map(mapHit),
  };
}
