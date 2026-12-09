import { createClient } from '@/lib/supabase/server';
import {
  isCustomerCapable,
  normalizeAccountKind,
  type AccountKind,
} from '@/lib/customer/account-kind';

export type CustomerProfile = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  phone: string | null;
  privacyAcceptedAt: string | null;
  marketingConsentAt: string | null;
  accountKind: AccountKind;
};

export type CustomerAddress = {
  id: string;
  label: string | null;
  recipientName: string | null;
  line1: string;
  line2: string | null;
  postalCode: string;
  city: string;
  province: string | null;
  countryCode: string;
  isDefault: boolean;
};

export type CustomerOrderSummary = {
  id: string;
  pharmacyId: string;
  pharmacyName: string | null;
  pharmacyLogoUrl: string | null;
  displayNumber: string;
  status: string;
  /** Origen (public_qr, kiosk, …). Necesario para presentar el importe. */
  source: string;
  paymentStatus: string;
  totalAmount: number;
  currency: string;
  /**
   * NULL = importe no confirmado por la farmacia (total_amount puede ser > 0).
   * ISO = confirmado (puede ser 0 €).
   */
  amountConfirmedAt: string | null;
  createdAt: string;
  customerName: string | null;
  productCount: number | null;
  unitCount: number | null;
  /**
   * Presupuesto expreso vivo (requires_decision, no consumido).
   * Ausente/false si RPC pre-131.
   */
  expressQuotePending?: boolean;
};

export async function getCustomerProfile(): Promise<
  | { ok: true; profile: CustomerProfile }
  | {
      ok: false;
      error: string;
      code?: 'unauthenticated' | 'not_customer' | 'staff_needs_enable';
    }
> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: 'Debes iniciar sesión.', code: 'unauthenticated' };
  }

  const { data, error } = await supabase
    .from('profiles')
    .select(
      'id, email, full_name, first_name, last_name, phone, account_kind, privacy_accepted_at, marketing_consent_at'
    )
    .eq('id', user.id)
    .maybeSingle();

  if (error) {
    console.error('[customer] profile', error.code, error.message);
    return {
      ok: false,
      error:
        'No se ha podido cargar el perfil. Si acaba de aplicarse la migración 064/071, reinicia la sesión.',
    };
  }
  if (!data) {
    return { ok: false, error: 'Perfil no encontrado.', code: 'not_customer' };
  }

  const row = data as Record<string, unknown>;
  const accountKind = normalizeAccountKind(
    (row.account_kind as string | null) ?? null
  );

  if (!isCustomerCapable(accountKind)) {
    return {
      ok: false,
      error:
        'Tu cuenta de personal aún no tiene el área cliente activada. Puedes activarla aquí.',
      code: 'staff_needs_enable',
    };
  }

  return {
    ok: true,
    profile: {
      id: String(row.id),
      email: String(row.email ?? user.email ?? ''),
      firstName: (row.first_name as string | null) ?? null,
      lastName: (row.last_name as string | null) ?? null,
      fullName: (row.full_name as string | null) ?? null,
      phone: (row.phone as string | null) ?? null,
      privacyAcceptedAt: (row.privacy_accepted_at as string | null) ?? null,
      marketingConsentAt: (row.marketing_consent_at as string | null) ?? null,
      accountKind,
    },
  };
}

export async function listCustomerAddresses(): Promise<
  | { ok: true; addresses: CustomerAddress[] }
  | { ok: false; error: string }
> {
  const profile = await getCustomerProfile();
  if (!profile.ok) return { ok: false, error: profile.error };

  const supabase = createClient();
  const { data, error } = await supabase
    .from('customer_addresses')
    .select(
      'id, label, recipient_name, line1, line2, postal_code, city, province, country_code, is_default'
    )
    .eq('profile_id', profile.profile.id)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) {
    console.error('[customer] addresses', error.code, error.message);
    return { ok: false, error: 'No se han podido cargar las direcciones.' };
  }

  return {
    ok: true,
    addresses: (data ?? []).map((r) => ({
      id: r.id as string,
      label: (r.label as string | null) ?? null,
      recipientName: (r.recipient_name as string | null) ?? null,
      line1: r.line1 as string,
      line2: (r.line2 as string | null) ?? null,
      postalCode: r.postal_code as string,
      city: r.city as string,
      province: (r.province as string | null) ?? null,
      countryCode: (r.country_code as string) ?? 'ES',
      isDefault: Boolean(r.is_default),
    })),
  };
}

export async function listCustomerOrders(): Promise<
  | { ok: true; orders: CustomerOrderSummary[] }
  | { ok: false; error: string }
> {
  const profile = await getCustomerProfile();
  if (!profile.ok) return { ok: false, error: profile.error };

  const supabase = createClient();
  // Tras staff_hide, authenticated no puede filtrar por customer_profile_id
  // en PostgREST; el listado va por RPC SECURITY DEFINER.
  const { data, error } = await supabase.rpc('ff_list_my_customer_orders_v1', {
    p_limit: 50,
  });

  if (error) {
    console.error('[customer] orders rpc', error.code, error.message);
    return {
      ok: false,
      error: 'No se han podido cargar los pedidos. Inténtalo de nuevo.',
    };
  }

  const payload = data as {
    status?: string;
    orders?: Array<Record<string, unknown>>;
  } | null;

  if (!payload || payload.status !== 'ok') {
    return {
      ok: false,
      error:
        payload?.status === 'forbidden'
          ? 'Tu cuenta no tiene acceso al área de pedidos de cliente.'
          : 'No se han podido cargar los pedidos.',
    };
  }

  return {
    ok: true,
    orders: (payload.orders ?? []).map((r) => ({
      id: String(r.id ?? ''),
      pharmacyId: String(r.pharmacyId ?? ''),
      pharmacyName:
        r.pharmacyName != null && String(r.pharmacyName).trim() !== ''
          ? String(r.pharmacyName)
          : null,
      pharmacyLogoUrl:
        r.pharmacyLogoUrl != null && String(r.pharmacyLogoUrl).trim() !== ''
          ? String(r.pharmacyLogoUrl)
          : null,
      displayNumber: String(r.displayNumber ?? ''),
      status: String(r.status ?? ''),
      source: String(r.source ?? 'other'),
      paymentStatus: String(r.paymentStatus ?? 'unpaid'),
      totalAmount: Number(r.totalAmount ?? 0),
      currency: String(r.currency ?? 'EUR'),
      amountConfirmedAt: (r.amountConfirmedAt as string | null) ?? null,
      createdAt: String(r.createdAt ?? ''),
      customerName: (r.customerName as string | null) ?? null,
      productCount:
        r.productCount != null && Number.isFinite(Number(r.productCount))
          ? Number(r.productCount)
          : null,
      unitCount:
        r.unitCount != null && Number.isFinite(Number(r.unitCount))
          ? Number(r.unitCount)
          : null,
      expressQuotePending: r.expressQuotePending === true,
    })),
  };
}
