import { createClient } from '@/lib/supabase/server';
import { parseCatalogMode, type PharmacyCatalogMode } from '@/lib/catalog/catalog-mode';
import { isProductExcludedFromPublicCatalog } from '@/lib/catalog/public-catalog-eligibility';

import {
  PUBLIC_CATALOG_BROWSE_LIMIT,
  PUBLIC_CATALOG_MAX_LIMIT,
  PUBLIC_CATALOG_SEARCH_LIMIT,
  resolvePublicCatalogLimit,
} from '@/lib/kiosk/public-catalog-limits';

export {
  PUBLIC_CATALOG_BROWSE_LIMIT,
  PUBLIC_CATALOG_MAX_LIMIT,
  PUBLIC_CATALOG_SEARCH_LIMIT,
  resolvePublicCatalogLimit,
};

export type PublicCatalogItem = {
  id: string;
  name: string;
  category: string | null;
  subcategory: string | null;
  sku: string | null;
  /** Marca (RPC mig. 126); null si el RPC aún no la devuelve. */
  brand: string | null;
  /** EAN (RPC mig. 126); null si el RPC aún no lo devuelve. */
  ean: string | null;
  availabilityStatus: string;
  source: string;
  requestable: boolean;
};

export type PublicCatalogResult =
  | {
      ok: true;
      publicId: string;
      pharmacyName: string;
      catalogMode: PharmacyCatalogMode;
      items: PublicCatalogItem[];
      /** true si puede haber más resultados (offset + limit). */
      hasMore: boolean;
      /** Offset crudo siguiente (cuenta filas del RPC, no las filtradas en app). */
      nextOffset: number;
      note: string | null;
    }
  | {
      ok: false;
      code: 'not_found' | 'inactive' | 'unavailable';
      message: string;
    };

/**
 * Catálogo público del QR (/e/{publicId}/catalogo).
 * No autentica. Respeta catalog_mode. Sin precios ni stock inventados.
 */
export async function listPublicCatalog(input: {
  publicId: string;
  query?: string;
  /** Por defecto 50 con búsqueda / 60 sin ella; tope 100. */
  limit?: number;
  /** Paginación «Más resultados». Solo se envía al RPC si > 0 (compat. pre-126). */
  offset?: number;
}): Promise<PublicCatalogResult> {
  const supabase = createClient();
  const query = input.query?.trim().slice(0, 120) || null;
  const limit = resolvePublicCatalogLimit({ query, limit: input.limit });
  const offset =
    typeof input.offset === 'number' && Number.isFinite(input.offset)
      ? Math.max(0, Math.floor(input.offset))
      : 0;

  const rpcArgs: Record<string, unknown> = {
    p_public_id: input.publicId,
    p_query: query,
    p_limit: limit,
  };
  if (offset > 0) rpcArgs.p_offset = offset;

  const { data, error } = await supabase.rpc('ff_public_catalog_list_v1', rpcArgs);

  if (error) {
    console.error('[public-catalog]', error.message);
    if (
      error.code === '42883' ||
      error.message.toLowerCase().includes('does not exist')
    ) {
      return {
        ok: false,
        code: 'unavailable',
        message:
          'El catálogo público aún no está disponible (falta migración 055).',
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
  const status = payload ? String(payload.status ?? '') : '';

  if (status === 'not_found') {
    return {
      ok: false,
      code: 'not_found',
      message: 'No hemos encontrado una farmacia asociada a este código.',
    };
  }
  if (status === 'inactive') {
    return {
      ok: false,
      code: 'inactive',
      message: 'Este código QR está desactivado o ha caducado.',
    };
  }
  if (status !== 'ok' || !payload) {
    return {
      ok: false,
      code: 'unavailable',
      message: 'No se ha podido cargar el catálogo.',
    };
  }

  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  const items: PublicCatalogItem[] = [];
  for (const raw of rawItems) {
    const row = raw as Record<string, unknown>;
    const category = row.category != null ? String(row.category) : null;
    const name = String(row.name ?? '');
    // Defensa en profundidad: el RPC (126) ya filtra; esto cubre RPC antiguo.
    if (
      isProductExcludedFromPublicCatalog({
        name,
        category,
        classificationStatus:
          row.classification_status != null
            ? String(row.classification_status)
            : null,
      })
    ) {
      continue;
    }
    items.push({
      id: String(row.id ?? ''),
      name,
      category,
      subcategory: row.subcategory != null ? String(row.subcategory) : null,
      sku: row.sku != null ? String(row.sku) : null,
      brand: row.brand != null ? String(row.brand) : null,
      ean: row.ean != null ? String(row.ean) : null,
      availabilityStatus: String(
        row.availability_status ?? 'confirm_with_pharmacy'
      ),
      source: String(row.source ?? ''),
      requestable: row.requestable !== false,
    });
  }

  // has_more lo devuelve el RPC 126; con RPC antiguo se infiere por página llena.
  const hasMore =
    typeof payload.has_more === 'boolean'
      ? payload.has_more
      : rawItems.length >= limit;

  return {
    ok: true,
    publicId: String(payload.public_id ?? input.publicId),
    pharmacyName: String(payload.pharmacy_name ?? ''),
    catalogMode: parseCatalogMode(payload.catalog_mode),
    items,
    hasMore,
    nextOffset: offset + rawItems.length,
    note: payload.note != null ? String(payload.note) : null,
  };
}
