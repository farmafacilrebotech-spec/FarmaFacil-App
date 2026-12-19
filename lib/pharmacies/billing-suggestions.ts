/**
 * Sugerencias de Facturación desde fuentes fiables (ficha General).
 * No inventa datos. No marca como verificados. No pisa valores guardados.
 */

import type { PharmacyBillingFormInput, PharmacyBillingProfile } from './billing-profile.ts';

export type SuggestionSource = 'general' | 'billing_saved';

export type FieldSuggestion = {
  value: string;
  source: SuggestionSource;
  sourceLabel: string;
};

const SOURCE_LABELS: Record<SuggestionSource, string> = {
  general: 'Sugerido desde General',
  billing_saved: 'Guardado en Facturación',
};

function trim(v: string | null | undefined): string {
  return typeof v === 'string' ? v.trim() : '';
}

export type PharmacySuggestionSeed = {
  name?: string | null;
  legal_name?: string | null;
  cif?: string | null;
  email?: string | null;
  /** Nombre y apellidos del titular recogidos en el alta. */
  titular_full_name?: string | null;
  phone?: string | null;
  address_line?: string | null;
  postal_code?: string | null;
  city?: string | null;
  province?: string | null;
  country?: string | null;
};

/** Campos sugeribles desde General (dirección comercial ≠ fiscal hasta confirmar). */
export function suggestionsFromPharmacy(
  pharmacy: PharmacySuggestionSeed | null | undefined
): Partial<Record<keyof PharmacyBillingFormInput, FieldSuggestion>> {
  if (!pharmacy) return {};
  const out: Partial<Record<keyof PharmacyBillingFormInput, FieldSuggestion>> = {};
  const put = (key: keyof PharmacyBillingFormInput, value: string) => {
    const v = trim(value);
    if (!v) return;
    out[key] = { value: v, source: 'general', sourceLabel: SOURCE_LABELS.general };
  };

  put('commercialName', pharmacy.name ?? '');
  put('legalName', pharmacy.legal_name || pharmacy.name || '');
  put('taxId', pharmacy.cif ?? '');
  put('establishmentAddressLine', pharmacy.address_line ?? '');
  put('establishmentPostalCode', pharmacy.postal_code ?? '');
  put('establishmentCity', pharmacy.city ?? '');
  put('establishmentProvince', pharmacy.province ?? '');
  put('establishmentCountry', pharmacy.country || 'ES');
  put('adminPhone', pharmacy.phone ?? '');
  put('adminEmail', pharmacy.email ?? '');
  put('representativeName', pharmacy.titular_full_name ?? '');
  // El email de facturación no se rellena con el público ni con el de acceso.
  // Domicilio fiscal: no se copia automáticamente como verificado;
  // solo se sugiere mantener «igual que establecimiento» (flag, no dirección inventada).
  return out;
}

/**
 * Valor efectivo para un campo: guardado > vacío con sugerencia > vacío.
 * `saved` tiene prioridad absoluta.
 */
export function resolveFieldValue(input: {
  saved: string;
  suggestion?: FieldSuggestion | null;
  touched: boolean;
  manual: string;
}): { value: string; suggested: boolean; suggestion?: FieldSuggestion } {
  if (input.touched) {
    return { value: input.manual, suggested: false };
  }
  if (trim(input.saved)) {
    return { value: input.saved, suggested: false };
  }
  if (input.suggestion?.value) {
    return {
      value: input.suggestion.value,
      suggested: true,
      suggestion: input.suggestion,
    };
  }
  return { value: input.manual, suggested: false };
}

