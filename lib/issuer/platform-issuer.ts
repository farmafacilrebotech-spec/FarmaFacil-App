/**
 * Fuente única de datos del emisor FarmaFácil / ReBoTech.
 * Tabla `platform_issuer_profile` (is_current). No inventar NIF/domicilio.
 */

import type { ContractPartyFarmafacil } from '../contracts/types.ts';
import type { SupabaseClient } from '@supabase/supabase-js';

export type PlatformIssuerProfileRow = {
  id: string;
  commercial_name: string | null;
  legal_name: string | null;
  tax_id: string | null;
  fiscal_address: string | null;
  phone: string | null;
  billing_email: string | null;
  web: string | null;
  bank_iban: string | null;
  bank_holder: string | null;
  bank_bic: string | null;
  commercial_registry: string | null;
  representative_name: string | null;
  representative_nif: string | null;
  representative_title: string | null;
  invoice_series_prefix: string | null;
  notes: string | null;
  is_current: boolean;
};

function trimOrNull(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  return t.length > 0 ? t : null;
}

export function issuerLegalCompleteness(row: {
  legal_name?: string | null;
  tax_id?: string | null;
  fiscal_address?: string | null;
  representative_name?: string | null;
  representative_nif?: string | null;
  representative_title?: string | null;
}): { complete: boolean; missing: string[] } {
  const checks: Array<[string, string | null | undefined]> = [
    ['legal_name', row.legal_name],
    ['tax_id', row.tax_id],
    ['fiscal_address', row.fiscal_address],
    ['representative_name', row.representative_name],
    ['representative_nif', row.representative_nif],
    ['representative_title', row.representative_title],
  ];
  const missing = checks
    .filter(([, v]) => !trimOrNull(v ?? null))
    .map(([k]) => k);
  return { complete: missing.length === 0, missing };
}

/** Mapea fila de emisor a parte contractual (sin inventar datos). */
export function partyFromIssuerProfile(
  row: Partial<PlatformIssuerProfileRow> | null | undefined,
  fallbackLegalName = 'ReBoTech Solutions, S.L.'
): ContractPartyFarmafacil {
  const legalName =
    trimOrNull(row?.legal_name) ??
    trimOrNull(row?.commercial_name) ??
    fallbackLegalName;
  const completeness = issuerLegalCompleteness({
    legal_name: row?.legal_name,
    tax_id: row?.tax_id,
    fiscal_address: row?.fiscal_address,
    representative_name: row?.representative_name,
    representative_nif: row?.representative_nif,
    representative_title: row?.representative_title,
  });

  return {
    legalName,
    cif: trimOrNull(row?.tax_id),
    address: trimOrNull(row?.fiscal_address),
    representativeName: trimOrNull(row?.representative_name),
    representativeNif: trimOrNull(row?.representative_nif),
    representativeTitle: trimOrNull(row?.representative_title),
    entityConfirmed: completeness.complete,
  };
}

export async function loadCurrentIssuerProfile(
  supabase: SupabaseClient
): Promise<PlatformIssuerProfileRow | null> {
  const { data, error } = await supabase
    .from('platform_issuer_profile')
    .select(
      [
        'id',
        'commercial_name',
        'legal_name',
        'tax_id',
        'fiscal_address',
        'phone',
        'billing_email',
        'web',
        'bank_iban',
        'bank_holder',
        'bank_bic',
        'commercial_registry',
        'representative_name',
        'representative_nif',
        'representative_title',
        'invoice_series_prefix',
        'notes',
        'is_current',
      ].join(', ')
    )
    .eq('is_current', true)
    .maybeSingle();

  if (error || !data) return null;
  return data as PlatformIssuerProfileRow;
}

/** Snapshot seguro para facturas/contratos (sin reutilizar IBAN en UI pública). */
export function issuerSnapshotForDocument(
  row: PlatformIssuerProfileRow | null
): Record<string, unknown> {
  if (!row) return {};
  const { complete, missing } = issuerLegalCompleteness(row);
  return {
    id: row.id,
    commercialName: row.commercial_name,
    legalName: row.legal_name,
    taxId: row.tax_id,
    fiscalAddress: row.fiscal_address,
    phone: row.phone,
    billingEmail: row.billing_email,
    web: row.web,
    bankHolder: row.bank_holder,
    bankIbanMasked: maskIban(row.bank_iban),
    bankBic: row.bank_bic,
    representativeName: row.representative_name,
    representativeNif: row.representative_nif,
    representativeTitle: row.representative_title,
    invoiceSeriesPrefix: row.invoice_series_prefix,
    legalComplete: complete,
    missingLegalFields: missing,
  };
}

export function maskIban(iban: string | null | undefined): string | null {
  const raw = (iban ?? '').replace(/\s+/g, '').toUpperCase();
  if (!raw) return null;
  if (raw.length <= 8) return '••••';
  return `${raw.slice(0, 4)} •••• •••• ${raw.slice(-4)}`;
}
