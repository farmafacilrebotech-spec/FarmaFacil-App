/**
 * Semántica de precios de catálogo (kiosko, QR, panel).
 *
 * Importante: en BD `pharmacy_products.price` es NOT NULL DEFAULT 0.
 * Un 0 técnico NO implica producto gratuito — se trata como precio no informado
 * salvo que exista una señal explícita de gratuidad (hoy no hay flag).
 */

export const PRICE_COPY = {
  consultPrice: 'Consultar precio',
  pendingValuation: 'Pendiente de valoración',
  valuedSubtotal: 'Subtotal valorado',
  /** Ticket térmico / pantallas cliente: texto de importe no cerrado. */
  definitivePending: 'Importe definitivo pendiente de valoración',
  free: 'Gratis',
} as const;

export type PricePresence = 'informed' | 'pending' | 'free';

/**
 * Interpreta un precio numérico/nullable de catálogo.
 * - null / undefined / NaN / < 0 → pending
 * - exactamente 0 → pending (no gratuito implícito)
 * - > 0 → informed
 */
export function classifyCatalogPrice(
  price: number | null | undefined
): PricePresence {
  if (price == null || !Number.isFinite(price) || price < 0) return 'pending';
  if (price === 0) return 'pending';
  return 'informed';
}

export function isPriceInformed(price: number | null | undefined): boolean {
  return classifyCatalogPrice(price) === 'informed';
}

export function isPricePending(price: number | null | undefined): boolean {
  return classifyCatalogPrice(price) === 'pending';
}

function formatEuroLocal(amount: number): string {
  try {
    return new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: 'EUR',
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} €`;
  }
}

/** Etiqueta de precio en catálogo (cliente). */
export function formatCatalogPriceLabel(
  price: number | null | undefined,
  opts?: { generic?: boolean }
): string {
  if (opts?.generic) return PRICE_COPY.consultPrice;
  if (isPricePending(price)) return PRICE_COPY.consultPrice;
  return formatEuroLocal(price as number);
}

/**
 * Línea de pedido: ¿precio sin valorar?
 * - pricePending === false → informado (0 € = «Gratis» expreso, mig. 106).
 * - pricePending === true → pendiente.
 * - pricePending undefined (legacy / columna ausente) → regla de catálogo
 *   (0 o inválido = pendiente).
 */
export function isOrderLinePricePending(item: {
  unitPrice: number | null | undefined;
  pricePending?: boolean | null;
}): boolean {
  if (item.pricePending === false) {
    const p = item.unitPrice;
    // Un precio no numérico/negativo nunca cuenta como informado.
    return p == null || !Number.isFinite(p) || p < 0;
  }
  if (item.pricePending === true) return true;
  return isPricePending(item.unitPrice);
}

/** Etiqueta de precio unitario de una línea de pedido (Gratis / Pendiente / €). */
export function formatOrderLinePriceLabel(item: {
  unitPrice: number | null | undefined;
  pricePending?: boolean | null;
}): string {
  if (isOrderLinePricePending(item)) return PRICE_COPY.pendingValuation;
  if (item.unitPrice === 0) return PRICE_COPY.free;
  return formatEuroLocal(item.unitPrice as number);
}

/** Etiqueta en carrito / pedido / ticket. */
export function formatLinePriceLabel(
  price: number | null | undefined
): string {
  if (isPricePending(price)) return PRICE_COPY.pendingValuation;
  return formatEuroLocal(price as number);
}
