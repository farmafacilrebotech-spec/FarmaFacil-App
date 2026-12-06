/**
 * Estados de presupuesto public_qr para dashboard (R4).
 * Espejo de reglas SQL 062; pure / testeable.
 */

export const QUOTE_BUDGET_STATUSES = [
  'pending_valuation',
  'pending_acceptance',
  'valued_ready',
  'accepted',
  'rejected',
  'expired',
  'legacy',
  'not_applicable',
] as const;

export type QuoteBudgetStatus = (typeof QUOTE_BUDGET_STATUSES)[number];

export const QUOTE_BUDGET_STATUS_LABELS: Record<QuoteBudgetStatus, string> = {
  pending_valuation: 'Pendiente de valoración',
  pending_acceptance: 'Pendiente de aceptación',
  valued_ready: 'Valorado — listo para preparar',
  accepted: 'Aceptado',
  rejected: 'Rechazado',
  expired: 'Caducado',
  legacy: 'Histórico (total)',
  not_applicable: '—',
};

export function deriveQuoteBudgetStatus(input: {
  source: string;
  quoteLegacyTotalOnly?: boolean | null;
  linesValuedAt: string | null;
  customerAcceptedAt: string | null;
  customerRejectedAt?: string | null;
  quoteExpiresAt?: string | null;
  nowMs?: number;
}): QuoteBudgetStatus {
  if (input.source !== 'public_qr') return 'not_applicable';
  if (input.quoteLegacyTotalOnly === true) return 'legacy';

  if (input.customerRejectedAt) return 'rejected';
  if (input.customerAcceptedAt) return 'accepted';

  if (!input.linesValuedAt) return 'pending_valuation';

  // Regla de producto (mig. 126): valorado sin aceptación NO bloquea preparar.
  // La aceptación por enlace es opcional; la caducidad del enlace no bloquea.
  // `pending_acceptance` / `expired` quedan en el tipo por compatibilidad con
  // datos y etiquetas históricas, pero ya no se derivan aquí.
  return 'valued_ready';
}

/** ¿Puede el staff emitir/copiar enlace (opcional, no bloquea preparar)? */
export function canIssueQuoteLink(input: {
  source: string;
  quoteLegacyTotalOnly?: boolean | null;
  linesValuedAt: string | null;
  customerAcceptedAt: string | null;
  customerRejectedAt?: string | null;
  quoteExpiresAt?: string | null;
  status: string;
  nowMs?: number;
}): boolean {
  if (input.source !== 'public_qr') return false;
  if (input.quoteLegacyTotalOnly === true) return false;
  if (!input.linesValuedAt) return false;
  if (input.customerAcceptedAt || input.customerRejectedAt) return false;
  if (input.status === 'cancelled' || input.status === 'delivered') return false;
  const derived = deriveQuoteBudgetStatus(input);
  return derived === 'valued_ready' || derived === 'pending_acceptance';
}

/** ¿Requiere flag de revisión explícita para valorar? */
export function valuationNeedsExplicitRevision(input: {
  source: string;
  customerAcceptedAt: string | null;
  status: string;
}): boolean {
  return (
    input.source === 'public_qr' &&
    input.customerAcceptedAt != null &&
    input.status === 'request_pending'
  );
}

export function valuationLockedByStatus(status: string): boolean {
  return status === 'preparing' || status === 'ready' || status === 'delivered';
}
