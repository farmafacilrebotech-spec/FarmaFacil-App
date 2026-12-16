import { createClient } from '@/lib/supabase/server';
import { hasPlatformPermission } from '@/lib/auth/platform';
import { parseQuoteInternalMeta } from './quote-meta';
import type {
  CommercialQuoteListItem,
  CommercialQuoteSnapshot,
  CommercialQuoteStatus,
  QuotePharmacyOption,
} from './quote-types';

export async function canManageCommercialQuotes(): Promise<boolean> {
  const r = await hasPlatformPermission('platform.commercial_quotes.manage');
  return r.ok;
}

function mapSnapshot(raw: unknown): CommercialQuoteSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as CommercialQuoteSnapshot;
  if (s.v !== 1) return null;
  return s;
}

const QUOTE_SELECT = `
      id,
      reference_code,
      status,
      prospect_name,
      pharmacy_id,
      commercial_sku_key,
      billing_interval,
      kiosk_count,
      one_time_net_cents,
      recurring_net_cents,
      first_year_net_cents,
      first_year_gross_cents,
      valid_until,
      notes,
      internal_notes,
      snapshot,
      created_at,
      updated_at,
      pharmacy:pharmacies ( id, name )
    `;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapQuoteRow(row: any): CommercialQuoteListItem {
  const snapshot = mapSnapshot(row.snapshot);
  const meta = parseQuoteInternalMeta(
    (row.internal_notes as string | null) ?? null
  );
  const pharmacyJoin = row.pharmacy as
    | { id: string; name: string }
    | { id: string; name: string }[]
    | null;
  const pharmacy = Array.isArray(pharmacyJoin)
    ? pharmacyJoin[0]
    : pharmacyJoin;

  return {
    id: row.id as string,
    referenceCode: (row.reference_code as string | null) ?? null,
    status: row.status as CommercialQuoteStatus,
    prospectName: (row.prospect_name as string | null) ?? null,
    pharmacyId: (row.pharmacy_id as string | null) ?? null,
    pharmacyName:
      pharmacy?.name ??
      snapshot?.pharmacyName ??
      (row.prospect_name as string | null) ??
      null,
    commercialSkuKey: row.commercial_sku_key as string,
    billingInterval: row.billing_interval as 'monthly' | 'annual',
    kioskCount: Number(row.kiosk_count ?? 0),
    oneTimeNetCents: Number(row.one_time_net_cents ?? 0),
    recurringNetCents: Number(row.recurring_net_cents ?? 0),
    firstYearNetCents: Number(row.first_year_net_cents ?? 0),
    firstYearGrossCents: Number(row.first_year_gross_cents ?? 0),
    validUntil: (row.valid_until as string | null) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    contactName: snapshot?.contactName ?? null,
    contactEmail: snapshot?.contactEmail ?? null,
    snapshot,
    history: meta.history,
    emailSends: meta.emailSends,
    notes: (row.notes as string | null) ?? null,
  };
}

export async function listCommercialQuotes(): Promise<
  | { ok: true; quotes: CommercialQuoteListItem[] }
  | { ok: false; error: string }
> {
  if (!(await canManageCommercialQuotes())) {
    return {
      ok: false,
      error: 'Sin permiso para gestionar presupuestos comerciales.',
    };
  }

  const supabase = createClient();
  const { data, error } = await supabase
    .from('commercial_quotes')
    .select(QUOTE_SELECT)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    console.error('[commercial-quotes] list', error.code, error.message);
    return { ok: false, error: 'No se han podido cargar los presupuestos.' };
  }

  return { ok: true, quotes: (data ?? []).map(mapQuoteRow) };
}

/** Presupuestos de una farmacia (más recientes primero). Solo lectura. */
export async function listCommercialQuotesForPharmacy(
  pharmacyId: string
): Promise<
  | { ok: true; quotes: CommercialQuoteListItem[] }
  | { ok: false; error: string }
