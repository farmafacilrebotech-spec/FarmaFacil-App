/**
 * Perfil fiscal / bancario por farmacia (migración 135).
 * IBAN sensible: enmascarar salvo permiso de gestión.
 */

import { maskIban } from '../issuer/platform-issuer.ts';

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  transfer: 'Transferencia',
  direct_debit: 'Domiciliación',
  card: 'Tarjeta',
  other: 'Otra',
};

export const BILLING_PERIODICITY_LABELS: Record<string, string> = {
  monthly: 'Mensual',
  annual: 'Anual',
};

export const MANDATE_STATUS_LABELS: Record<string, string> = {
  none: 'Sin mandato',
  pending: 'Pendiente',
  active: 'Activo',
  revoked: 'Revocado',
};

export type PharmacyBillingProfile = {
  id: string | null;
  pharmacyId: string;
  commercialName: string | null;
  legalName: string | null;
  taxId: string | null;
  holderType: 'individual' | 'company' | null;
  representativeName: string | null;
  representativeNif: string | null;
  representativeTitle: string | null;
  establishmentAddressLine: string | null;
  establishmentPostalCode: string | null;
  establishmentCity: string | null;
  establishmentProvince: string | null;
  establishmentCountry: string | null;
  fiscalSameAsEstablishment: boolean;
  fiscalAddressLine: string | null;
  fiscalPostalCode: string | null;
  fiscalCity: string | null;
  fiscalProvince: string | null;
  fiscalCountry: string | null;
  billingSameAsFiscal: boolean;
  billingAddressLine: string | null;
  billingPostalCode: string | null;
  billingCity: string | null;
  billingProvince: string | null;
  billingCountry: string | null;
  adminContactName: string | null;
  adminPhone: string | null;
  adminEmail: string | null;
  billingEmail: string | null;
  bankHolder: string | null;
  /** IBAN completo solo si canRevealBank; si no, null y usar bankIbanMasked. */
  bankIban: string | null;
  bankIbanMasked: string | null;
  bankEntity: string | null;
  bankBic: string | null;
  paymentMethod: string | null;
  billingPeriodicity: string | null;
  mandateReference: string | null;
  mandateStatus: string | null;
  bankDataEffectiveAt: string | null;
  notes: string | null;
  updatedAt: string | null;
};

export type PharmacyBillingAuditEntry = {
  id: string;
  pharmacyId: string | null;
  changedBy: string | null;
  changedAt: string;
  reason: string | null;
  effectiveAt: string | null;
  beforeRow: Record<string, unknown> | null;
  afterRow: Record<string, unknown> | null;
};

export type PharmacyBillingFormInput = {
  commercialName: string;
  legalName: string;
  taxId: string;
  holderType: '' | 'individual' | 'company';
  representativeName: string;
  representativeNif: string;
  representativeTitle: string;
  establishmentAddressLine: string;
  establishmentPostalCode: string;
  establishmentCity: string;
  establishmentProvince: string;
  establishmentCountry: string;
  fiscalSameAsEstablishment: boolean;
  fiscalAddressLine: string;
  fiscalPostalCode: string;
  fiscalCity: string;
  fiscalProvince: string;
  fiscalCountry: string;
  billingSameAsFiscal: boolean;
  billingAddressLine: string;
  billingPostalCode: string;
  billingCity: string;
  billingProvince: string;
  billingCountry: string;
  adminContactName: string;
  adminPhone: string;
  adminEmail: string;
  billingEmail: string;
  bankHolder: string;
  bankIban: string;
  bankEntity: string;
  bankBic: string;
  paymentMethod: '' | 'transfer' | 'direct_debit' | 'card' | 'other';
  billingPeriodicity: '' | 'monthly' | 'annual';
  mandateReference: string;
  mandateStatus: '' | 'none' | 'pending' | 'active' | 'revoked';
  bankDataEffectiveAt: string;
  notes: string;
  reason: string;
};

function trimOrNull(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  return t.length > 0 ? t : null;
}

