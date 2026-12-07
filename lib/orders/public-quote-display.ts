/**
 * Copy y semántica de /q: presupuesto expreso vs valoración ordinaria (histórico).
 */

import type { PublicQuoteState } from './public-quote-map.ts';

export const EXPRESS_QUOTE_BRAND = 'FarmaFácil · Presupuesto';
export const ORDINARY_VALUATION_BRAND = 'FarmaFácil · Valoración del pedido';

/** Estados en los que el cliente aún puede aceptar/rechazar (presupuesto expreso). */
export function isExpressQuoteAwaitingDecision(
  state: PublicQuoteState,
  canDecide: boolean
): boolean {
  return canDecide && state === 'awaiting_decision';
}

/** Vista de valoración / histórico sin decisión activa. */
export function isOrdinaryValuationView(
  state: PublicQuoteState,
  canDecide: boolean
): boolean {
  return !isExpressQuoteAwaitingDecision(state, canDecide);
}

export function publicQuoteStateLabel(state: PublicQuoteState): string {
  switch (state) {
    case 'awaiting_decision':
      return 'Pendiente de respuesta';
    case 'accepted':
      return 'Aceptado';
    case 'rejected':
      return 'Rechazado';
    case 'expired':
      return 'Caducado';
    case 'stale_version':
      return 'Versión actualizada';
    case 'cancelled':
      return 'Pedido cancelado';
    case 'order_in_progress':
      return 'Pedido en curso';
    case 'order_closed':
      return 'Pedido cerrado';
    default:
      return 'Estado actualizado';
  }
}

export function publicQuoteBrandLabel(
  state: PublicQuoteState,
  canDecide: boolean
): string {
  if (isExpressQuoteAwaitingDecision(state, canDecide)) {
    return EXPRESS_QUOTE_BRAND;
  }
  if (state === 'accepted' || state === 'rejected' || state === 'expired') {
    return EXPRESS_QUOTE_BRAND;
  }
  return ORDINARY_VALUATION_BRAND;
}

/** ¿Mostrar bloque caducidad? Solo en flujo expreso vivo o caducado/aceptado/rechazado. */
export function shouldShowQuoteExpiry(
  state: PublicQuoteState,
  canDecide: boolean
): boolean {
  if (isExpressQuoteAwaitingDecision(state, canDecide)) return true;
  return (
    state === 'accepted' ||
    state === 'rejected' ||
    state === 'expired' ||
    state === 'stale_version'
  );
}

/** ¿Mostrar bloque «estado de respuesta»? Nunca el guion «Decisión —». */
export function publicQuoteDecisionLabel(
  state: PublicQuoteState,
  canDecide: boolean,
  decidedAt: string | null
): string | null {
  if (isExpressQuoteAwaitingDecision(state, canDecide)) {
    return 'Pendiente de respuesta';
  }
  if (state === 'accepted') return 'Aceptado';
  if (state === 'rejected') return 'Rechazado';
  if (state === 'expired') return 'Caducado';
  if (state === 'stale_version') return 'Versión actualizada';
  if (decidedAt) {
    // Histórico con timestamp pero estado operativo cerrado.
    return null;
  }
  return null;
}