> {
  if (!(await canManageCommercialQuotes())) {
    return {
      ok: false,
      error: 'Sin permiso para gestionar presupuestos comerciales.',
    };
  }

  const supabase = createClient();
  const { data, error } = await supabase
    .from('commercial_quotes')
    .select(QUOTE_SELECT)
    .eq('pharmacy_id', pharmacyId)
    .order('created_at', { ascending: false })
    .limit(20);

  if (error) {
    console.error('[commercial-quotes] list pharmacy', error.code, error.message);
    return { ok: false, error: 'No se han podido cargar los presupuestos.' };
  }

  return { ok: true, quotes: (data ?? []).map(mapQuoteRow) };
}

/** Un presupuesto por id (mismo select que el listado). */
export async function getCommercialQuoteById(
  id: string
): Promise<
  | { ok: true; quote: CommercialQuoteListItem }
  | { ok: false; error: string; notFound?: boolean }
> {
  if (!(await canManageCommercialQuotes())) {
    return {
      ok: false,
      error: 'Sin permiso para gestionar presupuestos comerciales.',
    };
  }

  const supabase = createClient();
  const { data, error } = await supabase
    .from('commercial_quotes')
    .select(QUOTE_SELECT)
    .eq('id', id)
    .maybeSingle();

  if (error) {
    console.error('[commercial-quotes] get', error.code, error.message);
    return { ok: false, error: 'No se ha podido cargar el presupuesto.' };
  }
  if (!data) {
    return { ok: false, error: 'Presupuesto no encontrado.', notFound: true };
  }
  return { ok: true, quote: mapQuoteRow(data) };
}

