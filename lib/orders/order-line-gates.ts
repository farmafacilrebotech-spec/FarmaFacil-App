/**
 * Visibilidad de acciones del panel (espejo de los gates de la migración 106).
 * El servidor revalida; aquí solo se decide qué mostrar.
 */

type GateInput = {
  source: string;
  status: string;
  paymentStatus: string;
};

const UNPAID_STATES = ['unpaid', 'pending_confirmation'];

/** Valoración de líneas kiosko: kiosko, sin cobrar, no cancelado/entregado. */
export function canValuateKioskLines(o: GateInput): boolean {
  return (
    o.source === 'kiosk' &&
    o.status !== 'cancelled' &&
    o.status !== 'delivered' &&
    UNPAID_STATES.includes(o.paymentStatus)
  );
}

/** «Modificar pedido»: no public_qr, sin cobrar, no cancelado/entregado. */
export function canModifyOrderLines(o: GateInput): boolean {
  return (
    o.source !== 'public_qr' &&
    o.status !== 'cancelled' &&
    o.status !== 'delivered' &&
    UNPAID_STATES.includes(o.paymentStatus)
  );
}

/** «Devolución»: cobrado/exento o entregado; no cancelado ni ya reembolsado. */
export function canRegisterOrderReturn(o: GateInput): boolean {
  if (o.status === 'cancelled' || o.paymentStatus === 'refunded') return false;
  return (
    o.paymentStatus === 'paid' ||
    o.paymentStatus === 'waived' ||
    o.status === 'delivered'
  );
}