export function emptyBillingForm(
  seed?: {
    name?: string | null;
    legal_name?: string | null;
    cif?: string | null;
    email?: string | null;
    phone?: string | null;
    address_line?: string | null;
    postal_code?: string | null;
    city?: string | null;
    province?: string | null;
    country?: string | null;
  } | null
): PharmacyBillingFormInput {
  return {
    commercialName: seed?.name ?? '',
    legalName: seed?.legal_name ?? seed?.name ?? '',
    taxId: seed?.cif ?? '',
    holderType: '',
    representativeName: '',
    representativeNif: '',
    representativeTitle: '',
    establishmentAddressLine: seed?.address_line ?? '',
    establishmentPostalCode: seed?.postal_code ?? '',
    establishmentCity: seed?.city ?? '',
    establishmentProvince: seed?.province ?? '',
    establishmentCountry: seed?.country ?? 'ES',
    fiscalSameAsEstablishment: true,
    fiscalAddressLine: '',
    fiscalPostalCode: '',
    fiscalCity: '',
    fiscalProvince: '',
    fiscalCountry: 'ES',
    billingSameAsFiscal: true,
    billingAddressLine: '',
    billingPostalCode: '',
    billingCity: '',
    billingProvince: '',
    billingCountry: 'ES',
    adminContactName: '',
    adminPhone: seed?.phone ?? '',
    adminEmail: seed?.email ?? '',
    billingEmail: seed?.email ?? '',
    bankHolder: '',
    bankIban: '',
    bankEntity: '',
    bankBic: '',
    paymentMethod: '',
    billingPeriodicity: '',
    mandateReference: '',
    mandateStatus: 'none',
    bankDataEffectiveAt: '',
    notes: '',
    reason: '',
  };
}

export function profileToForm(
  profile: PharmacyBillingProfile,
  opts?: { revealBank?: boolean }
): PharmacyBillingFormInput {
  return {
    commercialName: profile.commercialName ?? '',
    legalName: profile.legalName ?? '',
    taxId: profile.taxId ?? '',
    holderType: (profile.holderType as PharmacyBillingFormInput['holderType']) ?? '',
    representativeName: profile.representativeName ?? '',
    representativeNif: profile.representativeNif ?? '',
    representativeTitle: profile.representativeTitle ?? '',
    establishmentAddressLine: profile.establishmentAddressLine ?? '',
    establishmentPostalCode: profile.establishmentPostalCode ?? '',
    establishmentCity: profile.establishmentCity ?? '',
    establishmentProvince: profile.establishmentProvince ?? '',
    establishmentCountry: profile.establishmentCountry ?? 'ES',
    fiscalSameAsEstablishment: profile.fiscalSameAsEstablishment,
    fiscalAddressLine: profile.fiscalAddressLine ?? '',
    fiscalPostalCode: profile.fiscalPostalCode ?? '',
    fiscalCity: profile.fiscalCity ?? '',
    fiscalProvince: profile.fiscalProvince ?? '',
    fiscalCountry: profile.fiscalCountry ?? 'ES',
    billingSameAsFiscal: profile.billingSameAsFiscal,
    billingAddressLine: profile.billingAddressLine ?? '',
    billingPostalCode: profile.billingPostalCode ?? '',
    billingCity: profile.billingCity ?? '',
    billingProvince: profile.billingProvince ?? '',
    billingCountry: profile.billingCountry ?? 'ES',
    adminContactName: profile.adminContactName ?? '',
    adminPhone: profile.adminPhone ?? '',
    adminEmail: profile.adminEmail ?? '',
    billingEmail: profile.billingEmail ?? '',
    bankHolder: profile.bankHolder ?? '',
    bankIban: opts?.revealBank ? profile.bankIban ?? '' : '',
    bankEntity: profile.bankEntity ?? '',
    bankBic: profile.bankBic ?? '',
    paymentMethod:
      (profile.paymentMethod as PharmacyBillingFormInput['paymentMethod']) ?? '',
    billingPeriodicity:
      (profile.billingPeriodicity as PharmacyBillingFormInput['billingPeriodicity']) ??
      '',
    mandateReference: profile.mandateReference ?? '',
    mandateStatus:
      (profile.mandateStatus as PharmacyBillingFormInput['mandateStatus']) ??
      'none',
    bankDataEffectiveAt: profile.bankDataEffectiveAt ?? '',
    notes: profile.notes ?? '',
    reason: '',
  };
}

