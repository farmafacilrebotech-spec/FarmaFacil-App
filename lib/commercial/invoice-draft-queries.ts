import { createClient } from '@/lib/supabase/server';
import { hasPlatformPermission } from '@/lib/auth/platform';
import type {
  InvoiceDraftKind,
  InvoiceDraftLifecycle,
  InvoiceDraftLine,
} from './invoice-drafts.ts';

export type CommercialInvoiceDraftRow = {
  id: string;
  pharmacyId: string;
  quoteId: string | null;
  contractId: string | null;
  draftKind: InvoiceDraftKind;
  lifecycleStatus: InvoiceDraftLifecycle;
  currency: string;
  netCents: number;
  taxCents: number;
  totalCents: number;
  vatBps: number;
  periodStart: string | null;
  periodEnd: string | null;
  billingYear: number | null;
  sequenceHint: string | null;
  issuerSnapshot: Record<string, unknown>;
  pharmacyBillingSnapshot: Record<string, unknown>;
  linesSnapshot: InvoiceDraftLine[];
  economicsSnapshot: Record<string, unknown>;
  missingFields: string[];
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export async function canManageInvoiceDrafts(): Promise<boolean> {
  const a = await hasPlatformPermission('platform.subscriptions.manage');
  if (a.ok) return true;
  const b = await hasPlatformPermission('platform.commercial_quotes.manage');
  return b.ok;
}

function mapRow(raw: Record<string, unknown>): CommercialInvoiceDraftRow {
  return {
    id: raw.id as string,
    pharmacyId: raw.pharmacy_id as string,
    quoteId: (raw.quote_id as string | null) ?? null,
    contractId: (raw.contract_id as string | null) ?? null,
    draftKind: raw.draft_kind as InvoiceDraftKind,
    lifecycleStatus: raw.lifecycle_status as InvoiceDraftLifecycle,
    currency: (raw.currency as string) ?? 'EUR',
    netCents: Number(raw.net_cents ?? 0),
    taxCents: Number(raw.tax_cents ?? 0),
    totalCents: Number(raw.total_cents ?? 0),
    vatBps: Number(raw.vat_bps ?? 2100),
    periodStart: (raw.period_start as string | null) ?? null,
    periodEnd: (raw.period_end as string | null) ?? null,
    billingYear: raw.billing_year != null ? Number(raw.billing_year) : null,
    sequenceHint: (raw.sequence_hint as string | null) ?? null,
    issuerSnapshot: (raw.issuer_snapshot as Record<string, unknown>) ?? {},
    pharmacyBillingSnapshot:
      (raw.pharmacy_billing_snapshot as Record<string, unknown>) ?? {},
    linesSnapshot: (raw.lines_snapshot as InvoiceDraftLine[]) ?? [],
    economicsSnapshot:
      (raw.economics_snapshot as Record<string, unknown>) ?? {},
    missingFields: Array.isArray(raw.missing_fields)
      ? (raw.missing_fields as string[])
      : [],
    notes: (raw.notes as string | null) ?? null,
    createdAt: raw.created_at as string,
    updatedAt: raw.updated_at as string,
  };
}

export async function listInvoiceDraftsForPharmacy(
  pharmacyId: string
): Promise<
  | { ok: true; drafts: CommercialInvoiceDraftRow[] }
  | { ok: false; error: string }
> {
  if (!(await canManageInvoiceDrafts())) {
    return { ok: false, error: 'Sin permiso para ver borradores de factura.' };
  }

  const supabase = createClient();
  const { data, error } = await supabase
    .from('commercial_invoice_drafts')
    .select('*')
    .eq('pharmacy_id', pharmacyId)
    .order('created_at', { ascending: false })
    .limit(80);

  if (error) {
    return { ok: false, error: 'No se han podido cargar los borradores.' };
  }

  return {
    ok: true,
    drafts: (data ?? []).map((r) => mapRow(r as Record<string, unknown>)),
  };
}

export async function getLatestAcceptedQuoteForPharmacy(
  pharmacyId: string
): Promise<
  | {
      ok: true;
      quote: {
        id: string;
        referenceCode: string | null;
        status: string;
        snapshot: import('./quote-types.ts').CommercialQuoteSnapshot;
      } | null;
    }
  | { ok: false; error: string }
> {
  if (!(await canManageInvoiceDrafts())) {
    return { ok: false, error: 'Sin permiso.' };
  }
  const supabase = createClient();
  const { data, error } = await supabase
    .from('commercial_quotes')
    .select('id, reference_code, status, snapshot')
    .eq('pharmacy_id', pharmacyId)
    .eq('status', 'accepted')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    return { ok: false, error: 'No se ha podido cargar el presupuesto.' };
  }
  if (!data) return { ok: true, quote: null };
  const snapshot = data.snapshot as { internalTestSimulation?: boolean } | null;
  if (snapshot?.internalTestSimulation) return { ok: true, quote: null };

  return {
    ok: true,
    quote: {
      id: data.id as string,
      referenceCode: (data.reference_code as string | null) ?? null,
      status: data.status as string,
      snapshot: data.snapshot as import('./quote-types.ts').CommercialQuoteSnapshot,
    },
  };
}
