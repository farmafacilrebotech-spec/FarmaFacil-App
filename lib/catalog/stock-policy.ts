/**
 * Política FarmaFácil: el stock físico es independiente de la visibilidad.
 *
 * FarmaFácil no sustituye al programa de gestión de la farmacia.
 * El stock no archiva ni borra productos: la farmacia sigue viéndolos y editándolos.
 * En el catálogo personalizado, el cliente (móvil, kiosko y asistente) no ve
 * los productos propios con stock cero. El catálogo genérico no usa esta regla.
 * No se muestran cantidades de stock al cliente ni mensajes de «agotado».
 * No se genera stock negativo al solicitar bajo pedido.
 *
 * Nota BD: `pharmacy_products.stock` es NOT NULL DEFAULT 0 (migración 020).
 * La semántica comercial vive en `availability_status` (migración 140):
 *   available → En stock
 *   on_request → Disponible bajo pedido (stock informado = 0)
 *   confirm_with_pharmacy → Consultar disponibilidad (stock no informado)
 *   unavailable → oculto a solicitud (decisión manual)
 */

export const KIOSK_REQUEST_MAX_QTY = 99;

export type ProductAvailabilityStatus =
  | 'available'
  | 'on_request'
  | 'confirm_with_pharmacy'
  | 'unavailable';

/** Mensajes aprobados hacia el cliente / kiosko / QR / asistente. */
export const CLIENT_AVAILABILITY_COPY = {
  inStock: 'En stock',
  onRequest: 'Disponible bajo pedido',
  askAvailability: 'Consultar disponibilidad',
  unavailable: 'No disponible',
  /** @deprecated usar inStock / onRequest / askAvailability */
  requestable: 'Disponible bajo pedido',
  pharmacyWillConfirm:
    'Tu farmacia te confirmará cuándo puedes recogerlo. No implica disponibilidad inmediata.',
  genericConfirm: 'Consultar disponibilidad',
  genericUnavailable: 'No disponible como solicitud genérica',
} as const;

/**
 * Tope de unidades en carrito/solicitud. El inventario FarmaFácil no limita.
 */
export function requestMaxQuantity(_stock?: number | null): number {
  return KIOSK_REQUEST_MAX_QTY;
}

/**
 * Un producto propio publicable (activo) es solicitabile con independencia del stock.
 */
export function isStockBlockingAvailability(
  _stock: number | null | undefined
): boolean {
  return false;
}

/**
 * Catálogo personalizado hacia el cliente.
 * Stock 0 o no informado oculta el producto propio. No borra la fila.
 * Genéricos y demo no usan esta regla.
 */
export function ownCatalogProductVisibleToCustomer(input: {
  source: string | null | undefined;
  stock: number | null | undefined;
}): boolean {
  if (input.source !== 'manual' && input.source !== 'import') return true;
  if (input.stock == null) return false;
  return input.stock > 0;
}

/**
 * Resuelve availability_status a partir del stock informado en import/edición.
 * No fuerza `unavailable` (eso es decisión manual de ocultar).
 */
export function resolveAvailabilityFromStock(input: {
  stockProvided: boolean;
  stock: number | null | undefined;
  /** Si el producto ya está oculto manualmente, se conserva. */
  keepUnavailable?: boolean;
}): ProductAvailabilityStatus {
  if (input.keepUnavailable) return 'unavailable';
  if (!input.stockProvided || input.stock == null) {
    return 'confirm_with_pharmacy';
  }
  if (input.stock > 0) return 'available';
  return 'on_request';
}

/**
 * Copy de disponibilidad comercial (sin cantidades ni «agotado»).
 */
export function formatClientAvailabilityMessage(options?: {
  generic?: boolean;
  unavailable?: boolean;
  availabilityStatus?: string | null;
  stock?: number | null;
  stockInformed?: boolean;
}): string {
  if (options?.unavailable || options?.availabilityStatus === 'unavailable') {
    return options?.generic
      ? CLIENT_AVAILABILITY_COPY.genericUnavailable
      : CLIENT_AVAILABILITY_COPY.unavailable;
  }
  if (options?.generic) {
    return CLIENT_AVAILABILITY_COPY.genericConfirm;
  }

  const status = options?.availabilityStatus;
  if (status === 'available') return CLIENT_AVAILABILITY_COPY.inStock;
  if (status === 'on_request') return CLIENT_AVAILABILITY_COPY.onRequest;
  if (status === 'confirm_with_pharmacy') {
    return CLIENT_AVAILABILITY_COPY.askAvailability;
  }

  // Fallback sin status: stock informado.
  if (options?.stockInformed === false) {
    return CLIENT_AVAILABILITY_COPY.askAvailability;
  }
  if (options?.stock != null && options.stock > 0) {
    return CLIENT_AVAILABILITY_COPY.inStock;
  }
  if (options?.stockInformed === true && options.stock === 0) {
    return CLIENT_AVAILABILITY_COPY.onRequest;
  }
  return CLIENT_AVAILABILITY_COPY.askAvailability;
}

/** True si el estado permite solicitar (no oculta el producto). */
export function isRequestableAvailabilityStatus(
  status: string | null | undefined
): boolean {
  return status !== 'unavailable';
}