export function mapBillingRow(
  row: Record<string, unknown> | null,
  opts: { pharmacyId: string; revealBank: boolean }
): PharmacyBillingProfile {
  const iban = trimOrNull(row?.bank_iban as string | null);
  return {
    id: (row?.id as string | null) ?? null,
    pharmacyId: opts.pharmacyId,
    commercialName: trimOrNull(row?.commercial_name as string | null),
    legalName: trimOrNull(row?.legal_name as string | null),
    taxId: trimOrNull(row?.tax_id as string | null),
    holderType: (row?.holder_type as PharmacyBillingProfile['holderType']) ?? null,
    representativeName: trimOrNull(row?.representative_name as string | null),
    representativeNif: trimOrNull(row?.representative_nif as string | null),
    representativeTitle: trimOrNull(row?.representative_title as string | null),
    establishmentAddressLine: trimOrNull(
      row?.establishment_address_line as string | null
    ),
    establishmentPostalCode: trimOrNull(
      row?.establishment_postal_code as string | null
    ),
    establishmentCity: trimOrNull(row?.establishment_city as string | null),
    establishmentProvince: trimOrNull(
      row?.establishment_province as string | null
    ),
    establishmentCountry: trimOrNull(row?.establishment_country as string | null),
    fiscalSameAsEstablishment: Boolean(row?.fiscal_same_as_establishment ?? true),
    fiscalAddressLine: trimOrNull(row?.fiscal_address_line as string | null),
    fiscalPostalCode: trimOrNull(row?.fiscal_postal_code as string | null),
    fiscalCity: trimOrNull(row?.fiscal_city as string | null),
    fiscalProvince: trimOrNull(row?.fiscal_province as string | null),
    fiscalCountry: trimOrNull(row?.fiscal_country as string | null),
    billingSameAsFiscal: Boolean(row?.billing_same_as_fiscal ?? true),
    billingAddressLine: trimOrNull(row?.billing_address_line as string | null),
    billingPostalCode: trimOrNull(row?.billing_postal_code as string | null),
    billingCity: trimOrNull(row?.billing_city as string | null),
    billingProvince: trimOrNull(row?.billing_province as string | null),
    billingCountry: trimOrNull(row?.billing_country as string | null),
    adminContactName: trimOrNull(row?.admin_contact_name as string | null),
    adminPhone: trimOrNull(row?.admin_phone as string | null),
    adminEmail: trimOrNull(row?.admin_email as string | null),
    billingEmail: trimOrNull(row?.billing_email as string | null),
    bankHolder: trimOrNull(row?.bank_holder as string | null),
    bankIban: opts.revealBank ? iban : null,
    bankIbanMasked: maskIban(iban),
    bankEntity: trimOrNull(row?.bank_entity as string | null),
    bankBic: trimOrNull(row?.bank_bic as string | null),
    paymentMethod: trimOrNull(row?.payment_method as string | null),
    billingPeriodicity: trimOrNull(row?.billing_periodicity as string | null),
    mandateReference: trimOrNull(row?.mandate_reference as string | null),
    mandateStatus: trimOrNull(row?.mandate_status as string | null) ?? 'none',
    bankDataEffectiveAt: trimOrNull(row?.bank_data_effective_at as string | null),
    notes: trimOrNull(row?.notes as string | null),
    updatedAt: (row?.updated_at as string | null) ?? null,
  };
}

