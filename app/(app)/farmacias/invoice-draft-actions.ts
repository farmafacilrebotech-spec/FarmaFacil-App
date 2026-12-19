'use server';

import { revalidatePath } from 'next/cache';

import { createClient } from '@/lib/supabase/server';
import {
  canManageInvoiceDrafts,
  getLatestAcceptedQuoteForPharmacy,
} from '@/lib/commercial/invoice-draft-queries';
import {
  buildInitialInvoiceDraft,
  buildKioskFeeDraft,
  buildRecurringInvoiceDraft,
  pharmacyBillingIsComplete,
  type InvoiceDraftKind,
  type InvoiceDraftLifecycle,
} from '@/lib/commercial/invoice-drafts';
import {
  issuerLegalCompleteness,
  issuerSnapshotForDocument,
  loadCurrentIssuerProfile,
} from '@/lib/issuer/platform-issuer';
import {
  billingSnapshotForDocument,
  effectiveFiscalAddress,
} from '@/lib/pharmacies/billing-profile';
import { getPharmacyBillingProfile } from '@/lib/pharmacies/billing-profile-queries';

export async function createInvoiceDraftSimulationAction(input: {
  pharmacyId: string;
  draftKind: InvoiceDraftKind;
  periodStart?: string;
  billingYear?: number;
}): Promise<{ ok: true; draftId: string } | { ok: false; error: string }> {
  if (!(await canManageInvoiceDrafts())) {
    return { ok: false, error: 'Sin permiso para crear borradores.' };
  }

  const pharmacyId = input.pharmacyId?.trim();
  if (!pharmacyId) return { ok: false, error: 'Farmacia no indicada.' };
  const settings = await createClient()
    .from('pharmacy_settings')
    .select('extra')
    .eq('pharmacy_id', pharmacyId)
    .maybeSingle();
  const extra = settings.data?.extra;
  if (
    extra &&
    typeof extra === 'object' &&
    !Array.isArray(extra) &&
    (extra as Record<string, unknown>).internal_test === true
  ) {
    return {
      ok: false,
      error: 'Farmacia de pruebas internas: no se generan facturas.',
    };
  }

  const quoteRes = await getLatestAcceptedQuoteForPharmacy(pharmacyId);
  if (!quoteRes.ok) return quoteRes;
  if (!quoteRes.quote) {
    return {
      ok: false,
      error: 'No hay presupuesto aceptado. La simulación usa el snapshot aceptado.',
    };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Debes iniciar sesión.' };

  const [issuer, billing] = await Promise.all([
    loadCurrentIssuerProfile(supabase),
    getPharmacyBillingProfile(pharmacyId),
  ]);

  const issuerComplete = issuer
    ? issuerLegalCompleteness(issuer).complete
    : false;
  const billingProfile = billing.ok ? billing.profile : null;
  const fiscal = billingProfile ? effectiveFiscalAddress(billingProfile) : null;
  const pharmacyComplete = pharmacyBillingIsComplete({
    legalName: billingProfile?.legalName ?? null,
    taxId: billingProfile?.taxId ?? null,
    fiscalAddressLine: fiscal?.addressLine ?? null,
  });

  const periodStart =
    input.periodStart?.trim() || new Date().toISOString().slice(0, 10);
  const snap = quoteRes.quote.snapshot;

  let built;
  if (input.draftKind === 'initial') {
    built = buildInitialInvoiceDraft({
      snapshot: snap,
      issuerComplete,
      pharmacyBillingComplete: pharmacyComplete,
      periodStart,
    });
  } else if (input.draftKind === 'kiosk_fee') {
    built = buildKioskFeeDraft({
      snapshot: snap,
      periodStart,
      issuerComplete,
      pharmacyBillingComplete: pharmacyComplete,
    });
  } else if (input.draftKind === 'recurring') {
    built = buildRecurringInvoiceDraft({
      snapshot: snap,
      periodStart,
      billingYear: input.billingYear,
      issuerComplete,
      pharmacyBillingComplete: pharmacyComplete,
    });
  } else {
    return {
      ok: false,
      error: 'Tipo de borrador no soportado en simulación P1 (usa recurring/initial/kiosk_fee).',
    };
  }

  // Dedupe: anular borradores vivos del mismo periodo/tipo antes de insertar
  let voidQuery = supabase
    .from('commercial_invoice_drafts')
    .update({
      lifecycle_status: 'void',
      updated_by: user.id,
      updated_at: new Date().toISOString(),
      notes: 'Anulado por nueva simulación (prevención de duplicados).',
    })
    .eq('pharmacy_id', pharmacyId)
    .eq('draft_kind', built.draftKind)
    .in('lifecycle_status', ['draft', 'preview', 'simulated']);
  voidQuery = built.periodStart
    ? voidQuery.eq('period_start', built.periodStart)
    : voidQuery.is('period_start', null);
  await voidQuery;

  const { data, error } = await supabase
    .from('commercial_invoice_drafts')
    .insert({
      pharmacy_id: pharmacyId,
      quote_id: quoteRes.quote.id,
      draft_kind: built.draftKind,
      lifecycle_status: 'simulated' satisfies InvoiceDraftLifecycle,
      currency: built.currency,
      net_cents: built.netCents,
      tax_cents: built.taxCents,
      total_cents: built.totalCents,
      vat_bps: built.vatBps,
      period_start: built.periodStart,
      period_end: built.periodEnd,
      billing_year: built.billingYear,
      sequence_hint: `SIM-${built.draftKind}-${periodStart}`,
      issuer_snapshot: issuerSnapshotForDocument(issuer),
      pharmacy_billing_snapshot: billingSnapshotForDocument(billingProfile),
      lines_snapshot: built.lines,
      economics_snapshot: {
        ...built.economics,
        quoteId: quoteRes.quote.id,
        quoteReference: quoteRes.quote.referenceCode,
      },
      missing_fields: built.missingFields,
      notes: built.notes,
      created_by: user.id,
      updated_by: user.id,
    })
    .select('id')
    .single();

  if (error || !data) {
    if (error?.code === '23505') {
      return {
        ok: false,
        error: 'Ya existe un borrador activo para ese periodo (duplicado evitado).',
      };
    }
    return { ok: false, error: 'No se ha podido crear el borrador.' };
  }

  revalidatePath(`/farmacias/${pharmacyId}`);
  return { ok: true, draftId: data.id as string };
}

export async function voidInvoiceDraftAction(input: {
  pharmacyId: string;
  draftId: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await canManageInvoiceDrafts())) {
    return { ok: false, error: 'Sin permiso.' };
  }
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Debes iniciar sesión.' };

  const { error } = await supabase
    .from('commercial_invoice_drafts')
    .update({
      lifecycle_status: 'void',
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.draftId)
    .eq('pharmacy_id', input.pharmacyId);

  if (error) return { ok: false, error: 'No se ha podido anular.' };
  revalidatePath(`/farmacias/${input.pharmacyId}`);
  return { ok: true };
}
