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
  estimatedPrefix: 'Est.',
  estimatedTotal: 'Total estimado',
  valuedSubtotal: 'Subtotal valorado',
  /** Ticket térmico / pantallas cliente: texto de importe no cerrado. */
  definitivePending: 'Importe definitivo pendiente de valoración',
  free: 'Gratis',
} as const;

/**
 * Semántica de línea de pedido:
 * - unknown: sin PVP usable (pendiente real)
 * - estimated: PVP de catálogo orientativo (price_pending + unit_price > 0)
 * - confirmed: valorado por la farmacia
 * - free: 0 € confirmado expresamente
 */
export type OrderLinePriceKind =
  | 'unknown'
  | 'estimated'
  | 'confirmed'
  | 'free';

export function classifyOrderLinePrice(item: {
  unitPrice: number | null | undefined;
  pricePending?: boolean | null;
}): OrderLinePriceKind {
  const p = item.unitPrice;
  const valid = p != null && Number.isFinite(p) && p >= 0;

  if (item.pricePending === false) {
    if (!valid || (p as number) < 0) return 'unknown';
    if ((p as number) === 0) return 'free';
    return 'confirmed';
  }

  if (item.pricePending === true) {
    if (valid && (p as number) > 0) return 'estimated';
    return 'unknown';
  }

  // Legacy / columna ausente: 0 → unknown; >0 → confirmed (histórico).
  if (!valid || (p as number) <= 0) return 'unknown';
  return 'confirmed';
}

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
 * Línea de pedido: ¿precio aún no confirmado por la farmacia?
 * Incluye desconocido y estimado (orientativo de catálogo).
 */
export function isOrderLinePricePending(item: {
  unitPrice: number | null | undefined;
  pricePending?: boolean | null;
}): boolean {
  const kind = classifyOrderLinePrice(item);
  return kind === 'unknown' || kind === 'estimated';
}

/** Etiqueta de precio unitario (Gratis / Pendiente / Est. € / €). */
export function formatOrderLinePriceLabel(item: {
  unitPrice: number | null | undefined;
  pricePending?: boolean | null;
}): string {
  const kind = classifyOrderLinePrice(item);
  if (kind === 'unknown') return PRICE_COPY.pendingValuation;
  if (kind === 'estimated') {
    return `${PRICE_COPY.estimatedPrefix} ${formatEuroLocal(item.unitPrice as number)}`;
  }
  if (kind === 'free') return PRICE_COPY.free;
  return formatEuroLocal(item.unitPrice as number);
}

/** Etiqueta de importe de línea (usa lineTotal si hay estimado/confirmado). */
export function formatOrderLineAmountLabel(
  item: {
    unitPrice: number | null | undefined;
    lineTotal?: number | null;
    pricePending?: boolean | null;
  },
  formatMoney: (n: number) => string = formatEuroLocal
): string {
  const kind = classifyOrderLinePrice(item);
  if (kind === 'unknown') return PRICE_COPY.pendingValuation;
  if (kind === 'free') return PRICE_COPY.free;
  const amount =
    item.lineTotal != null && Number.isFinite(item.lineTotal)
      ? (item.lineTotal as number)
      : (item.unitPrice as number);
  if (kind === 'estimated') {
    return `${PRICE_COPY.estimatedPrefix} ${formatMoney(amount)}`;
  }
  return formatMoney(amount);
}

/** Etiqueta en carrito / pedido / ticket. */
export function formatLinePriceLabel(
  price: number | null | undefined
): string {
  if (isPricePending(price)) return PRICE_COPY.pendingValuation;
  return formatEuroLocal(price as number);
}
