/**
 * Implantaciones abonadas (190 € app / 1.090 € kiosko) y compensación en presupuesto.
 */

export const IMPLANTATION_CONCEPTS = {
  app_setup: {
    key: 'app_setup' as const,
    label: 'Implantación de la aplicación',
    defaultNetCents: 19_000,
    countsAsCommercialIncome: true,
    taxBps: 2100,
  },
  kiosk_customization: {
    key: 'kiosk_customization' as const,
    label: 'Personalización del kiosko',
    defaultNetCents: 109_000,
    countsAsCommercialIncome: true,
    taxBps: 2100,
  },
  kiosk_deposit: {
    key: 'kiosk_deposit' as const,
    label: 'Fianza del kiosko (no es ingreso)',
    defaultNetCents: 68_000,
    countsAsCommercialIncome: false,
    taxBps: 0,
  },
} as const;

export type ImplantationConcept = keyof typeof IMPLANTATION_CONCEPTS;

export type ImplantationPaymentRow = {
  id: string;
  pharmacyId: string;
  concept: ImplantationConcept;
  netCents: number;
  taxCents: number;
  totalCents: number;
  amountPaidCents: number;
  appliedCents: number;
  appliedToQuoteId: string | null;
  paymentStatus: string;
  paymentDate: string;
  documentRef: string | null;
  isSimulation: boolean;
  rectificationReason: string | null;
  rectifiedAt: string | null;
};

/** Farmacias que no deben recibir pagos ni marcas de prueba. */
export const PAYMENT_PROTECTED_PHARMACY_IDS = new Set([
  '82b2bfde-f7e2-4ae8-9ee0-6b11df24400e',
  '16f7daa3-be3b-4572-a9a2-c480d8f896fe',
]);

export function implantationCharge(concept: ImplantationConcept): {
  netCents: number;
  taxCents: number;
  totalCents: number;
} {
  const def = IMPLANTATION_CONCEPTS[concept];
  const taxCents = Math.round((def.defaultNetCents * def.taxBps) / 10_000);
  return {
    netCents: def.defaultNetCents,
    taxCents,
    totalCents: def.defaultNetCents + taxCents,
  };
}

export function paymentIsOpen(status: string): boolean {
  return status !== 'void' && status !== 'refunded';
}

/** Importe pendiente de compensar (no re-cobrar). */
export function implantationPendingCents(row: {
  amountPaidCents: number;
  appliedCents: number;
}): number {
  return Math.max(0, row.amountPaidCents - row.appliedCents);
}

export type ConceptMoneySummary = {
  concept: ImplantationConcept;
  label: string;
  netCents: number;
  taxCents: number;
  totalCents: number;
  paidCents: number;
  pendingCents: number;
  excessCents: number;
  activeCount: number;
};

/**
 * Compara el cobro previsto (base + IVA) con el dinero registrado.
 * No resta la base de 190 € contra un abono que ya incluye IVA.
 */
export function summarizeConceptPayments(input: {
  concept: ImplantationConcept;
  payments: Array<{
    concept: string;
    paymentStatus: string;
    amountPaidCents: number;
    isSimulation?: boolean;
  }>;
  includeSimulation: boolean;
}): ConceptMoneySummary {
  const charge = implantationCharge(input.concept);
  const active = input.payments.filter(
    (row) =>
      row.concept === input.concept &&
      paymentIsOpen(row.paymentStatus) &&
      (input.includeSimulation || row.isSimulation !== true)
  );
  const paidCents = active.reduce(
    (sum, row) => sum + Math.max(0, row.amountPaidCents),
    0
  );
  return {
    concept: input.concept,
    label: IMPLANTATION_CONCEPTS[input.concept].label,
    netCents: charge.netCents,
    taxCents: charge.taxCents,
    totalCents: charge.totalCents,
    paidCents,
    pendingCents: Math.max(0, charge.totalCents - paidCents),
    excessCents: Math.max(0, paidCents - charge.totalCents),
    activeCount: active.length,
  };
}

/**
 * Base compensable en un presupuesto. Ignora anulados y fianzas.
 * Las simulaciones solo entran si el presupuesto es de una farmacia de pruebas.
 * No deja que un pago duplicado compense más de una vez la base del concepto.
 */
export function compensableImplantationRows<
  T extends {
    id: string;
    concept: string;
    paymentStatus: string;
    netCents: number;
    appliedCents: number;
    isSimulation?: boolean;
    countsAsCommercialIncome?: boolean;
  },
>(
  rows: T[],
  options?: { includeSimulation?: boolean }
): Array<{ id: string; pendingCents: number; concept: ImplantationConcept }> {
  const includeSimulation = options?.includeSimulation === true;
  const used = new Map<string, number>();
  const out: Array<{
    id: string;
    pendingCents: number;
    concept: ImplantationConcept;
  }> = [];
  for (const row of rows) {
    if (!paymentIsOpen(row.paymentStatus)) continue;
    if (row.isSimulation) {
      if (!includeSimulation) continue;
    } else if (row.countsAsCommercialIncome === false) {
      continue;
    }
    if (!(row.concept in IMPLANTATION_CONCEPTS)) continue;
    const concept = row.concept as ImplantationConcept;
    if (concept === 'kiosk_deposit') continue;
    const cap = IMPLANTATION_CONCEPTS[concept].defaultNetCents;
    const already = used.get(concept) ?? 0;
    const room = Math.max(0, row.netCents - row.appliedCents);
    const take = Math.min(room, Math.max(0, cap - already));
    if (take <= 0) continue;
    used.set(concept, already + take);
    out.push({ id: row.id, pendingCents: take, concept });
  }
  return out;
}

/**
 * Compensa implantaciones en el pago inicial del presupuesto.
 * No trata el abono como descuento comercial genérico.
 */
export function applyImplantationCompensation(input: {
  initialNetCents: number;
  payments: Array<{ id: string; pendingCents: number }>;
}): {
  originalInitialNetCents: number;
  compensatedCents: number;
  pendingInitialNetCents: number;
  allocations: Array<{ paymentId: string; appliedCents: number }>;
} {
  let remaining = Math.max(0, input.initialNetCents);
  const allocations: Array<{ paymentId: string; appliedCents: number }> = [];
  let compensated = 0;
  for (const p of input.payments) {
    if (remaining <= 0) break;
    const use = Math.min(remaining, Math.max(0, p.pendingCents));
    if (use <= 0) continue;
    allocations.push({ paymentId: p.id, appliedCents: use });
    compensated += use;
    remaining -= use;
  }
  return {
    originalInitialNetCents: input.initialNetCents,
    compensatedCents: compensated,
    pendingInitialNetCents: remaining,
    allocations,
  };
}
