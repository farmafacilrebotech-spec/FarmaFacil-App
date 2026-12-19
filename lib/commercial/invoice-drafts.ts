/**
 * Borradores / simulación de facturación SaaS (migración 136).
 * No emite factura fiscal ni cobra. Reutiliza importes del snapshot del presupuesto.
 */

import type { CommercialQuoteSnapshot } from './quote-types.ts';

export const INVOICE_DRAFT_KINDS = [
  'recurring',
  'implantation_app',
  'implantation_kiosk',
  'initial',
  'kiosk_fee',
  'adjustment',
] as const;

export type InvoiceDraftKind = (typeof INVOICE_DRAFT_KINDS)[number];

export const INVOICE_DRAFT_STATUSES = [
  'draft',
  'preview',
  'simulated',
  'void',
] as const;

export type InvoiceDraftLifecycle = (typeof INVOICE_DRAFT_STATUSES)[number];

export const INVOICE_DRAFT_KIND_LABELS: Record<InvoiceDraftKind, string> = {
  recurring: 'Cuota recurrente',
  implantation_app: 'Implantación app (ya abonada)',
  implantation_kiosk: 'Personalización kiosko (ya abonada)',
  initial: 'Pago inicial / alta',
  kiosk_fee: 'Cuota kiosko',
  adjustment: 'Ajuste',
};

export const INVOICE_DRAFT_STATUS_LABELS: Record<InvoiceDraftLifecycle, string> =
  {
    draft: 'Borrador',
    preview: 'Vista previa',
    simulated: 'Simulado',
    void: 'Anulado',
  };

export type InvoiceDraftLine = {
  code: string;
  description: string;
  quantity: number;
  unitNetCents: number;
  lineNetCents: number;
  taxCents: number;
  grossCents: number;
};

export type BuiltInvoiceDraft = {
  draftKind: InvoiceDraftKind;
  currency: string;
  netCents: number;
  taxCents: number;
  totalCents: number;
  vatBps: number;
  periodStart: string | null;
  periodEnd: string | null;
  billingYear: number | null;
  lines: InvoiceDraftLine[];
  economics: Record<string, unknown>;
  missingFields: string[];
  notes: string | null;
};

function taxFromNet(netCents: number, vatBps: number): number {
  return Math.round((Math.max(0, netCents) * vatBps) / 10_000);
}

