/**
 * Carrito del catálogo QR público (estado puro + serialización).
 * Aislado por publicId: nunca mezcla farmacias/catálogos.
 */

import {
  PUBLIC_CATALOG_OTROS_LABEL,
  resolvePublicCatalogCategoryLabel,
} from '../catalog/category-icons.ts';

export const PUBLIC_QR_CART_STORAGE_PREFIX = 'ff_public_qr_cart_v1:';

export type PublicQrCartLine = {
  productId: string;
  name: string;
  quantity: number;
};

export type PublicQrCartState = {
  publicId: string;
  lines: PublicQrCartLine[];
  updatedAt: number;
};

export function publicQrCartStorageKey(publicId: string): string {
  return `${PUBLIC_QR_CART_STORAGE_PREFIX}${publicId.trim().toLowerCase()}`;
}

export function emptyPublicQrCart(publicId: string): PublicQrCartState {
  return {
    publicId: publicId.trim().toLowerCase(),
    lines: [],
    updatedAt: Date.now(),
  };
}

export function publicQrCartUnitCount(state: PublicQrCartState): number {
  return state.lines.reduce((sum, line) => sum + line.quantity, 0);
}

export function upsertPublicQrCartLine(
  state: PublicQrCartState,
  input: { productId: string; name: string; delta: number; maxQty?: number }
): PublicQrCartState {
  const maxQty = input.maxQty ?? 20;
  const existing = state.lines.find((l) => l.productId === input.productId);
  if (!existing) {
    if (input.delta <= 0) return state;
    return {
      ...state,
      lines: [
        ...state.lines,
        {
          productId: input.productId,
          name: input.name,
          quantity: Math.min(maxQty, input.delta),
        },
      ],
      updatedAt: Date.now(),
    };
  }
  const nextQty = existing.quantity + input.delta;
  if (nextQty <= 0) {
    return {
      ...state,
      lines: state.lines.filter((l) => l.productId !== input.productId),
      updatedAt: Date.now(),
    };
  }
  return {
    ...state,
    lines: state.lines.map((l) =>
      l.productId === input.productId
        ? { ...l, quantity: Math.min(maxQty, nextQty) }
        : l
    ),
    updatedAt: Date.now(),
  };
}

export function clearPublicQrCart(state: PublicQrCartState): PublicQrCartState {
  return { ...state, lines: [], updatedAt: Date.now() };
}

export function serializePublicQrCart(state: PublicQrCartState): string {
  return JSON.stringify(state);
}

export function parsePublicQrCart(
  raw: string | null | undefined,
  expectedPublicId: string
): PublicQrCartState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PublicQrCartState>;
    const publicId = String(parsed.publicId ?? '')
      .trim()
      .toLowerCase();
    const expected = expectedPublicId.trim().toLowerCase();
    if (!publicId || publicId !== expected) return null;
    if (!Array.isArray(parsed.lines)) return null;
    const lines: PublicQrCartLine[] = [];
    for (const line of parsed.lines) {
      const productId = String((line as PublicQrCartLine)?.productId ?? '').trim();
      const name = String((line as PublicQrCartLine)?.name ?? '').trim();
      const quantity = Number((line as PublicQrCartLine)?.quantity);
      if (!productId || !name) continue;
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) continue;
      lines.push({ productId, name, quantity });
    }
    return {
      publicId,
      lines,
      updatedAt:
        typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

type PublicCatalogFilterable = {
  name: string;
  category: string | null;
  subcategory: string | null;
  sku: string | null;
  /** Opcional (RPC mig. 126). */
  brand?: string | null;
  ean?: string | null;
};

/** Filtro local de catálogo: no toca el carrito. */
export function filterPublicCatalogItemsByQuery<T extends PublicCatalogFilterable>(
  items: readonly T[],
  query: string
): T[] {
  return filterPublicCatalogItems(items, { query });
}

/**
 * Búsqueda + categoría exacta (chips). No remount del carrito.
 *
 * Orden de coincidencia: primero nombre/categoría/subcategoría/SKU/EAN y,
 * después, los que solo coinciden por marca (fallback). Así una búsqueda por
 * marca («sesderma») encuentra productos aunque el nombre no la incluya, sin
 * desplazar coincidencias directas.
 */
export function filterPublicCatalogItems<T extends PublicCatalogFilterable>(
  items: readonly T[],
  input: { query?: string; category?: string | null }
): T[] {
  const q = (input.query ?? '').trim().toLowerCase();
  const category = (input.category ?? '').trim();
  const inCategory = items.filter((item) => {
    if (!category || category === 'Todas') return true;
    const commercial = resolvePublicCatalogCategoryLabel(item.category);
    if (category === PUBLIC_CATALOG_OTROS_LABEL) {
      return commercial === null;
    }
    // Etiqueta comercial oficial o coincidencia exacta legacy (tests / maestro 8).
    return (
      commercial === category || (item.category ?? '').trim() === category
    );
  });
  if (!q) return inCategory;

  const primary: T[] = [];
  const brandOnly: T[] = [];
  for (const item of inCategory) {
    const haystack = [
      item.name,
      item.category ?? '',
      item.subcategory ?? '',
      item.sku ?? '',
      item.ean ?? '',
    ]
      .join(' ')
      .toLowerCase();
    if (haystack.includes(q)) {
      primary.push(item);
    } else if ((item.brand ?? '').toLowerCase().includes(q)) {
      brandOnly.push(item);
    }
  }
  return [...primary, ...brandOnly];
}

/** Une listas de catálogo por id (primera aparición gana). Para «Más resultados». */
export function mergePublicCatalogItems<T extends { id: string }>(
  current: readonly T[],
  incoming: readonly T[]
): T[] {
  const seen = new Set(current.map((i) => i.id));
  const out = [...current];
  for (const item of incoming) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}
