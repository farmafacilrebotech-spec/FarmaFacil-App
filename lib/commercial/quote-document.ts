import {
  PILOT_DEPOSIT_FISCAL_NOTE,
  contractQuoteAfterPilot,
  pilotOpening,
} from '@/lib/commercial/pilot-economics';
import {
  calculateQuote,
  applyBps,
  formatCentsEur,
  getPlan,
  KIOSK_USAGE_FEE_LABEL_ES,
  type BillingInterval,
  type CommercialPlanId,
  type CommercialTariffConfig,
  type SaasCohortPricing,
  type SimulatorBreakdown,
} from '@/lib/tarifas';
import { commercialPlanLabel } from '@/lib/commercial/commercial-plan-labels';
import {
  QUOTE_LOGO_PUBLIC_PATH,
  renderCommercialQuoteHtmlFromSnapshot,
} from '@/lib/commercial/quote-template-html';
import {
  DEFAULT_COMMERCIAL_CONDITIONS,
  DEFAULT_QUOTE_VALIDITY_DAYS,
  type CommercialQuoteLineInput,
  type CommercialQuotePaymentMethod,
  type CommercialQuoteSnapshot,
  type QuoteSnapshotIssuer,
  type QuoteSnapshotPartyFiscal,
} from '@/lib/commercial/quote-types';

export type BuildQuoteDocumentInput = {
  config: CommercialTariffConfig;
  clientName: string;
  contactName: string;
  contactEmail: string;
  pharmacyId: string | null;
  pharmacyName: string | null;
  planId: CommercialPlanId;
  interval: BillingInterval;
  cohortPricing: SaasCohortPricing;
  kioskCount: number;
  onsiteInstallIncluded: boolean;
  pilotIncludesKiosk?: boolean;
  /** Presupuesto de contratación que viene de un piloto ya iniciado. */
  priorPilot?: 'none' | 'app' | 'app_kiosk';
  notes?: string | null;
  validUntil?: string | null;
  validityDays?: number;
  paymentMethod?: CommercialQuotePaymentMethod | '' | null;
  billingPeriodicity?: BillingInterval | null;
  recipientFiscal?: QuoteSnapshotPartyFiscal | null;
  issuer?: QuoteSnapshotIssuer | null;
};

export function defaultValidUntilIso(
  days = DEFAULT_QUOTE_VALIDITY_DAYS
): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function buildQuoteBreakdown(
  input: BuildQuoteDocumentInput
): SimulatorBreakdown {
  const isPilot = input.planId === 'pilot';
  const quote = calculateQuote(input.config, {
    planId: input.planId,
    interval: input.interval,
    kioskCount: isPilot ? 0 : input.kioskCount,
    onsiteInstallIncluded: isPilot ? false : input.onsiteInstallIncluded,
    cohortPricing: isPilot ? 'normal' : input.cohortPricing,
    includeAppSignupFee: true,
    pilotIncludesKiosk: isPilot && input.pilotIncludesKiosk === true,
  });
  const prior = input.priorPilot ?? 'none';
  if (isPilot || prior === 'none' || quote.kioskCount < 0) return quote;
  const adjusted = contractQuoteAfterPilot({
    priorPilot: prior,
    contractsKiosk: quote.kioskCount > 0,
    appSignupFeeCents: quote.appSignupFeeCents,
    hardwareCents: quote.hardwareCents,
  });
  const oneTimeNetCents = adjusted.appSignupFeeCents + adjusted.hardwareCents;
  const oneTimeVatCents = applyBps(oneTimeNetCents, input.config.vatBps);
  const firstYearNetCents =
    oneTimeNetCents + quote.firstYearSubscriptionCents;
  const firstYearVatCents = applyBps(firstYearNetCents, input.config.vatBps);
  return {
    ...quote,
    appSignupFeeCents: adjusted.appSignupFeeCents,
    hardwareCents: adjusted.hardwareCents,
    hardwareSaleCents: adjusted.hardwareCents,
    oneTimeNetCents,
    oneTimeVatCents,
    oneTimeGrossCents: oneTimeNetCents + oneTimeVatCents,
    firstYearNetCents,
    firstYearVatCents,
    firstYearGrossCents: firstYearNetCents + firstYearVatCents,
  };
}

