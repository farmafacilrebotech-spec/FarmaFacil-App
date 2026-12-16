/**
 * Preparación comercial de farmacias (piloto ready, sin activar reloj).
 * Reglas puras: elegibilidad, presupuestos de referencia y sugerencia de plan.
 */

import type {
  CommercialQuoteListItem,
  CommercialQuoteStatus,
  QuotePharmacyOption,
} from './quote-types.ts';
import type { PilotTrialPlanSku } from './pilots-queries.ts';

export type CommercialPrepMode = 'existing' | 'new';

export type PrepEligibilityInput = {
  pharmacyStatus: string | null | undefined;
  planKey?: string | null;
  /** Estado del piloto abierto (si existe). */
  openTrialStatus?: string | null;
  /** Hay suscripción corriente (trialing/active/past_due/paused). */
  hasCurrentSubscription?: boolean;
};

const VIGENTE_QUOTE_STATUSES = new Set<CommercialQuoteStatus>([
  'draft',
  'sent',
  'accepted',
]);

/**
 * Farmacias registradas (u otras sin suscripción/piloto activo) elegibles
 * para preparar piloto. No prepara suspendidas/archivadas ni con piloto en curso.
 */
export function isPharmacyEligibleForCommercialPrep(
  input: PrepEligibilityInput
): boolean {
  const status = (input.pharmacyStatus ?? '').trim().toLowerCase();
  if (status === 'suspended' || status === 'archived') return false;
  if (input.hasCurrentSubscription) return false;
  const trial = (input.openTrialStatus ?? '').trim().toLowerCase();
  if (trial === 'active' || trial === 'extended') return false;
  return true;
}

export function filterPharmaciesEligibleForCommercialPrep(
  pharmacies: QuotePharmacyOption[],
  opts: {
    openTrialsByPharmacyId?: Map<string, string>;
    currentSubscriptionPharmacyIds?: Set<string>;
  } = {}
): QuotePharmacyOption[] {
  const trials = opts.openTrialsByPharmacyId ?? new Map();
  const subs = opts.currentSubscriptionPharmacyIds ?? new Set();
  return pharmacies.filter((p) =>
    isPharmacyEligibleForCommercialPrep({
      pharmacyStatus: p.status ?? null,
      planKey: p.planKey ?? null,
      openTrialStatus: trials.get(p.id) ?? null,
      hasCurrentSubscription: subs.has(p.id),
    })
  );
}

/** Presupuestos vigentes asociados a una farmacia (no exige aceptado). */
export function listVigenteQuotesForPharmacy(
  quotes: CommercialQuoteListItem[],
  pharmacyId: string
): CommercialQuoteListItem[] {
  const id = pharmacyId.trim();
  if (!id) return [];
  return quotes
    .filter(
      (q) =>
        q.pharmacyId === id && VIGENTE_QUOTE_STATUSES.has(q.status)
    )
    .slice()
    .sort((a, b) => {
      const ta = Date.parse(a.updatedAt) || 0;
      const tb = Date.parse(b.updatedAt) || 0;
      return tb - ta;
    });
}

/** Mapea SKU / planId de presupuesto → plan de prueba editable. */
export function trialPlanSkuFromQuotePlan(
  planOrSku: string | null | undefined
): PilotTrialPlanSku | null {
  const raw = (planOrSku ?? '').trim().toLowerCase();
  if (!raw) return null;
  if (
    raw === 'general' ||
    raw === 'starter' ||
    raw === 'plan_general'
  ) {
    return 'general';
  }
  if (
    raw === 'personalized' ||
    raw === 'personalizado' ||
    raw === 'plan_personalizado'
  ) {
    return 'personalized';
  }
  if (
    raw === 'ai_personalized' ||
    raw === 'asistente_ia_personalizado' ||
    raw === 'ia' ||
    raw === 'ai'
  ) {
    return 'ai_personalized';
  }
  return null;
}

export function suggestTrialPlanFromQuote(
  quote: CommercialQuoteListItem | null | undefined
): PilotTrialPlanSku | null {
  if (!quote) return null;
  return (
    trialPlanSkuFromQuotePlan(quote.commercialSkuKey) ??
    trialPlanSkuFromQuotePlan(quote.snapshot?.planId) ??
    null
  );
}
