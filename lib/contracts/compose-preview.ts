import type { CommercialQuoteSnapshot } from '../commercial/quote-types.ts';

import { buildContractPreview } from './build-preview.ts';
import { loadFarmafacilParty, buildPharmacyParty } from './party-data.ts';
import { selectContractTemplateKey } from './select-template.ts';
import {
  loadContractsStatus,
  loadLegalApprovalStatus,
} from './template-loader.ts';
import type { ContractPreviewModel } from './types.ts';
import { createClient } from '@/lib/supabase/server';
import { loadCurrentIssuerProfile } from '@/lib/issuer/platform-issuer';
import {
  effectiveFiscalAddress,
  mapBillingRow,
} from '@/lib/pharmacies/billing-profile';

export async function composeContractPreviewFromQuote(input: {
  quoteId: string;
  quoteReference: string | null;
  quoteStatus: string;
  snapshot: CommercialQuoteSnapshot;
  pharmacy?: {
    id?: string | null;
    name?: string | null;
    legal_name?: string | null;
    cif?: string | null;
    titular_colegiado?: string | null;
    official_pharmacy_code?: string | null;
    address_line?: string | null;
    postal_code?: string | null;
    city?: string | null;
    province?: string | null;
    country?: string | null;
  } | null;
  pharmacySignerName?: string | null;
  pharmacySignerNif?: string | null;
  pharmacySignerTitle?: string | null;
  operational?: Record<string, string | null | undefined>;
  cwd?: string;
}): Promise<ContractPreviewModel> {
  const snap = input.snapshot;
  const modality = selectContractTemplateKey({
    planId: snap.planId,
    kioskCount: snap.kioskCount,
  });

  const [status, legalApproval] = await Promise.all([
    loadContractsStatus(input.cwd),
    loadLegalApprovalStatus(input.cwd),
  ]);

  let issuer = null;
  let billingFiscal: {
    legalName: string | null;
    cif: string | null;
    addressLine: string | null;
    postalCode: string | null;
    city: string | null;
    province: string | null;
    country: string | null;
    representativeName: string | null;
    representativeNif: string | null;
    representativeTitle: string | null;
  } | null = null;

  try {
    const supabase = createClient();
    issuer = await loadCurrentIssuerProfile(supabase);
    const pharmacyId = input.pharmacy?.id ?? snap.pharmacyId;
    if (pharmacyId) {
      const { data } = await supabase
        .from('pharmacy_billing_profiles')
        .select('*')
        .eq('pharmacy_id', pharmacyId)
        .maybeSingle();
      if (data) {
        const profile = mapBillingRow(data as Record<string, unknown>, {
          pharmacyId,
          revealBank: false,
        });
        const fiscal = effectiveFiscalAddress(profile);
        billingFiscal = {
          legalName: profile.legalName,
          cif: profile.taxId,
          addressLine: fiscal.addressLine,
          postalCode: fiscal.postalCode,
          city: fiscal.city,
          province: fiscal.province,
          country: fiscal.country,
          representativeName: profile.representativeName,
          representativeNif: profile.representativeNif,
          representativeTitle: profile.representativeTitle,
        };
      }
    }
  } catch {
    // Tests / entornos sin cookies: seguir con STATUS/env.
    issuer = null;
  }

  const pharmacyCif =
    billingFiscal?.cif?.trim() ||
    input.pharmacy?.cif?.trim() ||
    (snap as { pharmacyCif?: string | null }).pharmacyCif ||
    null;

  const pharmacy = buildPharmacyParty({
    pharmacyId: input.pharmacy?.id ?? snap.pharmacyId,
    name: input.pharmacy?.name ?? snap.pharmacyName ?? snap.clientName,
    legalName:
      billingFiscal?.legalName ??
      input.pharmacy?.legal_name ??
      snap.pharmacyName ??
      snap.clientName,
    cif: pharmacyCif,
    addressLine:
      billingFiscal?.addressLine ?? input.pharmacy?.address_line ?? null,
    postalCode:
      billingFiscal?.postalCode ?? input.pharmacy?.postal_code ?? null,
    city: billingFiscal?.city ?? input.pharmacy?.city ?? null,
    province: billingFiscal?.province ?? input.pharmacy?.province ?? null,
    country: billingFiscal?.country ?? input.pharmacy?.country ?? null,
    titularColegiado: input.pharmacy?.titular_colegiado ?? null,
    officialPharmacyCode: input.pharmacy?.official_pharmacy_code ?? null,
    representativeName:
      input.pharmacySignerName?.trim() ||
      billingFiscal?.representativeName ||
      null,
    representativeNif:
      input.pharmacySignerNif?.trim() ||
      billingFiscal?.representativeNif ||
      null,
    representativeTitle:
      input.pharmacySignerTitle?.trim() ||
      billingFiscal?.representativeTitle ||
      null,
    contactEmail: snap.contactEmail,
    contactName: snap.contactName,
  });

  const farmafacil = loadFarmafacilParty({
    rebotech: status.rebotech,
    issuer,
  });

  return buildContractPreview({
    modality,
    legalApproval,
    quoteId: input.quoteId,
    quoteReference: input.quoteReference,
    quoteStatus: input.quoteStatus,
    snapshot: snap,
    farmafacil,
    pharmacy,
    operational: input.operational,
  });
}