function pilotSettlementFor(
  input: BuildQuoteDocumentInput,
  quote: SimulatorBreakdown
): CommercialQuoteSnapshot['pilotSettlement'] {
  if (input.planId === 'pilot') {
    const opening = pilotOpening(
      input.pilotIncludesKiosk ? 'app_kiosk' : 'app'
    );
    return {
      kind: 'pilot_offer',
      scope: opening.scope,
      implantationCents: opening.implantationCents,
      depositCents: opening.depositCents,
      depositCountsAsIncome: false,
      implantationCompensatedCents: 0,
      depositAppliedCents: 0,
      depositRefundCents: 0,
      customizationPendingCents: 0,
      monthlyCents: 0,
      physicalCustomization: false,
      fiscalNote: PILOT_DEPOSIT_FISCAL_NOTE,
    };
  }
  const prior = input.priorPilot ?? 'none';
  if (prior === 'none') return null;
  const raw = calculateQuote(input.config, {
    planId: input.planId,
    interval: input.interval,
    kioskCount: input.kioskCount,
    onsiteInstallIncluded: input.onsiteInstallIncluded,
    cohortPricing: input.cohortPricing,
    includeAppSignupFee: true,
  });
  const settled = contractQuoteAfterPilot({
    priorPilot: prior,
    contractsKiosk: raw.kioskCount > 0,
    appSignupFeeCents: raw.appSignupFeeCents,
    hardwareCents: raw.hardwareCents,
  });
  void quote;
  return {
    kind: 'conversion',
    scope: prior,
    implantationCents: settled.implantationCompensatedCents,
    depositCents: settled.depositAppliedCents + settled.depositRefundCents,
    depositCountsAsIncome: false,
    implantationCompensatedCents: settled.implantationCompensatedCents,
    depositAppliedCents: settled.depositAppliedCents,
    depositRefundCents: settled.depositRefundCents,
    customizationPendingCents: settled.hardwareCents,
    monthlyCents: 0,
    physicalCustomization: false,
    fiscalNote: PILOT_DEPOSIT_FISCAL_NOTE,
  };
}

export function buildCommercialQuoteSnapshot(
  input: BuildQuoteDocumentInput,
  breakdown?: SimulatorBreakdown
): CommercialQuoteSnapshot {
  const quote = breakdown ?? buildQuoteBreakdown(input);
  const plan = getPlan(input.config, input.planId);
  const validUntil =
    input.validUntil?.trim() ||
    defaultValidUntilIso(input.validityDays ?? DEFAULT_QUOTE_VALIDITY_DAYS);

  return {
    v: 1,
    clientName: input.clientName.trim(),
    contactName: input.contactName.trim(),
    contactEmail: input.contactEmail.trim().toLowerCase(),
    pharmacyId: input.pharmacyId,
    pharmacyName: input.pharmacyName,
    planId: plan.id,
    planName: commercialPlanLabel(plan.id) || plan.name,
    interval: quote.interval,
    billingPeriodicity: input.billingPeriodicity ?? quote.interval,
    paymentMethod: input.paymentMethod || null,
    recipientFiscal: input.recipientFiscal ?? null,
    issuer: input.issuer ?? null,
    cohortPricing: quote.cohortPricing,
    kioskCount: quote.kioskCount,
    onsiteInstallIncluded: quote.onsiteInstallIncluded,
    includeAppSignupFee: quote.appSignupFeeCents > 0,
    appSignupFeeCents: quote.appSignupFeeCents,
    hardwareUnitCents: input.config.kioskHardwareUnitCents,
    hardwareCents: quote.hardwareCents,
    kioskLicenseMonthlyCents: input.config.kioskLicenseMonthlyCents,
    vatBps: input.config.vatBps,
    saasAnnualDiscountBps: input.config.saasAnnualDiscountBps,
    notes: input.notes?.trim() || null,
    validUntil,
    commercialConditions: [...DEFAULT_COMMERCIAL_CONDITIONS],
    pilotSettlement: pilotSettlementFor(input, quote),
    breakdown: {
      oneTimeNetCents: quote.oneTimeNetCents,
      oneTimeVatCents: quote.oneTimeVatCents,
      oneTimeGrossCents: quote.oneTimeGrossCents,
      planRecurringCents: quote.planRecurringCents,
      kioskLicenseRecurringCents: quote.kioskLicenseRecurringCents,
      recurringNetCents: quote.recurringNetCents,
      recurringVatCents: quote.recurringVatCents,
      recurringGrossCents: quote.recurringGrossCents,
      firstYearSubscriptionCents: quote.firstYearSubscriptionCents,
      firstYearNetCents: quote.firstYearNetCents,
      firstYearVatCents: quote.firstYearVatCents,
      firstYearGrossCents: quote.firstYearGrossCents,
      laterYearsRecurringNetCents: quote.laterYearsRecurringNetCents,
    },
  };
}

