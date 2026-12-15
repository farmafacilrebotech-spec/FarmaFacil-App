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

function mapCustomerOrderSummary(
  r: Record<string, unknown>
): CustomerOrderSummary {
  return {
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
  };
}

export async function listCustomerOrders(opts?: {
  limit?: number;
  offset?: number;
  /**
   * public_id de la farmacia activa (`/e/{publicId}/…`).
   * Filtra pedidos operativos a esa farmacia (mig. 144). Obligatorio en área cliente.
   */
  publicId?: string | null;
}): Promise<
  | {
      ok: true;
      orders: CustomerOrderSummary[];
      total: number;
      hasMore: boolean;
      offset: number;
      limit: number;
    }
  | { ok: false; error: string }
> {
  const profile = await getCustomerProfile();
  if (!profile.ok) return { ok: false, error: profile.error };

  const limit = Math.max(1, Math.min(opts?.limit ?? 50, 100));
  const offset = Math.max(0, opts?.offset ?? 0);
  const publicId = opts?.publicId?.trim()
    ? opts.publicId.trim().toLowerCase()
    : null;

  const supabase = createClient();
  // Tras staff_hide, authenticated no puede filtrar por customer_profile_id
  // en PostgREST; el listado va por RPC SECURITY DEFINER.
  const { data, error } = await supabase.rpc('ff_list_my_customer_orders_v1', {
    p_limit: limit,
    p_offset: offset,
    p_public_id: publicId,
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
    total?: number;
    hasMore?: boolean;
    offset?: number;
    limit?: number;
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

  const orders = (payload.orders ?? []).map(mapCustomerOrderSummary);
  const total =
    payload.total != null && Number.isFinite(Number(payload.total))
      ? Number(payload.total)
      : orders.length;

  return {
    ok: true,
    orders,
    total,
    hasMore: payload.hasMore === true || offset + orders.length < total,
    offset: payload.offset != null ? Number(payload.offset) : offset,
    limit: payload.limit != null ? Number(payload.limit) : limit,
  };
}

export type CustomerOrderDetailItem = {
  id: string;
  productId: string | null;
  productName: string;
  brand: string | null;
  quantity: number;
  returnedQuantity: number;
  unitPrice: number;
  lineTotal: number;
  pricePending: boolean;
};

export type CustomerOrderDetail = {
  id: string;
  pharmacyId: string;
  pharmacyName: string | null;
  pharmacyLogoUrl: string | null;
  displayNumber: string;
  status: string;
  source: string;
  paymentStatus: string;
  totalAmount: number;
  currency: string;
  amountConfirmedAt: string | null;
  createdAt: string;
  items: CustomerOrderDetailItem[];
  returns: {
    hasReturns: boolean;
    returnedAmount: number;
    kind?: 'partial' | 'total' | null;
  };
};

export async function getCustomerOrderDetail(
  orderId: string
): Promise<
  | { ok: true; order: CustomerOrderDetail }
  | { ok: false; error: string; code?: 'not_found' | 'forbidden' }
> {
  const profile = await getCustomerProfile();
  if (!profile.ok) return { ok: false, error: profile.error };

  const id = orderId.trim();
  if (!id) {
    return { ok: false, error: 'Pedido no encontrado.', code: 'not_found' };
  }

  const supabase = createClient();
  const { data, error } = await supabase.rpc('ff_get_my_customer_order_v1', {
    p_order_id: id,
  });

  if (error) {
    console.error('[customer] order detail rpc', error.code, error.message);
    return { ok: false, error: 'No se ha podido cargar el pedido.' };
  }

  const payload = data as {
    status?: string;
    order?: Record<string, unknown>;
  } | null;

  if (!payload || payload.status !== 'ok' || !payload.order) {
    if (payload?.status === 'not_found') {
      return { ok: false, error: 'Pedido no encontrado.', code: 'not_found' };
    }
    if (payload?.status === 'forbidden') {
      return {
        ok: false,
        error: 'Tu cuenta no tiene acceso a este pedido.',
        code: 'forbidden',
      };
    }
    return { ok: false, error: 'No se ha podido cargar el pedido.' };
  }

  const o = payload.order;
  const itemsRaw = Array.isArray(o.items) ? o.items : [];
  const returnsRaw =
    o.returns && typeof o.returns === 'object'
      ? (o.returns as Record<string, unknown>)
      : {};

  return {
    ok: true,
    order: {
      id: String(o.id ?? ''),
      pharmacyId: String(o.pharmacyId ?? ''),
      pharmacyName:
        o.pharmacyName != null && String(o.pharmacyName).trim() !== ''
          ? String(o.pharmacyName)
          : null,
      pharmacyLogoUrl:
        o.pharmacyLogoUrl != null && String(o.pharmacyLogoUrl).trim() !== ''
          ? String(o.pharmacyLogoUrl)
          : null,
      displayNumber: String(o.displayNumber ?? ''),
      status: String(o.status ?? ''),
      source: String(o.source ?? 'other'),
      paymentStatus: String(o.paymentStatus ?? 'unpaid'),
      totalAmount: Number(o.totalAmount ?? 0),
      currency: String(o.currency ?? 'EUR'),
      amountConfirmedAt: (o.amountConfirmedAt as string | null) ?? null,
      createdAt: String(o.createdAt ?? ''),
      items: itemsRaw.map((raw) => {
        const i = raw as Record<string, unknown>;
        return {
          id: String(i.id ?? ''),
          productId:
            i.productId != null && String(i.productId).trim() !== ''
              ? String(i.productId)
              : null,
          productName: String(i.productName ?? ''),
          brand:
            i.brand != null && String(i.brand).trim() !== ''
              ? String(i.brand)
              : null,
          quantity: Number(i.quantity ?? 0),
          returnedQuantity: Number(i.returnedQuantity ?? 0),
          unitPrice: Number(i.unitPrice ?? 0),
          lineTotal: Number(i.lineTotal ?? 0),
          pricePending: i.pricePending === true,
        };
      }),
      returns: {
        hasReturns: returnsRaw.hasReturns === true,
        returnedAmount: Number(returnsRaw.returnedAmount ?? 0),
        kind:
          returnsRaw.kind === 'partial' || returnsRaw.kind === 'total'
            ? returnsRaw.kind
            : null,
      },
    },
  };
}

export type CustomerPurchaseLine = {
  itemId: string;
  orderId: string;
  pharmacyId: string;
  pharmacyPublicId: string | null;
  pharmacyName: string | null;
  displayNumber: string;
  purchasedAt: string;
  orderStatus: string;
  paymentStatus: string;
  currency: string;
  productId: string | null;
  productName: string;
  brand: string | null;
  category: string | null;
  subcategory: string | null;
  quantity: number;
  returnedQuantity: number;
  netQuantity: number;
  unitPrice: number;
  netAmount: number;
  returnState: 'none' | 'partial' | 'total';
};

export type CustomerPurchasePharmacyOption = {
  pharmacyId: string;
  pharmacyName: string;
  pharmacyPublicId: string | null;
};

export async function listCustomerPurchases(opts?: {
  limit?: number;
  offset?: number;
  q?: string | null;
  pharmacyId?: string | null;
  from?: string | null;
  to?: string | null;
}): Promise<
  | {
      ok: true;
      purchases: CustomerPurchaseLine[];
      pharmacies: CustomerPurchasePharmacyOption[];
      total: number;
      hasMore: boolean;
      offset: number;
      limit: number;
    }
  | { ok: false; error: string }
> {
  const profile = await getCustomerProfile();
  if (!profile.ok) return { ok: false, error: profile.error };

  const limit = Math.max(1, Math.min(opts?.limit ?? 50, 100));
  const offset = Math.max(0, opts?.offset ?? 0);

  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    'ff_list_my_customer_purchases_v1',
    {
      p_limit: limit,
      p_offset: offset,
      p_q: opts?.q?.trim() ? opts.q.trim() : null,
      p_pharmacy_id: opts?.pharmacyId?.trim() ? opts.pharmacyId.trim() : null,
      p_from: opts?.from?.trim() ? opts.from.trim() : null,
      p_to: opts?.to?.trim() ? opts.to.trim() : null,
    }
  );

  if (error) {
    console.error('[customer] purchases rpc', error.code, error.message);
    return {
      ok: false,
      error: 'No se han podido cargar las compras. Inténtalo de nuevo.',
    };
  }

  const payload = data as {
    status?: string;
    purchases?: Array<Record<string, unknown>>;
    pharmacies?: Array<Record<string, unknown>>;
    total?: number;
    hasMore?: boolean;
    offset?: number;
    limit?: number;
  } | null;

  if (!payload || payload.status !== 'ok') {
    return {
      ok: false,
      error:
        payload?.status === 'forbidden'
          ? 'Tu cuenta no tiene acceso al historial de compras.'
          : 'No se han podido cargar las compras.',
    };
  }

  const purchases: CustomerPurchaseLine[] = (payload.purchases ?? []).map(
    (r) => {
      const returnState =
        r.returnState === 'partial' || r.returnState === 'total'
          ? r.returnState
          : 'none';
      return {
        itemId: String(r.itemId ?? ''),
        orderId: String(r.orderId ?? ''),
        pharmacyId: String(r.pharmacyId ?? ''),
        pharmacyPublicId:
          r.pharmacyPublicId != null && String(r.pharmacyPublicId).trim() !== ''
            ? String(r.pharmacyPublicId).trim().toLowerCase()
            : null,
        pharmacyName:
          r.pharmacyName != null && String(r.pharmacyName).trim() !== ''
            ? String(r.pharmacyName)
            : null,
        displayNumber: String(r.displayNumber ?? ''),
        purchasedAt: String(r.purchasedAt ?? ''),
        orderStatus: String(r.orderStatus ?? ''),
        paymentStatus: String(r.paymentStatus ?? ''),
        currency: String(r.currency ?? 'EUR'),
        productId:
          r.productId != null && String(r.productId).trim() !== ''
            ? String(r.productId)
            : null,
        productName: String(r.productName ?? ''),
        brand: (() => {
          const b =
            r.brand != null && String(r.brand).trim() !== ''
              ? String(r.brand).trim()
              : '';
          // Evitar valores técnicos vacíos («0») en lugar de marca.
          if (!b || b === '0' || b.toLowerCase() === 'null') return null;
          return b;
        })(),
        category:
          r.category != null && String(r.category).trim() !== ''
            ? String(r.category)
            : null,
        subcategory:
          r.subcategory != null && String(r.subcategory).trim() !== ''
            ? String(r.subcategory)
            : null,
        quantity: Number(r.quantity ?? 0),
        returnedQuantity: Number(r.returnedQuantity ?? 0),
        netQuantity: Number(r.netQuantity ?? 0),
        unitPrice: Number(r.unitPrice ?? 0),
        netAmount: Number(r.netAmount ?? 0),
        returnState,
      };
    }
  );

  const pharmacies: CustomerPurchasePharmacyOption[] = (
    payload.pharmacies ?? []
  ).map((r) => ({
    pharmacyId: String(r.pharmacyId ?? ''),
    pharmacyName: String(r.pharmacyName ?? 'Farmacia'),
    pharmacyPublicId:
      r.pharmacyPublicId != null && String(r.pharmacyPublicId).trim() !== ''
        ? String(r.pharmacyPublicId).trim().toLowerCase()
        : null,
  }));

  const total =
    payload.total != null && Number.isFinite(Number(payload.total))
      ? Number(payload.total)
      : purchases.length;

  return {
    ok: true,
    purchases,
    pharmacies,
    total,
    hasMore: payload.hasMore === true || offset + purchases.length < total,
    offset: payload.offset != null ? Number(payload.offset) : offset,
    limit: payload.limit != null ? Number(payload.limit) : limit,
  };
}
