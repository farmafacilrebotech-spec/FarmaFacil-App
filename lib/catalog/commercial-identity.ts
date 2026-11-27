/**
 * Identidad comercial del catálogo (fase A.1).
 * Reglas puras, alineadas con supabase/migrations/107_catalog_commercial_identity_v1.sql.
 * No consulta CIMA ni bases compartidas.
 */

export const REGULATORY_CLASSES = [
  'PARAPHARMACY',
  'OTC',
  'PRESCRIPTION',
  'UNKNOWN',
  'SNS_ACCESSORY',
] as const;

export type RegulatoryClass = (typeof REGULATORY_CLASSES)[number];

export const PUBLICATION_STATUSES = [
  'internal',
  'blocked',
  'pending_legal_review',
  'published',
] as const;

export type PublicationStatus = (typeof PUBLICATION_STATUSES)[number];

export const VALIDATION_STATUSES = [
  'pending',
  'confirmed',
  'conflict',
  'rejected',
] as const;

export type ValidationStatus = (typeof VALIDATION_STATUSES)[number];

export const COMMERCIALIZATION_STATUSES = [
  'unknown',
  'commercialized',
  'not_commercialized',
  'suspended',
  'revoked',
] as const;

export type CommercializationStatus =
  (typeof COMMERCIALIZATION_STATUSES)[number];

export const IDENTIFIER_SCHEMES = [
  'cn',
  'ean',
  'gtin',
  'aemps_nregistro',
  'manufacturer_ref',
  'distributor_ref',
  'pms_ref',
] as const;

export type IdentifierScheme = (typeof IDENTIFIER_SCHEMES)[number];

export const SOURCE_CODES = [
  'cima',
  'excel',
  'pharmacy',
  'laboratory',
  'distributor',
  'medipim',
  'pharmadb',
  'bot_plus',
  'aecoc',
  'nomenclator_sns',
  'other',
] as const;

export type SourceCode = (typeof SOURCE_CODES)[number];

export type CatalogSource = {
  code: SourceCode;
  name: string;
  /** Menor número = más prioridad en campos regulatorios. */
  priority: number;
  reuseRights:
    | 'internal_only_attribution_required'
    | 'tenant_owned'
    | 'tenant_supplied'
    | 'unreviewed'
    | 'commercial_cleared';
};

export const CATALOG_SOURCES: readonly CatalogSource[] = [
  {
    code: 'cima',
    name: 'CIMA/AEMPS',
    priority: 10,
    reuseRights: 'internal_only_attribution_required',
  },
  { code: 'pharmacy', name: 'Farmacia', priority: 20, reuseRights: 'tenant_owned' },
  {
    code: 'laboratory',
    name: 'Laboratorio o fabricante',
    priority: 30,
    reuseRights: 'unreviewed',
  },
  {
    code: 'distributor',
    name: 'Distribuidor',
    priority: 40,
    reuseRights: 'unreviewed',
  },
  {
    code: 'excel',
    name: 'Importación Excel',
    priority: 50,
    reuseRights: 'tenant_supplied',
  },
  { code: 'medipim', name: 'Medipim', priority: 60, reuseRights: 'unreviewed' },
  { code: 'pharmadb', name: 'PharmaDB', priority: 60, reuseRights: 'unreviewed' },
  { code: 'bot_plus', name: 'BOT PLUS', priority: 60, reuseRights: 'unreviewed' },
  { code: 'aecoc', name: 'AECOC', priority: 60, reuseRights: 'unreviewed' },
  {
    code: 'nomenclator_sns',
    name: 'Nomenclátor del Ministerio de Sanidad',
    priority: 15,
    reuseRights: 'internal_only_attribution_required',
  },
  { code: 'other', name: 'Otro proveedor', priority: 100, reuseRights: 'unreviewed' },
];

