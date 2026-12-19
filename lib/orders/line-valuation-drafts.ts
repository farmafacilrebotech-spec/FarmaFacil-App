/**
 * Borradores de valoración public_qr a partir de líneas del pedido.
 * Precarga PVP conocido (estimado de catálogo) para no obligar a reintroducirlo.
 */

export type LineValuationDraft = {
  availability: 'pending' | 'available' | 'unavailable';
  unitPrice: string;
  staffNote: string;
};

export type LineValuationDraftSource = {
  id: string;
  unitPrice: number;
  availabilityStatus?: string | null;
  staffNote?: string | null;
  /** false = confirmado (0 = gratis). true/ausente con PVP > 0 = orientativo. */
  pricePending?: boolean | null;
};

/**
 * Semilla del formulario de valoración.
 * - Precio > 0 conocido → precarga el importe y sugiere «Disponible».
 * - Gratis confirmado (available + pricePending false + 0) → precarga «0».
 * - Sin precio → disponibilidad pendiente e importe vacío.
 */
export function draftsFromOrderItems(
  items: readonly LineValuationDraftSource[]
): Record<string, LineValuationDraft> {
  const next: Record<string, LineValuationDraft> = {};
  for (const item of items) {
    const price = Number(item.unitPrice);
    const hasKnownPrice = Number.isFinite(price) && price > 0;
    const confirmedFree =
      item.availabilityStatus === 'available' &&
      item.pricePending === false &&
      Number.isFinite(price) &&
      price === 0;

    let availability: LineValuationDraft['availability'];
    if (
      item.availabilityStatus === 'available' ||
      item.availabilityStatus === 'unavailable'
    ) {
      availability = item.availabilityStatus;
    } else if (hasKnownPrice) {
      availability = 'available';
    } else {
      availability = 'pending';
    }

    let unitPrice = '';
    if (availability === 'unavailable') {
      unitPrice = '';
    } else if (hasKnownPrice) {
      unitPrice = price.toFixed(2);
    } else if (confirmedFree) {
      unitPrice = '0';
    }

    next[item.id] = {
      availability,
      unitPrice,
      staffNote: item.staffNote ?? '',
    };
  }
  return next;
}
