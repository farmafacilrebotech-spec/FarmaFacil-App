import { createClient } from '@/lib/supabase/server';
import { requireOrdersView } from '@/lib/orders/authz';
import { listPharmacyOrderAssignments } from '@/lib/orders/assignment';
import type {
  OrderLineAvailabilityStatus,
  OrderSource,
  OrderStatus,
  PaymentStatus,
  PharmacyOrderDetail,
  PharmacyOrderItem,
  PharmacyOrderReturnRecord,
  PharmacyOrderSummary,
} from '@/lib/orders/types';

type OrderRow = {
  id: string;
  pharmacy_id: string;
  order_number: number;
  display_number: string;
  source: string;
  status: string;
  payment_status: string;
  total_amount: number | string;
  currency: string;
  device_id: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  customer_note?: string | null;
  customer_profile_id?: string | null;
  origin_surface?: string | null;
  origin_device_class?: string | null;
  assigned_to?: string | null;
  assigned_at?: string | null;
  assigned_by?: string | null;
  amount_confirmed_at?: string | null;
  amount_confirmed_by?: string | null;
  lines_valued_at?: string | null;
  lines_valued_by?: string | null;
  customer_accepted_at?: string | null;
  customer_accepted_by?: string | null;
  customer_rejected_at?: string | null;
  quote_version?: number | null;
  quote_expires_at?: string | null;
  quote_legacy_total_only?: boolean | null;
  created_at: string;
  updated_at: string;
};

const ORDER_SELECT_BASE = `
  id,
  pharmacy_id,
  order_number,
  display_number,
  source,
  status,
  payment_status,
  total_amount,
  currency,
  device_id,
  created_at,
  updated_at
`;

const ORDER_SELECT_WITH_CONTACT = `
  ${ORDER_SELECT_BASE},
  customer_name,
  customer_phone,
  customer_note
`;

const ORDER_SELECT_WITH_AMOUNT = `
  ${ORDER_SELECT_WITH_CONTACT},
  amount_confirmed_at,
  amount_confirmed_by
`;

const ORDER_SELECT_ORIGIN = `
  ${ORDER_SELECT_WITH_AMOUNT},
  customer_profile_id,
  origin_surface,
  origin_device_class
`;

const ORDER_SELECT_FULL = `
  ${ORDER_SELECT_ORIGIN},
  lines_valued_at,
  lines_valued_by,
  customer_accepted_at,
  customer_accepted_by,
  customer_rejected_at,
  quote_version,
  quote_expires_at,
  quote_legacy_total_only
`;

const ORDER_SELECT_ASSIGN = `
  ${ORDER_SELECT_FULL},
  assigned_to,
  assigned_at,
  assigned_by
`;

const ORDER_SELECT_R3 = `
  ${ORDER_SELECT_WITH_AMOUNT},
  lines_valued_at,
  lines_valued_by,
  customer_accepted_at,
  customer_accepted_by,
  quote_legacy_total_only
`;

type ItemRow = {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit_price: number | string;
  line_total: number | string;
  availability_status?: string | null;
  staff_note?: string | null;
  priced_at?: string | null;
  priced_by?: string | null;
  price_pending?: boolean | null;
  returned_quantity?: number | string | null;
  indicative_unit_price?: number | string | null;
};