export function formToDbRow(
  form: PharmacyBillingFormInput,
  userId: string | null,
  opts?: { keepExistingIban?: string | null }
): Record<string, unknown> {
  const ibanInput = trimOrNull(form.bankIban);
  const iban =
    ibanInput ??
    (opts?.keepExistingIban ? trimOrNull(opts.keepExistingIban) : null);

  return {
    commercial_name: trimOrNull(form.commercialName),
    legal_name: trimOrNull(form.legalName),
    tax_id: trimOrNull(form.taxId),
    holder_type: form.holderType || null,
    representative_name: trimOrNull(form.representativeName),
    representative_nif: trimOrNull(form.representativeNif),
    representative_title: trimOrNull(form.representativeTitle),
    establishment_address_line: trimOrNull(form.establishmentAddressLine),
    establishment_postal_code: trimOrNull(form.establishmentPostalCode),
    establishment_city: trimOrNull(form.establishmentCity),
    establishment_province: trimOrNull(form.establishmentProvince),
    establishment_country: trimOrNull(form.establishmentCountry) ?? 'ES',
    fiscal_same_as_establishment: form.fiscalSameAsEstablishment,
    fiscal_address_line: form.fiscalSameAsEstablishment
      ? trimOrNull(form.establishmentAddressLine)
      : trimOrNull(form.fiscalAddressLine),
    fiscal_postal_code: form.fiscalSameAsEstablishment
      ? trimOrNull(form.establishmentPostalCode)
      : trimOrNull(form.fiscalPostalCode),
    fiscal_city: form.fiscalSameAsEstablishment
      ? trimOrNull(form.establishmentCity)
      : trimOrNull(form.fiscalCity),
    fiscal_province: form.fiscalSameAsEstablishment
      ? trimOrNull(form.establishmentProvince)
      : trimOrNull(form.fiscalProvince),
    fiscal_country: form.fiscalSameAsEstablishment
      ? trimOrNull(form.establishmentCountry) ?? 'ES'
      : trimOrNull(form.fiscalCountry) ?? 'ES',
    billing_same_as_fiscal: form.billingSameAsFiscal,
    billing_address_line: form.billingSameAsFiscal
      ? null
      : trimOrNull(form.billingAddressLine),
    billing_postal_code: form.billingSameAsFiscal
      ? null
      : trimOrNull(form.billingPostalCode),
    billing_city: form.billingSameAsFiscal
      ? null
      : trimOrNull(form.billingCity),
    billing_province: form.billingSameAsFiscal
      ? null
      : trimOrNull(form.billingProvince),
    billing_country: form.billingSameAsFiscal
      ? null
      : trimOrNull(form.billingCountry) ?? 'ES',
    admin_contact_name: trimOrNull(form.adminContactName),
    admin_phone: trimOrNull(form.adminPhone),
    admin_email: trimOrNull(form.adminEmail),
    billing_email: trimOrNull(form.billingEmail),
    bank_holder: trimOrNull(form.bankHolder),
    bank_iban: iban,
    bank_entity: trimOrNull(form.bankEntity),
    bank_bic: trimOrNull(form.bankBic),
    payment_method: form.paymentMethod || null,
    billing_periodicity: form.billingPeriodicity || null,
    mandate_reference: trimOrNull(form.mandateReference),
    mandate_status: form.mandateStatus || 'none',
    bank_data_effective_at: trimOrNull(form.bankDataEffectiveAt),
    notes: trimOrNull(form.notes),
    updated_by: userId,
    updated_at: new Date().toISOString(),
  };
}

/** Dirección fiscal efectiva (para contratos). */
export function effectiveFiscalAddress(profile: PharmacyBillingProfile): {
  addressLine: string | null;
  postalCode: string | null;
  city: string | null;
  province: string | null;
  country: string | null;
} {
  if (profile.fiscalSameAsEstablishment) {
    return {
      addressLine: profile.establishmentAddressLine,
      postalCode: profile.establishmentPostalCode,
      city: profile.establishmentCity,
      province: profile.establishmentProvince,
      country: profile.establishmentCountry,
    };
  }
  return {
    addressLine: profile.fiscalAddressLine,
    postalCode: profile.fiscalPostalCode,
    city: profile.fiscalCity,
    province: profile.fiscalProvince,
    country: profile.fiscalCountry,
  };
}

export function billingSnapshotForDocument(
  profile: PharmacyBillingProfile | null
): Record<string, unknown> {
  if (!profile) return {};
  const fiscal = effectiveFiscalAddress(profile);
  return {
    legalName: profile.legalName,
    taxId: profile.taxId,
    commercialName: profile.commercialName,
    fiscalAddressLine: fiscal.addressLine,
    fiscalPostalCode: fiscal.postalCode,
    fiscalCity: fiscal.city,
    fiscalProvince: fiscal.province,
    fiscalCountry: fiscal.country,
    billingEmail: profile.billingEmail,
    representativeName: profile.representativeName,
    representativeNif: profile.representativeNif,
    representativeTitle: profile.representativeTitle,
    bankHolder: profile.bankHolder,
    bankIbanMasked: profile.bankIbanMasked,
    paymentMethod: profile.paymentMethod,
    billingPeriodicity: profile.billingPeriodicity,
    mandateStatus: profile.mandateStatus,
  };
}

export { maskIban };
