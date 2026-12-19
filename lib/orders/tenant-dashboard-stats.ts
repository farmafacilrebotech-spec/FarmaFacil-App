import { createClient } from '@/lib/supabase/server';
import {
  parseDashboardCatalogMode,
  type DashboardCatalogMode,
} from '@/lib/orders/tenant-dashboard-catalog';

export type PharmacyTenantDashboardRecentOrder = {
  id: string;
  displayNumber: string;
  status: string;
  createdAt: string;
  totalAmount: number | null;
  paymentStatus: string | null;
  source: string | null;
};

export type PharmacyTenantDashboardStats = {
  /** Pedidos creados hoy (cualquier estado), aislados por farmacia. */
  ordersToday: number;
  /** Pedidos en request_pending (cualquier día). No confundir con «hoy». */
  pendingOrders: number;
  /** Clientes vinculados a esta farmacia; null = no disponible. */
  linkedClients: number | null;
  activeProducts: number;
  /** Productos activos del catálogo efectivo con stock informado > 0. */
  availableWithStock: number;
  catalogMode: DashboardCatalogMode;
  /**
   * Importe de operaciones FarmaFácil cobradas (payment_status = paid)
   * en pedidos de esta farmacia. null = consulta fallida (no inventar).
   * No incluye ventas ajenas al canal app/QR.
   * Periodo: acumulado histórico (sin filtro de fechas) — no recalcular.
   */
  farmafacilPaidAmount: number | null;
  /** Etiqueta de periodo del importe FarmaFácil (UI). */
  farmafacilPaidPeriodLabel: string;
  recentOrders: PharmacyTenantDashboardRecentOrder[];
  /** true si alguna consulta falló (mostrar aviso, no inventar). */
  partialError: boolean;
};

/** Canales FarmaFácil (no ventas de mostrador ajenas a la app). */
const APP_ORDER_SOURCES = ['public_qr', 'kiosk', 'online'] as const;

/**
 * KPIs del dashboard tenant — solo datos reales de la farmacia activa.
 */
export async function loadPharmacyTenantDashboardStats(
  pharmacyId: string
): Promise<PharmacyTenantDashboardStats> {
  const supabase = createClient();
  const start = new Date();
  start.setHours(0, 0, 0, 0);

  const [
    ordersTodayRes,
    pendingRes,
    catalogModeRes,
    clientsRes,
    paidRes,
    recentRes,
  ] = await Promise.all([
    supabase
      .from('pharmacy_orders')
      .select('id', { count: 'exact', head: true })
      .eq('pharmacy_id', pharmacyId)
      .gte('created_at', start.toISOString()),
    supabase
      .from('pharmacy_orders')
      .select('id', { count: 'exact', head: true })
      .eq('pharmacy_id', pharmacyId)
      .eq('status', 'request_pending'),
    supabase
      .from('pharmacy_settings')
      .select('catalog_mode')
      .eq('pharmacy_id', pharmacyId)
      .maybeSingle(),
    supabase.rpc('ff_list_pharmacy_linked_clients_v1', {
      p_pharmacy_id: pharmacyId,
      p_limit: 200,
    }),
    supabase
      .from('pharmacy_orders')
      .select('total_amount, source, payment_status')
      .eq('pharmacy_id', pharmacyId)
      .eq('payment_status', 'paid')
      .in('source', [...APP_ORDER_SOURCES]),
    supabase
      .from('pharmacy_orders')
      .select(
        'id, display_number, status, created_at, total_amount, payment_status, source'
      )
      .eq('pharmacy_id', pharmacyId)
      .order('created_at', { ascending: false })
      .limit(8),
  ]);

  let linkedClients: number | null = null;
  let clientsFailed = false;
  if (clientsRes.error) {
    clientsFailed = true;
    console.error(
      '[tenant-dashboard] linked clients',
      clientsRes.error.message
    );
  } else if (clientsRes.data && typeof clientsRes.data === 'object') {
    const payload = clientsRes.data as Record<string, unknown>;
    const status = String(payload.status ?? '');
    if (status === 'ok' && Array.isArray(payload.clients)) {
      linkedClients = payload.clients.length;
    } else if (status === 'forbidden' || status === 'unauthenticated') {
      linkedClients = null;
      clientsFailed = true;
    } else {
      linkedClients = null;
    }
  }

  let farmafacilPaidAmount: number | null = null;
  let paidFailed = false;
  if (paidRes.error) {
    paidFailed = true;
    console.error('[tenant-dashboard] paid amounts', paidRes.error.message);
  } else {
    farmafacilPaidAmount = (paidRes.data ?? []).reduce((acc, row) => {
      const n = Number(row.total_amount);
      return acc + (Number.isFinite(n) ? n : 0);
    }, 0);
  }

  const catalogMode = parseDashboardCatalogMode(
    catalogModeRes.data?.catalog_mode
  );
  const visibleSources =
    catalogMode === 'own'
      ? (['manual', 'import', 'demo'] as const)
      : (['generic', 'demo'] as const);

  const [productsRes, stockRes] = await Promise.all([
    supabase
      .from('pharmacy_products')
      .select('id', { count: 'exact', head: true })
      .eq('pharmacy_id', pharmacyId)
      .eq('is_active', true)
      .in('source', [...visibleSources]),
    supabase
      .from('pharmacy_products')
      .select('id', { count: 'exact', head: true })
      .eq('pharmacy_id', pharmacyId)
      .eq('is_active', true)
      .in('source', [...visibleSources])
      .gt('stock', 0),
  ]);

  const recentOrders: PharmacyTenantDashboardRecentOrder[] = (
    recentRes.data ?? []
  ).map((row) => ({
    id: String(row.id),
    displayNumber: String(row.display_number ?? ''),
    status: String(row.status ?? ''),
    createdAt: String(row.created_at ?? ''),
    totalAmount:
      row.total_amount == null ? null : Number(row.total_amount),
    paymentStatus:
      row.payment_status == null ? null : String(row.payment_status),
    source: row.source == null ? null : String(row.source),
  }));

  const partialError = Boolean(
    ordersTodayRes.error ||
      pendingRes.error ||
      productsRes.error ||
      stockRes.error ||
      catalogModeRes.error ||
      recentRes.error ||
      clientsFailed ||
      paidFailed
  );

  if (ordersTodayRes.error) {
    console.error('[tenant-dashboard] orders today', ordersTodayRes.error.message);
  }
  if (pendingRes.error) {
    console.error('[tenant-dashboard] pending', pendingRes.error.message);
  }
  if (catalogModeRes.error) {
    console.error(
      '[tenant-dashboard] catalog mode',
      catalogModeRes.error.message
    );
  }
  if (productsRes.error) {
    console.error('[tenant-dashboard] products', productsRes.error.message);
  }
  if (stockRes.error) {
    console.error('[tenant-dashboard] stock', stockRes.error.message);
  }
  if (recentRes.error) {
    console.error('[tenant-dashboard] recent', recentRes.error.message);
  }

  return {
    ordersToday: ordersTodayRes.count ?? 0,
    pendingOrders: pendingRes.count ?? 0,
    linkedClients,
    activeProducts: productsRes.count ?? 0,
    availableWithStock: stockRes.count ?? 0,
    catalogMode,
    farmafacilPaidAmount,
    farmafacilPaidPeriodLabel:
      'Acumulado histórico · solo cobrados (paid) · canales QR / kiosko / online',
    recentOrders,
    partialError,
  };
}