/** Inicializa formulario: perfil guardado + huecos rellenados con sugerencias. */
export function buildBillingFormWithSuggestions(input: {
  profile: PharmacyBillingProfile;
  pharmacy: PharmacySuggestionSeed;
  revealBank?: boolean;
}): {
  form: PharmacyBillingFormInput;
  suggestedKeys: Array<keyof PharmacyBillingFormInput>;
  suggestions: Partial<Record<keyof PharmacyBillingFormInput, FieldSuggestion>>;
} {
  const suggestions = suggestionsFromPharmacy(input.pharmacy);
  const hasProfile = Boolean(input.profile.id);

  const base: PharmacyBillingFormInput = hasProfile
    ? {
        commercialName: input.profile.commercialName ?? '',
        legalName: input.profile.legalName ?? '',
        taxId: input.profile.taxId ?? '',
        holderType:
          (input.profile.holderType as PharmacyBillingFormInput['holderType']) ??
          '',
        representativeName: input.profile.representativeName ?? '',
        representativeNif: input.profile.representativeNif ?? '',
        representativeTitle: input.profile.representativeTitle ?? '',
        establishmentAddressLine: input.profile.establishmentAddressLine ?? '',
        establishmentPostalCode: input.profile.establishmentPostalCode ?? '',
        establishmentCity: input.profile.establishmentCity ?? '',
        establishmentProvince: input.profile.establishmentProvince ?? '',
        establishmentCountry: input.profile.establishmentCountry ?? 'ES',
        fiscalSameAsEstablishment: input.profile.fiscalSameAsEstablishment,
        fiscalAddressLine: input.profile.fiscalAddressLine ?? '',
        fiscalPostalCode: input.profile.fiscalPostalCode ?? '',
        fiscalCity: input.profile.fiscalCity ?? '',
        fiscalProvince: input.profile.fiscalProvince ?? '',
        fiscalCountry: input.profile.fiscalCountry ?? 'ES',
        billingSameAsFiscal: input.profile.billingSameAsFiscal,
        billingAddressLine: input.profile.billingAddressLine ?? '',
        billingPostalCode: input.profile.billingPostalCode ?? '',
        billingCity: input.profile.billingCity ?? '',
        billingProvince: input.profile.billingProvince ?? '',
        billingCountry: input.profile.billingCountry ?? 'ES',
        adminContactName: input.profile.adminContactName ?? '',
        adminPhone: input.profile.adminPhone ?? '',
        adminEmail: input.profile.adminEmail ?? '',
        billingEmail: input.profile.billingEmail ?? '',
        bankHolder: input.profile.bankHolder ?? '',
        bankIban: input.revealBank ? input.profile.bankIban ?? '' : '',
        bankEntity: input.profile.bankEntity ?? '',
        bankBic: input.profile.bankBic ?? '',
        paymentMethod:
          (input.profile
            .paymentMethod as PharmacyBillingFormInput['paymentMethod']) ?? '',
        billingPeriodicity:
          (input.profile
            .billingPeriodicity as PharmacyBillingFormInput['billingPeriodicity']) ??
          '',
        mandateReference: input.profile.mandateReference ?? '',
        mandateStatus:
          (input.profile
            .mandateStatus as PharmacyBillingFormInput['mandateStatus']) ??
          'none',
        bankDataEffectiveAt: input.profile.bankDataEffectiveAt ?? '',
        notes: input.profile.notes ?? '',
        reason: '',
      }
    : {
        commercialName: '',
        legalName: '',
        taxId: '',
        holderType: '',
        representativeName: '',
        representativeNif: '',
        representativeTitle: '',
        establishmentAddressLine: '',
        establishmentPostalCode: '',
        establishmentCity: '',
        establishmentProvince: '',
        establishmentCountry: 'ES',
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
        adminPhone: '',
        adminEmail: '',
        billingEmail: '',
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

  const suggestedKeys: Array<keyof PharmacyBillingFormInput> = [];
  const form = { ...base };

  for (const [key, sug] of Object.entries(suggestions) as Array<
    [keyof PharmacyBillingFormInput, FieldSuggestion]
  >) {
    if (key === 'reason' || key === 'notes') continue;
    const current = form[key];
    if (typeof current === 'string' && !trim(current) && sug.value) {
      (form as Record<string, unknown>)[key] = sug.value;
      suggestedKeys.push(key);
    }
  }

  return { form, suggestedKeys, suggestions };
}

export const BILLING_REQUIRED_FOR_CONTRACT: Array<{
  key: keyof PharmacyBillingFormInput;
  label: string;
}> = [
  { key: 'legalName', label: 'Razón social' },
  { key: 'taxId', label: 'NIF / CIF' },
  { key: 'establishmentAddressLine', label: 'Dirección del establecimiento' },
  { key: 'billingEmail', label: 'Email de facturación' },
  { key: 'representativeName', label: 'Representante legal' },
  { key: 'representativeNif', label: 'NIF del representante' },
  { key: 'representativeTitle', label: 'Cargo del representante' },
];

export function pendingRequiredBillingFields(
  form: PharmacyBillingFormInput
): Array<{ key: keyof PharmacyBillingFormInput; label: string }> {
  return BILLING_REQUIRED_FOR_CONTRACT.filter(({ key }) => {
    const v = form[key];
    if (typeof v === 'boolean') return false;
    return !trim(String(v ?? ''));
  });
}