function mapOrder(row: OrderRow): PharmacyOrderSummary {
  return {
    id: row.id,
    pharmacyId: row.pharmacy_id,
    orderNumber: row.order_number,
    displayNumber: row.display_number,
    source: row.source as OrderSource,
    status: row.status as OrderStatus,
    paymentStatus: row.payment_status as PaymentStatus,
    totalAmount:
      typeof row.total_amount === 'string'
        ? Number(row.total_amount)
        : row.total_amount,
    currency: row.currency,
    deviceId: row.device_id,
    customerName: row.customer_name ?? null,
    customerPhone: row.customer_phone ?? null,
    customerNote: row.customer_note ?? null,
    customerProfileId: row.customer_profile_id ?? null,
    originSurface: row.origin_surface ?? null,
    originDeviceClass: row.origin_device_class ?? null,
    assignedTo: row.assigned_to ?? null,
    assignedAt: row.assigned_at ?? null,
    assignedBy: row.assigned_by ?? null,
    assigneeName: null,
    amountConfirmedAt: row.amount_confirmed_at ?? null,
    amountConfirmedBy: row.amount_confirmed_by ?? null,
    linesValuedAt: row.lines_valued_at ?? null,
    linesValuedBy: row.lines_valued_by ?? null,
    customerAcceptedAt: row.customer_accepted_at ?? null,
    customerAcceptedBy: row.customer_accepted_by ?? null,
    customerRejectedAt: row.customer_rejected_at ?? null,
    quoteVersion:
      typeof row.quote_version === 'number'
        ? row.quote_version
        : Number(row.quote_version ?? 0) || 0,
    quoteExpiresAt: row.quote_expires_at ?? null,
    quoteLegacyTotalOnly: row.quote_legacy_total_only === true,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function isMissingOptionalColumnError(message: string): boolean {
  const m = message.toLowerCase();
  return (
    m.includes('customer_name') ||
    m.includes('customer_phone') ||
    m.includes('customer_note') ||
    m.includes('amount_confirmed_at') ||
    m.includes('amount_confirmed_by') ||
    m.includes('lines_valued_at') ||
    m.includes('lines_valued_by') ||
    m.includes('customer_accepted_at') ||
    m.includes('customer_accepted_by') ||
    m.includes('customer_rejected_at') ||
    m.includes('quote_version') ||
    m.includes('quote_expires_at') ||
    m.includes('quote_legacy_total_only') ||
    m.includes('availability_status') ||
    m.includes('staff_note') ||
    m.includes('priced_at') ||
    m.includes('priced_by') ||
    m.includes('price_pending') ||
    m.includes('returned_quantity') ||
    m.includes('assigned_to') ||
    m.includes('assigned_at') ||
    m.includes('assigned_by') ||
    (m.includes('column') && m.includes('does not exist'))
  );
}

function mapAvailability(
  value: string | null | undefined
): OrderLineAvailabilityStatus {
  if (value === 'available' || value === 'unavailable' || value === 'pending') {
    return value;
  }
  return 'pending';
}

function mapItem(row: ItemRow): PharmacyOrderItem {
  return {
    id: row.id,
    orderId: row.order_id,
    productId: row.product_id,
    productName: row.product_name,
    quantity: row.quantity,
    unitPrice:
      typeof row.unit_price === 'string'
        ? Number(row.unit_price)
        : row.unit_price,
    lineTotal:
      typeof row.line_total === 'string'
        ? Number(row.line_total)
        : row.line_total,
    availabilityStatus: mapAvailability(row.availability_status),
    staffNote: row.staff_note ?? null,
    pricedAt: row.priced_at ?? null,
    pricedBy: row.priced_by ?? null,
    // 106: undefined cuando la columna no existe (legacy) → UI usa unitPrice===0.
    pricePending:
      typeof row.price_pending === 'boolean' ? row.price_pending : undefined,
    returnedQuantity:
      row.returned_quantity == null
        ? undefined
        : Number(row.returned_quantity) || 0,
    indicativeUnitPrice:
      row.indicative_unit_price === undefined
        ? undefined
        : row.indicative_unit_price == null
          ? null
          : Number(row.indicative_unit_price),
  };
}

export async function listPharmacyOrders(
  pharmacyId: string,
  options?: { status?: OrderStatus; limit?: number }
): Promise<
  | { ok: true; orders: PharmacyOrderSummary[] }
  | { ok: false; error: string }
> {
  const auth = await requireOrdersView(pharmacyId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const limit = Math.min(Math.max(options?.limit ?? 50, 1), 200);
  const supabase = createClient();

  const run = (select: string) => {
    let q = supabase
      .from('pharmacy_orders')
      .select(select)
      .eq('pharmacy_id', pharmacyId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (options?.status) {
      q = q.eq('status', options.status);
    }
    return q;
  };

  let { data, error } = await run(ORDER_SELECT_ASSIGN);
  if (error && isMissingOptionalColumnError(error.message)) {
    ({ data, error } = await run(ORDER_SELECT_FULL));
  }
  if (error && isMissingOptionalColumnError(error.message)) {
    ({ data, error } = await run(ORDER_SELECT_R3));
  }
  if (error && isMissingOptionalColumnError(error.message)) {
    ({ data, error } = await run(ORDER_SELECT_ORIGIN));
  }
  if (error && isMissingOptionalColumnError(error.message)) {
    ({ data, error } = await run(ORDER_SELECT_WITH_AMOUNT));
  }
  if (error && isMissingOptionalColumnError(error.message)) {
    ({ data, error } = await run(ORDER_SELECT_WITH_CONTACT));
  }
  if (error && isMissingOptionalColumnError(error.message)) {
    ({ data, error } = await run(ORDER_SELECT_BASE));
  }

  if (error) {
    console.error('[orders] list', error.message);
    return { ok: false, error: 'No se han podido cargar los pedidos.' };
  }

  const orders = ((data as OrderRow[] | null) ?? []).map(mapOrder);
  return {
    ok: true,
    orders: await attachAssignmentLabels(pharmacyId, orders),
  };
}

async function attachAssignmentLabels<T extends PharmacyOrderSummary>(
  pharmacyId: string,
  orders: T[]
): Promise<T[]> {
  const listed = await listPharmacyOrderAssignments(pharmacyId);
  if (!listed.ok) return orders;
  const byOrder = new Map(
    listed.assignments.map((row) => [row.orderId, row] as const)
  );
  return orders.map((order) => {
    const assignment = byOrder.get(order.id);
    if (!assignment) {
      return {
        ...order,
        assignedTo: order.assignedTo ?? null,
        assignedAt: order.assignedAt ?? null,
        assignedBy: order.assignedBy ?? null,
        assigneeName: order.assigneeName ?? null,
      };
    }
    return {
      ...order,
      assignedTo: assignment.assignedTo,
      assignedAt: assignment.assignedAt,
      assignedBy: assignment.assignedBy,
      assigneeName: assignment.assigneeName,
    };
  });
}

export async function getPharmacyOrderDetail(
  pharmacyId: string,
  orderId: string
): Promise<
  | { ok: true; order: PharmacyOrderDetail }
  | { ok: false; error: string; reason?: 'forbidden' | 'not_found' }
> {
  const auth = await requireOrdersView(pharmacyId);
  if (!auth.ok) {
    return { ok: false, error: auth.error, reason: 'forbidden' };
  }

  if (!orderId || !/^[0-9a-f-]{36}$/i.test(orderId)) {
    return { ok: false, error: 'Pedido no válido.', reason: 'not_found' };
  }

  const supabase = createClient();

  const ITEM_SELECT_FULL = `
      id,
      order_id,
      product_id,
      product_name,
      quantity,
      unit_price,
      line_total,
      availability_status,
      staff_note,
      priced_at,
      priced_by
    `;
  const ITEM_SELECT_106 = `
      ${ITEM_SELECT_FULL},
      price_pending,
      returned_quantity
    `;
  const ITEM_SELECT_151 = `
      ${ITEM_SELECT_106},
      indicative_unit_price
    `;
  const ITEM_SELECT_BASE = `
      id,
      order_id,
      product_id,
      product_name,
      quantity,
      unit_price,
      line_total
    `;

  const orderSelects = [
    ORDER_SELECT_ASSIGN,
    ORDER_SELECT_FULL,
    ORDER_SELECT_ORIGIN,
    ORDER_SELECT_R3,
    ORDER_SELECT_WITH_AMOUNT,
    ORDER_SELECT_WITH_CONTACT,
    ORDER_SELECT_BASE,
  ];
  const itemSelects = [
    ITEM_SELECT_151,
    ITEM_SELECT_106,
    ITEM_SELECT_FULL,
    ITEM_SELECT_BASE,
  ];

  // Pedido + líneas en paralelo (misma authz y pharmacy_id).
  const [orderSettled, itemsSettled, returnsSettled] = await Promise.all([
    (async () => {
      let orderRow: OrderRow | null = null;
      let orderError: { message: string } | null = null;
      for (const select of orderSelects) {
        const res = await supabase
          .from('pharmacy_orders')
          .select(select)
          .eq('id', orderId)
          .eq('pharmacy_id', pharmacyId)
          .maybeSingle();
        orderError = res.error;
        orderRow = (res.data as OrderRow | null) ?? null;
        if (!orderError) break;
        if (!isMissingOptionalColumnError(orderError.message)) break;
      }
      return { orderRow, orderError };
    })(),
    (async () => {
      let itemRows: ItemRow[] | null = null;
      let itemsError: { message: string } | null = null;
      for (const select of itemSelects) {
        const res = await supabase
          .from('pharmacy_order_items')
          .select(select)
          .eq('order_id', orderId)
          .eq('pharmacy_id', pharmacyId)
          .order('created_at', { ascending: true });
        itemsError = res.error;
        itemRows = (res.data as ItemRow[] | null) ?? null;
        if (!itemsError) break;
        if (!isMissingOptionalColumnError(itemsError.message)) break;
      }
      return { itemRows, itemsError };
    })(),
    // Devoluciones en paralelo; nombres de producto se resuelven después.
    listPharmacyOrderReturns({
      pharmacyId,
      orderId,
      items: [],
    }),
  ]);

  const { orderRow, orderError } = orderSettled;
  const { itemRows, itemsError } = itemsSettled;

  if (orderError) {
    console.error('[orders] get', orderError.message);
    return { ok: false, error: 'No se ha podido cargar el pedido.' };
  }
  if (!orderRow) {
    return {
      ok: false,
      error: 'Pedido no encontrado.',
      reason: 'not_found',
    };
  }

  if (itemsError) {
    console.error('[orders] items', itemsError.message);
    return { ok: false, error: 'No se han podido cargar las líneas del pedido.' };
  }

  const items = (itemRows ?? []).map(mapItem);
  const byItemId = new Map(items.map((i) => [i.id, i.productName]));
  const returns = returnsSettled.map((ret) => ({
    ...ret,
    items: ret.items.map((it) => ({
      ...it,
      productName: byItemId.get(it.itemId) ?? it.productName,
    })),
  }));

  const [order] = await attachAssignmentLabels(pharmacyId, [
    mapOrder(orderRow as OrderRow),
  ]);

  return {
    ok: true,
    order: {
      ...order,
      items,
      returns,
    },
  };
}

async function listPharmacyOrderReturns(input: {
  pharmacyId: string;
  orderId: string;
  items: PharmacyOrderItem[];
}): Promise<PharmacyOrderReturnRecord[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('pharmacy_order_returns')
    .select(
      `
      id,
      kind,
      total_amount,
      reason,
      created_at,
      actor_id,
      items:pharmacy_order_return_items (
        item_id,
        quantity,
        unit_price_applied,
        line_amount
      )
    `
    )
    .eq('order_id', input.orderId)
    .eq('pharmacy_id', input.pharmacyId)
    .order('created_at', { ascending: false });

  if (error) {
    // Tabla ausente en entornos sin 106: no bloquea el detalle.
    if (
      isMissingOptionalColumnError(error.message) ||
      /does not exist|relationship/i.test(error.message)
    ) {
      return [];
    }
    console.error('[orders] returns', error.message);
    return [];
  }

  const rows = (data as Array<Record<string, unknown>> | null) ?? [];
  const actorIds = Array.from(
    new Set(
      rows
        .map((r) => (r.actor_id == null ? null : String(r.actor_id)))
        .filter((id): id is string => Boolean(id))
    )
  );
  const actorLabelById = new Map<string, string>();
  if (actorIds.length > 0) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, full_name, email')
      .in('id', actorIds);
    for (const p of (profiles as Array<Record<string, unknown>> | null) ?? []) {
      const id = String(p.id);
      const fullName =
        typeof p.full_name === 'string' ? p.full_name.trim() : '';
      const email = typeof p.email === 'string' ? p.email.trim() : '';
      const label = fullName || email;
      if (label) actorLabelById.set(id, label);
    }
  }

  const byItemId = new Map(input.items.map((i) => [i.id, i.productName]));

  return rows.map((row) => {
    const actorId = row.actor_id == null ? null : String(row.actor_id);
    const rawItems = Array.isArray(row.items) ? row.items : [];
    return {
      id: String(row.id),
      kind: row.kind === 'total' ? 'total' : 'partial',
      totalAmount: Number(row.total_amount ?? 0),
      reason: String(row.reason ?? ''),
      createdAt: String(row.created_at ?? ''),
      actorId,
      actorLabel: actorId ? actorLabelById.get(actorId) ?? null : null,
      items: rawItems.map((raw) => {
        const it = raw as Record<string, unknown>;
        const itemId = String(it.item_id ?? '');
        return {
          itemId,
          productName: byItemId.get(itemId) ?? 'Producto',
          quantity: Number(it.quantity ?? 0),
          unitPriceApplied: Number(it.unit_price_applied ?? 0),
          lineAmount: Number(it.line_amount ?? 0),
        };
      }),
    };
  });
}