export function buildCommercialQuoteLines(
  snapshot: CommercialQuoteSnapshot
): CommercialQuoteLineInput[] {
  const lines: CommercialQuoteLineInput[] = [];
  let order = 0;
  const period = snapshot.interval === 'monthly' ? 'mes' : 'año';

  if (snapshot.appSignupFeeCents > 0) {
    lines.push({
      lineType: 'other',
      description: 'Alta de la aplicación (pago único)',
      quantity: 1,
      unitCents: snapshot.appSignupFeeCents,
      lineNetCents: snapshot.appSignupFeeCents,
      sortOrder: order++,
      metadata: { kind: 'app_signup' },
    });
  }

  if (snapshot.kioskCount > 0 && snapshot.hardwareCents > 0) {
    const unit =
      snapshot.kioskCount > 0
        ? Math.round(snapshot.hardwareCents / snapshot.kioskCount)
        : snapshot.hardwareUnitCents;
    lines.push({
      lineType: 'kiosk_hardware',
      description: `Personalización kiosko (${snapshot.kioskCount} × ${formatCentsEur(unit)})`,
      quantity: snapshot.kioskCount,
      unitCents: unit,
      lineNetCents: snapshot.hardwareCents,
      sortOrder: order++,
    });
  }

  lines.push({
    lineType: 'onsite_install',
    description: snapshot.onsiteInstallIncluded
      ? 'Instalación presencial (incluida · sin importe)'
      : 'Instalación presencial (no incluida)',
    quantity: 1,
    unitCents: 0,
    lineNetCents: 0,
    sortOrder: order++,
    metadata: { included: snapshot.onsiteInstallIncluded },
  });

  if (!snapshot.planId || snapshot.planId === 'pilot') {
    lines.push({
      lineType: 'plan',
      description: `${snapshot.planName} · 15 días · sin cuota mensual`,
      quantity: 1,
      unitCents: 0,
      lineNetCents: 0,
      sortOrder: order++,
      metadata: { interval: snapshot.interval },
    });
    const deposit = snapshot.pilotSettlement?.depositCents ?? 0;
    if (deposit > 0) {
      lines.push({
        lineType: 'other',
        description: `Fianza del kiosko ${formatCentsEur(deposit)} (no es ingreso comercial; personalización digital, sin personalización física definitiva)`,
        quantity: 1,
        unitCents: 0,
        lineNetCents: 0,
        sortOrder: order++,
        metadata: { kind: 'kiosk_deposit', cents: deposit, countsAsIncome: false },
      });
    }
  } else {
    lines.push({
      lineType: 'plan',
      description: `Plan ${snapshot.planName} (SaaS / ${period})`,
      quantity: 1,
      unitCents: snapshot.breakdown.planRecurringCents,
      lineNetCents: snapshot.breakdown.planRecurringCents,
      sortOrder: order++,
      metadata: { interval: snapshot.interval, cohort: snapshot.cohortPricing },
    });
  }

  if (snapshot.kioskCount > 0) {
    lines.push({
      lineType: 'kiosk_license',
      description: `${KIOSK_USAGE_FEE_LABEL_ES} (${snapshot.kioskCount}) / ${period}`,
      quantity: snapshot.kioskCount,
      unitCents:
        snapshot.kioskCount > 0
          ? Math.round(
              snapshot.breakdown.kioskLicenseRecurringCents / snapshot.kioskCount
            )
          : snapshot.kioskLicenseMonthlyCents,
      lineNetCents: snapshot.breakdown.kioskLicenseRecurringCents,
      sortOrder: order++,
      metadata: { interval: snapshot.interval },
    });
  }

  return lines;
}

/**
 * HTML corporativo PRE-05 (plantilla aprobada). Importes: snapshot guardado.
 * En servidor incrusta el logo oficial como data URI.
 */
export function buildQuoteDocumentHtml(input: {
  referenceCode: string | null;
  createdAt: string;
  snapshot: CommercialQuoteSnapshot;
  config?: CommercialTariffConfig;
}): string {
  return renderCommercialQuoteHtmlFromSnapshot(input);
}

/**
 * Abre el documento en una ventana para imprimir / guardar como PDF.
 * Usa blob URL: `noopener` en window.open('') devolvía null y rompía Imprimir.
 */
export function openQuotePrintWindow(html: string): void {
  html = absolutizeQuoteLogo(html);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank', 'width=900,height=1000');
  if (!win) {
    URL.revokeObjectURL(url);
    throw new Error(
      'No se ha podido abrir la ventana de impresión. Revisa el bloqueo de ventanas emergentes.'
    );
  }
  win.focus();
  const revoke = () => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      /* ignore */
    }
  };
  win.addEventListener('load', () => {
    setTimeout(() => {
      try {
        win.print();
      } catch {
        /* el usuario puede imprimir manualmente */
      }
      // Mantener el blob un poco por si el diálogo de impresión tarda.
      setTimeout(revoke, 60_000);
    }, 300);
  });
  // Fallback si load no dispara (algunos navegadores).
  setTimeout(() => {
    try {
      if (!win.closed) win.print();
    } catch {
      /* ignore */
    }
  }, 800);
}

export function downloadQuoteHtmlFile(
  html: string,
  filename: string
): void {
  html = absolutizeQuoteLogo(html);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.html') ? filename : `${filename}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Si el HTML usa la ruta pública del logo (sin data URI), la hace absoluta. */
function absolutizeQuoteLogo(html: string): string {
  if (typeof window === 'undefined') return html;
  return html.replace(
    `src="${QUOTE_LOGO_PUBLIC_PATH}"`,
    `src="${window.location.origin}${QUOTE_LOGO_PUBLIC_PATH}"`
  );
}
