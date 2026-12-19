/**
 * Tipos del presupuesto comercial (tabla commercial_quotes / snapshot).
 * Independiente del presupuesto público QR de pedidos.
 */

export const COMMERCIAL_QUOTE_STATUSES = [
  'draft',
  'sent',
  'accepted',
  'rejected',
  'expired',
  'cancelled',
] as const;

export type CommercialQuoteStatus = (typeof COMMERCIAL_QUOTE_STATUSES)[number];

export const COMMERCIAL_QUOTE_STATUS_LABELS: Record<
  CommercialQuoteStatus,
  string
> = {
  draft: 'Borrador',
  sent: 'Enviado',
  accepted: 'Aceptado',
  rejected: 'Rechazado',
  expired: 'Caducado',
  cancelled: 'Anulado',
};

export type QuoteStatusHistoryEntry = {
  at: string;
  from: CommercialQuoteStatus | null;
  to: CommercialQuoteStatus;
  by?: string | null;
  note?: string | null;
};

export type QuoteEmailSendStatus =
  | 'sent'
  | 'failed'
  | 'not_configured'
  /** Simulación controlada (PDF generado; sin Resend). No implica envío real. */
  | 'simulated';

export type QuoteEmailSendEntry = {
  at: string;
  to: string;
  status: QuoteEmailSendStatus;
  error?: string | null;
  providerId?: string | null;
  by?: string | null;
  /** true cuando el transporte fue dry-run / simulación. */
  dryRun?: boolean;
};

export const QUOTE_EMAIL_SEND_STATUS_LABELS: Record<
  QuoteEmailSendStatus,
  string
> = {
  sent: 'Enviado',
  failed: 'Fallido',
  not_configured: 'No configurado',
  simulated: 'Simulado (sin correo)',
};

/** Metadatos mutables en internal_notes (JSON). */
export type QuoteInternalMeta = {
  v: 1;
  history: QuoteStatusHistoryEntry[];
  emailSends: QuoteEmailSendEntry[];
  /** Último PDF corporativo emitido (ruta Storage o huella). */
  pdfDocument?: {
    filename: string;
    storagePath: string | null;
    sha256: string;
    generatedAt: string;
    generatedBy: string | null;
    /** PRE-05B: html-template (Chromium) vs legacy jsPDF. */
    engine?: 'html-template' | 'jspdf';
  } | null;
};

/** Forma de pago comercial (misma taxonomía que Facturación y cobros). */
export type CommercialQuotePaymentMethod =
  | 'transfer'
  | 'direct_debit'
  | 'card'
  | 'other';

/** Datos fiscales del destinatario (farmacia) congelados en el snapshot. */
export type QuoteSnapshotPartyFiscal = {
  legalName: string | null;
  taxId: string | null;
  addressLine: string | null;
  postalCode: string | null;
  city: string | null;
  province: string | null;
  country: string | null;
};

/** Emisor FarmaFácil / ReBoTech congelado al guardar (sin IBAN completo). */
export type QuoteSnapshotIssuer = {
  commercialName: string | null;
  legalName: string | null;
  taxId: string | null;
  fiscalAddress: string | null;
  billingEmail: string | null;
};