export async function listQuotePharmacyOptions(): Promise<QuotePharmacyOption[]> {
  const supabase = createClient();
  // Sin filtro comercial: incluye Registrada, piloto, suscripción, pendientes.
  // Límite alto (no Cartera). Búsqueda se hace en cliente.
  const { data, error } = await supabase
    .from('pharmacies')
    .select(
      'id, name, legal_name, cif, email, phone, city, province, address_line, postal_code, country, status, plan:plans(key)'
    )
    .order('name', { ascending: true })
    .limit(2000);

  if (error) {
    console.error('[commercial-quotes] pharmacies', error.code, error.message);
    return [];
  }

  const pharmacyIds = (data ?? []).map((r) => r.id as string);
  const billingByPharmacy = new Map<
    string,
    {
      commercial_name: string | null;
      legal_name: string | null;
      tax_id: string | null;
      representative_name: string | null;
      admin_contact_name: string | null;
      admin_email: string | null;
      billing_email: string | null;
      payment_method: string | null;
      billing_periodicity: string | null;
      fiscal_same_as_establishment: boolean | null;
      fiscal_address_line: string | null;
      fiscal_postal_code: string | null;
      fiscal_city: string | null;
      fiscal_province: string | null;
      fiscal_country: string | null;
      establishment_address_line: string | null;
      establishment_postal_code: string | null;
      establishment_city: string | null;
      establishment_province: string | null;
      establishment_country: string | null;
    }
  >();

  if (pharmacyIds.length > 0) {
    const { data: billingRows, error: billingError } = await supabase
      .from('pharmacy_billing_profiles')
      .select(
        'pharmacy_id, commercial_name, legal_name, tax_id, representative_name, admin_contact_name, admin_email, billing_email, payment_method, billing_periodicity, fiscal_same_as_establishment, fiscal_address_line, fiscal_postal_code, fiscal_city, fiscal_province, fiscal_country, establishment_address_line, establishment_postal_code, establishment_city, establishment_province, establishment_country'
      )
      .in('pharmacy_id', pharmacyIds);
    if (billingError) {
      console.error(
        '[commercial-quotes] billing profiles',
        billingError.code,
        billingError.message
      );
    }
    for (const row of billingRows ?? []) {
      billingByPharmacy.set(row.pharmacy_id as string, {
        commercial_name: (row.commercial_name as string | null) ?? null,
        legal_name: (row.legal_name as string | null) ?? null,
        tax_id: (row.tax_id as string | null) ?? null,
        representative_name: (row.representative_name as string | null) ?? null,
        admin_contact_name: (row.admin_contact_name as string | null) ?? null,
        admin_email: (row.admin_email as string | null) ?? null,
        billing_email: (row.billing_email as string | null) ?? null,
        payment_method: (row.payment_method as string | null) ?? null,
        billing_periodicity: (row.billing_periodicity as string | null) ?? null,
        fiscal_same_as_establishment:
          (row.fiscal_same_as_establishment as boolean | null) ?? true,
        fiscal_address_line: (row.fiscal_address_line as string | null) ?? null,
        fiscal_postal_code: (row.fiscal_postal_code as string | null) ?? null,
        fiscal_city: (row.fiscal_city as string | null) ?? null,
        fiscal_province: (row.fiscal_province as string | null) ?? null,
        fiscal_country: (row.fiscal_country as string | null) ?? null,
        establishment_address_line:
          (row.establishment_address_line as string | null) ?? null,
        establishment_postal_code:
          (row.establishment_postal_code as string | null) ?? null,
        establishment_city: (row.establishment_city as string | null) ?? null,
        establishment_province:
          (row.establishment_province as string | null) ?? null,
        establishment_country:
          (row.establishment_country as string | null) ?? null,
      });
    }
  }

  return (data ?? []).map((r) => {
    const id = r.id as string;
    const billing = billingByPharmacy.get(id);
    const fiscalSame = billing?.fiscal_same_as_establishment !== false;
    const fiscalAddressLine = fiscalSame
      ? billing?.establishment_address_line ??
        (r.address_line as string | null) ??
        null
      : billing?.fiscal_address_line ?? null;
    const fiscalPostalCode = fiscalSame
      ? billing?.establishment_postal_code ??
        (r.postal_code as string | null) ??
        null
      : billing?.fiscal_postal_code ?? null;
    const fiscalCity = fiscalSame
      ? billing?.establishment_city ?? (r.city as string | null) ?? null
      : billing?.fiscal_city ?? null;
    const fiscalProvince = fiscalSame
      ? billing?.establishment_province ??
        (r.province as string | null) ??
        null
      : billing?.fiscal_province ?? null;
    const fiscalCountry = fiscalSame
      ? billing?.establishment_country ??
        (r.country as string | null) ??
        'ES'
      : billing?.fiscal_country ?? 'ES';

    // Titular: representante de facturación. No usar admin_contact_name
    // (puede ser dirección u otro dato residual, p. ej. «Maria»).
    const titularName =
      (billing?.representative_name ?? '').trim() ||
      (billing?.legal_name ?? '').trim() ||
      null;

    const planRel = r.plan as { key?: string } | { key?: string }[] | null;
    const planKey = Array.isArray(planRel)
      ? planRel[0]?.key ?? null
      : planRel?.key ?? null;

    return {
      id,
      name: r.name as string,
      email: (r.email as string | null) ?? null,
      phone: (r.phone as string | null) ?? null,
      legalName:
        billing?.legal_name ?? (r.legal_name as string | null) ?? null,
      cif: (r.cif as string | null) ?? null,
      city: (r.city as string | null) ?? null,
      province: (r.province as string | null) ?? null,
      titularName,
      contactEmail: (r.email as string | null) ?? null,
      billingEmail: billing?.billing_email ?? null,
      paymentMethod: billing?.payment_method ?? null,
      billingPeriodicity: billing?.billing_periodicity ?? null,
      fiscalAddressLine,
      fiscalPostalCode,
      fiscalCity,
      fiscalProvince,
      fiscalCountry,
      taxId: billing?.tax_id ?? (r.cif as string | null) ?? null,
      commercialName: billing?.commercial_name ?? (r.name as string),
      status: (r.status as string | null) ?? null,
      planKey,
    };
  });
}

export async function resolveCurrentTariffVersionId(): Promise<string | null> {
  const supabase = createClient();

  const { data, error } = await supabase.rpc(
    'ff_list_commercial_tariff_versions_commercial_v1'
  );
  if (error) {
    console.error('[commercial-quotes] tariff version', error.code, error.message);
    return null;
  }
  const rows = Array.isArray(data) ? data : data ? [data] : [];
  const current =
    rows.find((r) => (r as { is_current?: boolean }).is_current) ?? rows[0];
  if (!current || typeof current !== 'object') return null;
  const id = (current as { id?: string }).id;
  return typeof id === 'string' ? id : null;
}