function addMonthsIso(isoDate: string, months: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

function line(
  code: string,
  description: string,
  quantity: number,
  unitNetCents: number,
  vatBps: number
): InvoiceDraftLine {
  const lineNetCents = Math.round(quantity * unitNetCents);
  const taxCents = taxFromNet(lineNetCents, vatBps);
  return {
    code,
    description,
    quantity,
    unitNetCents,
    lineNetCents,
    taxCents,
    grossCents: lineNetCents + taxCents,
  };
}

function sumLines(lines: InvoiceDraftLine[]): {
  netCents: number;
  taxCents: number;
  totalCents: number;
} {
  const netCents = lines.reduce((a, l) => a + l.lineNetCents, 0);
  const taxCents = lines.reduce((a, l) => a + l.taxCents, 0);
  return { netCents, taxCents, totalCents: netCents + taxCents };
}

/**
 * Periodo de facturación a partir de periodicidad del presupuesto.
 * Año 1: firstYear*; años posteriores: laterYearsRecurringNetCents + kiosk.
 */
export function buildRecurringInvoiceDraft(input: {
  snapshot: CommercialQuoteSnapshot;
  periodStart: string;
  billingYear?: number;
  issuerComplete: boolean;
  pharmacyBillingComplete: boolean;
}): BuiltInvoiceDraft {
  const s = input.snapshot;
  const vatBps = s.vatBps;
  const year = input.billingYear ?? new Date(input.periodStart).getUTCFullYear();
  const months = s.interval === 'annual' ? 12 : 1;
  const periodEnd = addMonthsIso(input.periodStart, months);
  // Restar 1 día al end exclusivo → inclusive end-1 via ISO date math
  const endDate = new Date(`${periodEnd}T12:00:00Z`);
  endDate.setUTCDate(endDate.getUTCDate() - 1);
  const periodEndInclusive = endDate.toISOString().slice(0, 10);

  const isFirstYear = year <= new Date(input.periodStart).getUTCFullYear();
  const planNet = isFirstYear
    ? s.breakdown.planRecurringCents
    : Math.max(
        0,
        s.breakdown.laterYearsRecurringNetCents -
          s.breakdown.kioskLicenseRecurringCents
      );
  const kioskNet = s.breakdown.kioskLicenseRecurringCents;

  const lines: InvoiceDraftLine[] = [
    line(
      'saas_plan',
      `Cuota plan ${s.planName} (${s.interval === 'annual' ? 'anual' : 'mensual'})`,
      1,
      planNet,
      vatBps
    ),
  ];
  if (s.kioskCount > 0 && kioskNet > 0) {
    lines.push(
      line(
        'kiosk_license',
        `Cuota kiosko × ${s.kioskCount}`,
        1,
        kioskNet,
        vatBps
      )
    );
  }

  const totals = sumLines(lines);
  const missing: string[] = [];
  if (!input.issuerComplete) missing.push('issuer_legal_incomplete');
  if (!input.pharmacyBillingComplete) missing.push('pharmacy_billing_incomplete');

  return {
    draftKind: 'recurring',
    currency: 'EUR',
    ...totals,
    vatBps,
    periodStart: input.periodStart,
    periodEnd: periodEndInclusive,
    billingYear: year,
    lines,
    economics: {
      interval: s.interval,
      cohortPricing: s.cohortPricing,
      saasAnnualDiscountBps: s.saasAnnualDiscountBps,
      planRecurringCents: s.breakdown.planRecurringCents,
      laterYearsRecurringNetCents: s.breakdown.laterYearsRecurringNetCents,
      kioskLicenseRecurringCents: kioskNet,
      firstYear: isFirstYear,
      simulationOnly: true,
    },
    missingFields: missing,
    notes:
      'BORRADOR / SIMULACIÓN. No constituye factura ni autoriza cobro ni domiciliación.',
  };
}

export function buildInitialInvoiceDraft(input: {
  snapshot: CommercialQuoteSnapshot;
  issuerComplete: boolean;
  pharmacyBillingComplete: boolean;
  periodStart?: string | null;
}): BuiltInvoiceDraft {
  const s = input.snapshot;
  const vatBps = s.vatBps;
  const lines: InvoiceDraftLine[] = [];

  if (s.includeAppSignupFee && s.appSignupFeeCents > 0) {
    lines.push(
      line(
        'app_signup',
        'Alta / implantación aplicación',
        1,
        s.appSignupFeeCents,
        vatBps
      )
    );
  }
  if (s.hardwareCents > 0) {
    lines.push(
      line(
        'kiosk_customization',
        `Personalización kiosko × ${Math.max(1, s.kioskCount)}`,
        1,
        s.hardwareCents,
        vatBps
      )
    );
  }

  // Compensación ya abonada: línea negativa informativa
  const compensated = s.implantationCompensation?.compensatedCents ?? 0;
  if (compensated > 0) {
    lines.push(
      line(
        'implantation_credit',
        'Compensación implantaciones ya abonadas',
        1,
        -compensated,
        vatBps
      )
    );
  }

  if (lines.length === 0) {
    lines.push(
      line(
        'initial_net',
        'Pago inicial según presupuesto',
        1,
        s.breakdown.oneTimeNetCents,
        vatBps
      )
    );
  }

  const totals = sumLines(lines);
  const missing: string[] = [];
  if (!input.issuerComplete) missing.push('issuer_legal_incomplete');
  if (!input.pharmacyBillingComplete) missing.push('pharmacy_billing_incomplete');

  return {
    draftKind: 'initial',
    currency: 'EUR',
    ...totals,
    vatBps,
    periodStart: input.periodStart ?? null,
    periodEnd: null,
    billingYear: input.periodStart
      ? new Date(input.periodStart).getUTCFullYear()
      : null,
    lines,
    economics: {
      oneTimeNetCents: s.breakdown.oneTimeNetCents,
      implantationCompensation: s.implantationCompensation ?? null,
      simulationOnly: true,
    },
    missingFields: missing,
    notes:
      'BORRADOR / SIMULACIÓN del pago inicial. No factura fiscal ni cobro real.',
  };
}

export function buildKioskFeeDraft(input: {
  snapshot: CommercialQuoteSnapshot;
  periodStart: string;
  issuerComplete: boolean;
  pharmacyBillingComplete: boolean;
}): BuiltInvoiceDraft {
  const s = input.snapshot;
  const vatBps = s.vatBps;
  const months = s.interval === 'annual' ? 12 : 1;
  const periodEnd = addMonthsIso(input.periodStart, months);
  const endDate = new Date(`${periodEnd}T12:00:00Z`);
  endDate.setUTCDate(endDate.getUTCDate() - 1);

  const lines = [
    line(
      'kiosk_fee',
      `Cuota independiente kiosko × ${s.kioskCount}`,
      1,
      s.breakdown.kioskLicenseRecurringCents,
      vatBps
    ),
  ];
  const totals = sumLines(lines);
  const missing: string[] = [];
  if (!input.issuerComplete) missing.push('issuer_legal_incomplete');
  if (!input.pharmacyBillingComplete) missing.push('pharmacy_billing_incomplete');

  return {
    draftKind: 'kiosk_fee',
    currency: 'EUR',
    ...totals,
    vatBps,
    periodStart: input.periodStart,
    periodEnd: endDate.toISOString().slice(0, 10),
    billingYear: new Date(input.periodStart).getUTCFullYear(),
    lines,
    economics: {
      kioskCount: s.kioskCount,
      kioskLicenseMonthlyCents: s.kioskLicenseMonthlyCents,
      simulationOnly: true,
    },
    missingFields: missing,
    notes: 'BORRADOR cuota kiosko. Simulación sin cobro.',
  };
}

export function pharmacyBillingIsComplete(snap: {
  legalName?: string | null;
  taxId?: string | null;
  fiscalAddressLine?: string | null;
}): boolean {
  return Boolean(
    snap.legalName?.trim() &&
      snap.taxId?.trim() &&
      snap.fiscalAddressLine?.trim()
  );
}

export function formatCentsEs(cents: number): string {
  return new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'EUR',
  }).format(cents / 100);
}