/** Snapshot comercial (sin costes internos). Editable solo en borrador (mig 138). */
export type CommercialQuoteSnapshot = {
  v: 1;
  clientName: string;
  contactName: string;
  contactEmail: string;
  pharmacyId: string | null;
  pharmacyName: string | null;
  planId: string;
  planName: string;
  interval: 'monthly' | 'annual';
  /** Periodicidad de facturación acordada (puede coincidir con interval). */
  billingPeriodicity?: 'monthly' | 'annual' | null;
  /** Forma de pago acordada (independiente de la periodicidad). */
  paymentMethod?: CommercialQuotePaymentMethod | '' | null;
  recipientFiscal?: QuoteSnapshotPartyFiscal | null;
  issuer?: QuoteSnapshotIssuer | null;
  cohortPricing: string;
  kioskCount: number;
  onsiteInstallIncluded: boolean;
  includeAppSignupFee: boolean;
  appSignupFeeCents: number;
  hardwareUnitCents: number;
  hardwareCents: number;
  kioskLicenseMonthlyCents: number;
  vatBps: number;
  saasAnnualDiscountBps: number;
  notes: string | null;
  /**
   * Presupuesto de una farmacia de pruebas internas.
   * No cuenta como ingreso, no se envía, no genera factura ni contrato.
   */
  internalTestSimulation?: boolean;
  validUntil: string | null;
  commercialConditions: string[];
  /**
   * Compensación de implantaciones ya abonadas (no es descuento comercial).
   * Los importes de breakdown.oneTime* ya vienen netos de esta compensación.
   */
  /**
   * Cierre del piloto. La fianza no forma parte del neto comercial.
   * No genera factura ni devolución por sí sola.
   */
  pilotSettlement?: {
    kind: 'pilot_offer' | 'conversion';
    scope: 'app' | 'app_kiosk';
    implantationCents: number;
    depositCents: number;
    depositCountsAsIncome: false;
    implantationCompensatedCents: number;
    depositAppliedCents: number;
    depositRefundCents: number;
    customizationPendingCents: number;
    monthlyCents: 0;
    physicalCustomization: false;
    fiscalNote: string;
  } | null;
  implantationCompensation?: {
    originalOneTimeNetCents: number;
    compensatedCents: number;
    allocations: Array<{
      paymentId: string;
      appliedCents: number;
      concept?: string;
      label?: string;
    }>;
  } | null;
  breakdown: {
    oneTimeNetCents: number;
    oneTimeVatCents: number;
    oneTimeGrossCents: number;
    planRecurringCents: number;
    kioskLicenseRecurringCents: number;
    recurringNetCents: number;
    recurringVatCents: number;
    recurringGrossCents: number;
    firstYearSubscriptionCents: number;
    firstYearNetCents: number;
    firstYearVatCents: number;
    firstYearGrossCents: number;
    laterYearsRecurringNetCents: number;
  };
};

export type CommercialQuoteLineInput = {
  lineType:
    | 'plan'
    | 'kiosk_hardware'
    | 'kiosk_license'
    | 'onsite_install'
    | 'additional_service'
    | 'one_time_discount'
    | 'recurring_discount'
    | 'other';
  description: string;
  quantity: number;
  unitCents: number;
  lineNetCents: number;
  sortOrder: number;
  metadata?: Record<string, unknown>;
};

export type CommercialQuoteListItem = {
  id: string;
  referenceCode: string | null;
  status: CommercialQuoteStatus;
  prospectName: string | null;
  pharmacyId: string | null;
  pharmacyName: string | null;
  commercialSkuKey: string;
  billingInterval: 'monthly' | 'annual';
  kioskCount: number;
  oneTimeNetCents: number;
  recurringNetCents: number;
  firstYearNetCents: number;
  firstYearGrossCents: number;
  validUntil: string | null;
  createdAt: string;
  updatedAt: string;
  contactName: string | null;
  contactEmail: string | null;
  snapshot: CommercialQuoteSnapshot | null;
  history: QuoteStatusHistoryEntry[];
  emailSends: QuoteEmailSendEntry[];
  notes: string | null;
};

export type QuotePharmacyOption = {
  id: string;
  name: string;
  email: string | null;
  /** Teléfono de la ficha (pharmacies.phone). */
  phone?: string | null;
  legalName: string | null;
  cif: string | null;
  city: string | null;
  province: string | null;
  /** Titular / representante sugerido (Facturación o legal_name). */
  titularName: string | null;
  contactEmail: string | null;
  billingEmail: string | null;
  paymentMethod: string | null;
  billingPeriodicity: string | null;
  fiscalAddressLine: string | null;
  fiscalPostalCode: string | null;
  fiscalCity: string | null;
  fiscalProvince: string | null;
  fiscalCountry: string | null;
  taxId: string | null;
  commercialName: string | null;
  /** Estado operativo de la farmacia (elegibilidad prep comercial). */
  status?: string | null;
  /** plans.key técnico (p. ej. registered). */
  planKey?: string | null;
};

export const DEFAULT_QUOTE_VALIDITY_DAYS = 30;

export const DEFAULT_COMMERCIAL_CONDITIONS = [
  'Precios en euros. IVA del 21 % aplicado sobre importes netos indicados.',
  'El alta de la aplicación (190,00 €) es un pago único inicial y no se incluye en las cuotas de años posteriores.',
  'La personalización del kiosko se factura como pago único por unidad.',
  'El alquiler mensual del kiosko no entra en el descuento SaaS ni en el prepago anual.',
  'La instalación presencial, si figura como incluida, no modifica importes, IVA ni cuotas.',
  'La aceptación de este presupuesto no firma contrato ni activa el servicio. La contratación y activación siguen el flujo de contrato y firma.',
  'El piloto gratuito de 15 días no se activa al aceptar el presupuesto; requiere acción explícita en Gestión de pilotos.',
] as const;
