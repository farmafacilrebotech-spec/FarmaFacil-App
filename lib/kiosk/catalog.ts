import { isProductExcludedFromPublicCatalog } from '@/lib/catalog/public-catalog-eligibility';
import { createClient } from '@/lib/supabase/server';
import { sha256Hex } from '@/lib/kiosk/crypto';
import {
  parseKioskSessionCookie,
  readKioskSessionCookie,
} from '@/lib/kiosk/session-cookie';

export type KioskCatalogProduct = {
  id: string;
  name: string;
  brand: string | null;
  sku: string | null;
  ean: string | null;
  category: string | null;
  subcategory?: string | null;
  /** Null en genéricos: no hay PVP inventado. */
  price: number | null;
  /** Null en genéricos: no hay stock inventado. */
  stock: number | null;
  availabilityStatus?: string | null;
  source?: string | null;
  /**
   * Solicitabile en catálogo propio (activo / no unavailable).
   * Independiente del stock (0/null no bloquean).
   */
  available: boolean;
};

export type KioskCatalogSearchResult =
  | {
      ok: true;
      pharmacyId: string;
      query: string | null;
      items: KioskCatalogProduct[];
      /** true si puede haber más resultados (offset + limit). Mig 130. */
      hasMore: boolean;
      /** Offset siguiente (filas crudas del RPC). */
      nextOffset: number;
    }
  | {
      ok: false;
      code:
        | 'session_missing'
        | 'session_invalid'
        | 'session_revoked'
        | 'commercially_blocked'
        | 'unavailable';
      message: string;
    };

/**
 * Búsqueda de productos activos de la farmacia de la sesión kiosko.
 * Aislamiento: solo vía credential_hash → pharmacy_id de la sesión.
 * Busca sobre TODO el catálogo elegible; pagina con offset (no tope 150).
 */
export async function searchKioskCatalog(input: {
  query?: string;
  limit?: number;
  offset?: number;
}): Promise<KioskCatalogSearchResult> {
  const raw = readKioskSessionCookie();
  const parsed = parseKioskSessionCookie(raw);
  if (!parsed) {
    return {
      ok: false,
      code: 'session_missing',
      message: 'Sesión de kiosko no válida.',
    };
  }

  const limit = Math.max(1, Math.min(input.limit ?? 40, 80));
  const offset =
    typeof input.offset === 'number' && Number.isFinite(input.offset)
      ? Math.max(0, Math.floor(input.offset))
      : 0;

  const supabase = createClient();
  const rpcArgs: Record<string, unknown> = {
    p_credential_hash: sha256Hex(parsed.credential),
    p_query: input.query?.trim().slice(0, 120) || null,
    p_limit: limit,
  };
  // Compat: RPC pre-130 sin p_offset; solo enviar si > 0.
  if (offset > 0) rpcArgs.p_offset = offset;

  const { data, error } = await supabase.rpc(
    'ff_kiosk_search_products_v1',
    rpcArgs
  );

  if (error) {
    console.error('[kiosk] catalog search', error.message);
    if (
      error.code === '42883' ||
      error.message.toLowerCase().includes('does not exist')
    ) {
      return {
        ok: false,
        code: 'unavailable',
        message:
          'El catálogo del kiosko aún no está disponible en la base de datos (falta RPC 043).',
      };
    }
    return {
      ok: false,
      code: 'unavailable',
      message: 'No se ha podido cargar el catálogo.',
    };
  }

  const payload =
    data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  const status = payload && 'status' in payload ? String(payload.status) : '';

  if (status === 'session_revoked' || status === 'session_invalid') {
    // No mutar cookies aquí (searchKioskCatalog se usa también desde RSC).
    return {
      ok: false,
      code: status === 'session_revoked' ? 'session_revoked' : 'session_invalid',
      message: 'Sesión de kiosko no válida.',
    };
  }
  if (status === 'commercially_blocked') {
    return {
      ok: false,
      code: 'commercially_blocked',
      message: 'El kiosko no está disponible por el estado comercial.',
    };
  }
  if (status !== 'ok') {
    return {
      ok: false,
      code: 'unavailable',
      message: 'No se ha podido cargar el catálogo.',
    };
  }

  const pharmacyId = String(payload!.pharmacy_id ?? '');
  const itemsRaw = Array.isArray(payload!.items) ? payload!.items : [];
  const items: KioskCatalogProduct[] = [];

  for (const rawItem of itemsRaw) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const row = rawItem as Record<string, unknown>;
    const id = String(row.id ?? '');
    if (!id) continue;
    // Defensa en profundidad: no aceptar filas sin is_active true
    if (row.is_active === false) continue;
    const name = String(row.name ?? 'Producto');
    const category =
      row.category == null || row.category === ''
        ? null
        : String(row.category);
    // Pendientes de clasificar / Rx-like: espejo de elegibilidad pública.
    if (
      isProductExcludedFromPublicCatalog({
        name,
        category,
        classificationStatus:
          row.classification_status == null || row.classification_status === ''
            ? null
            : String(row.classification_status),
      })
    ) {
      continue;
    }
    const source =
      row.source == null || row.source === '' ? null : String(row.source);
    const availabilityStatus =
      row.availability_status == null || row.availability_status === ''
        ? null
        : String(row.availability_status);
    const isGeneric = source === 'generic' || source === 'demo';
    const stockRaw = row.stock;
    const priceRaw = row.price;
    const stock =
      stockRaw == null || stockRaw === ''
        ? null
        : Number(stockRaw);
    const price =
      priceRaw == null || priceRaw === ''
        ? null
        : Number(priceRaw);
    const stockNum = stock != null && Number.isFinite(stock) ? stock : null;
    const priceNum = price != null && Number.isFinite(price) ? price : null;
    items.push({
      id,
      name,
      brand: row.brand == null || row.brand === '' ? null : String(row.brand),
      sku: row.sku == null || row.sku === '' ? null : String(row.sku),
      ean: row.ean == null || row.ean === '' ? null : String(row.ean),
      category,
      subcategory:
        row.subcategory == null || row.subcategory === ''
          ? null
          : String(row.subcategory),
      price: isGeneric ? null : priceNum,
      // Stock se conserva por compat/integraciones; no condiciona visibilidad.
      stock: isGeneric ? null : stockNum,
      availabilityStatus,
      source,
      // Stock 0/null no bloquea: solicitabile si no está marcado unavailable.
      available: !isGeneric && availabilityStatus !== 'unavailable',
    });
  }

  const hasMore =
    typeof payload!.has_more === 'boolean'
      ? payload!.has_more
      : itemsRaw.length >= limit;

  return {
    ok: true,
    pharmacyId,
    query:
      payload!.query == null || payload!.query === ''
        ? null
        : String(payload!.query),
    items,
    hasMore,
    nextOffset: offset + itemsRaw.length,
  };
}

export { assertCatalogItemsBelongToPharmacy } from '@/lib/kiosk/catalog-guards';