/** Puntos de entrada comerciales revisados. En A.1 no se modifica su cuerpo. */
export const COMMERCIAL_ENTRYPOINTS = [
  {
    name: 'ff_public_catalog_list_v1',
    surface: 'qr',
    flows: ['visibility'],
    wiredToCommercialGuard: false,
  },
  {
    name: 'ff_public_catalog_create_request_v1',
    surface: 'qr',
    flows: ['reservation'],
    wiredToCommercialGuard: false,
  },
  {
    name: 'ff_kiosk_search_products_v1',
    surface: 'kiosk',
    flows: ['visibility'],
    wiredToCommercialGuard: false,
  },
  {
    name: 'ff_kiosk_create_order_v1',
    surface: 'kiosk',
    flows: ['cart', 'order'],
    wiredToCommercialGuard: false,
  },
  {
    name: 'ff_update_pharmacy_order_payment_status_v1',
    surface: 'payment',
    flows: ['payment'],
    wiredToCommercialGuard: false,
  },
] as const;

export class CommercialIdentityError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'CommercialIdentityError';
    this.code = code;
  }
}

export function classFromReceta(receta: boolean | null | undefined): RegulatoryClass {
  if (receta === true) return 'PRESCRIPTION';
  if (receta === false) return 'OTC';
  return 'UNKNOWN';
}

/**
 * CIMA ausente no clasifica parafarmacia.
 * Una fuente no medicamentosa solo asigna PARAPHARMACY si lo dice de forma explícita.
 */
export function classifyWithoutCimaMatch(input: {
  explicitParapharmacy: boolean;
}): RegulatoryClass {
  return input.explicitParapharmacy ? 'PARAPHARMACY' : 'UNKNOWN';
}

export function sourceByCode(code: SourceCode): CatalogSource {
  const found = CATALOG_SOURCES.find((source) => source.code === code);
  if (!found) {
    throw new CommercialIdentityError('unknown_catalog_source', code);
  }
  return found;
}

export type CommercialRefSnapshot = {
  regulatoryClass: RegulatoryClass;
  publicationStatus: PublicationStatus;
  legalPublicationGrant: boolean;
  medicineId: string | null;
};

/** Candado A.1: ninguna referencia puede publicarse ni recibir concesión. */
export function publicationLocked(): boolean {
  return true;
}

export function commercialFlowAllowed(ref: CommercialRefSnapshot): boolean {
  return (
    ref.regulatoryClass === 'PARAPHARMACY' &&
    ref.publicationStatus === 'published' &&
    ref.legalPublicationGrant === true &&
    !publicationLocked()
  );
}

export function assertCustomerVisibleAllowed(ref: CommercialRefSnapshot): void {
  if (!commercialFlowAllowed(ref)) {
    throw new CommercialIdentityError(
      'commercial_flow_blocked',
      'La referencia no puede mostrarse, reservarse, promocionarse ni venderse.'
    );
  }
}

export function assertPublicationAttempt(ref: CommercialRefSnapshot): void {
  if (ref.regulatoryClass !== 'PARAPHARMACY') {
    throw new CommercialIdentityError(
      'regulatory_class_not_publishable',
      'OTC, prescripción y desconocido no se publican.'
    );
  }
  if (publicationLocked() || ref.legalPublicationGrant !== true) {
    throw new CommercialIdentityError(
      'publication_locked',
      'La publicación queda cerrada hasta una autorización jurídica expresa.'
    );
  }
}

/**
 * No deriva un EAN del Código Nacional.
 * Si el valor parece un CN, no es un código de barras.
 */
export function acceptBarcode(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d{6,7}$/.test(trimmed)) {
    throw new CommercialIdentityError(
      'ean_must_not_be_synthesized_from_cn',
      'Un Código Nacional de 6 o 7 dígitos no se guarda como EAN.'
    );
  }
  if (!/^\d{12,14}$/.test(trimmed)) {
    throw new CommercialIdentityError(
      'invalid_barcode',
      'El EAN/GTIN tiene que venir informado por la fuente.'
    );
  }
  return trimmed;
}

export function regulatoryWinner(input: {
  current: { class: RegulatoryClass; source: SourceCode } | null;
  incoming: { class: RegulatoryClass; source: SourceCode };
}): { class: RegulatoryClass; conflict: boolean } {
  if (!input.current) {
    return { class: input.incoming.class, conflict: false };
  }
  if (input.current.class === input.incoming.class) {
    return { class: input.current.class, conflict: false };
  }
  const currentPriority = sourceByCode(input.current.source).priority;
  const incomingPriority = sourceByCode(input.incoming.source).priority;
  if (incomingPriority < currentPriority) {
    return { class: input.incoming.class, conflict: true };
  }
  return { class: input.current.class, conflict: true };
}
