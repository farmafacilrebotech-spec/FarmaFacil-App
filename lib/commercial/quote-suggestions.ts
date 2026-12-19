/**
 * Sugerencias comerciales desde General + Facturación y cobros.
 * No inventa. No pisa valores manuales ni guardados del presupuesto.
 */

import type { QuotePharmacyOption } from './quote-types.ts';

export type QuoteSuggestionSource =
  | 'billing'
  | 'general'
  | 'quote_saved'
  | 'none';

export type QuoteFieldSuggestion = {
  value: string;
  source: QuoteSuggestionSource;
  sourceLabel: string;
};

const LABELS: Record<QuoteSuggestionSource, string> = {
  billing: 'Sugerido desde Facturación',
  general: 'Sugerido desde General',
  quote_saved: 'Guardado en presupuesto',
  none: '',
};

function trim(v: string | null | undefined): string {
  return typeof v === 'string' ? v.trim() : '';
}

export function suggestionsFromPharmacyOption(
  pharmacy: QuotePharmacyOption | null | undefined
): {
  clientName?: QuoteFieldSuggestion;
  contactName?: QuoteFieldSuggestion;
  contactEmail?: QuoteFieldSuggestion;
  legalName?: QuoteFieldSuggestion;
  taxId?: QuoteFieldSuggestion;
  fiscalAddress?: QuoteFieldSuggestion;
  paymentMethod?: QuoteFieldSuggestion;
  billingPeriodicity?: QuoteFieldSuggestion;
} {
  if (!pharmacy) return {};
  const out: ReturnType<typeof suggestionsFromPharmacyOption> = {};

  const put = (
    key: keyof typeof out,
    value: string,
    source: QuoteSuggestionSource
  ) => {
    const v = trim(value);
    if (!v) return;
    out[key] = { value: v, source, sourceLabel: LABELS[source] };
  };

  put(
    'clientName',
    pharmacy.commercialName || pharmacy.name,
    pharmacy.commercialName ? 'billing' : 'general'
  );
  put(
    'contactName',
    pharmacy.titularName || '',
    pharmacy.titularName ? 'billing' : 'none'
  );
  // Acceso / contacto comercial: preferir email de farmacia (público) no inventar.
  put(
    'contactEmail',
    pharmacy.contactEmail || pharmacy.email || pharmacy.billingEmail || '',
    pharmacy.contactEmail || pharmacy.email
      ? 'general'
      : pharmacy.billingEmail
        ? 'billing'
        : 'none'
  );
  put(
    'legalName',
    pharmacy.legalName || pharmacy.name,
    pharmacy.legalName ? 'billing' : 'general'
  );
  put('taxId', pharmacy.taxId || pharmacy.cif || '', pharmacy.taxId ? 'billing' : 'general');
  const fiscal = [
    pharmacy.fiscalAddressLine,
    [pharmacy.fiscalPostalCode, pharmacy.fiscalCity].filter(Boolean).join(' '),
    pharmacy.fiscalProvince,
  ]
    .map(trim)
    .filter(Boolean)
    .join(', ');
  put('fiscalAddress', fiscal, fiscal ? 'billing' : 'none');
  put(
    'paymentMethod',
    pharmacy.paymentMethod || '',
    pharmacy.paymentMethod ? 'billing' : 'none'
  );
  put(
    'billingPeriodicity',
    pharmacy.billingPeriodicity || '',
    pharmacy.billingPeriodicity ? 'billing' : 'none'
  );

  return out;
}

/** Valor efectivo: manual touched > saved > suggestion > empty. */
export function resolveSuggestedValue(input: {
  saved: string;
  suggestion?: QuoteFieldSuggestion | null;
  touched: boolean;
  manual: string;
}): { value: string; suggested: boolean; sourceLabel?: string } {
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
      sourceLabel: input.suggestion.sourceLabel,
    };
  }
  return { value: input.manual, suggested: false };
}

/** Búsqueda local por nombre, titular, NIF y localidad. */
export function filterQuotePharmacies(
  pharmacies: QuotePharmacyOption[],
  query: string
): QuotePharmacyOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return pharmacies;
  return pharmacies.filter((p) => {
    const hay = [
      p.name,
      p.commercialName,
      p.legalName,
      p.titularName,
      p.cif,
      p.taxId,
      p.city,
      p.province,
      p.email,
    ]
      .map((x) => (x ?? '').toLowerCase())
      .join(' ');
    return hay.includes(q);
  });
}
