/** Polling listado Mis pedidos (pestaña visible). */
export const CUSTOMER_ORDERS_POLL_MS = 4_000;

export const CUSTOMER_ORDERS_SOUND_KEY = (publicId: string) =>
  `ff:customer-orders:${publicId}:sound`;

export type CustomerOrderAlertKind = 'ready' | 'express_quote';

export type CustomerOrderAlert = {
  orderId: string;
  displayNumber: string;
  pharmacyName: string | null;
  kind: CustomerOrderAlertKind;
  message: string;
};

type SnapshotOrder = {
  id: string;
  displayNumber: string;
  pharmacyName: string | null;
  status: string;
  expressQuotePending?: boolean;
};

/**
 * Diff de avisos relevantes (listo / presupuesto expreso).
 * Solo emite cuando el valor pasa a true (no en el priming inicial).
 */
export function diffCustomerOrderAlerts(input: {
  previous: SnapshotOrder[] | null;
  next: SnapshotOrder[];
}): CustomerOrderAlert[] {
  if (!input.previous) return [];
  const prevById = new Map(input.previous.map((o) => [o.id, o]));
  const alerts: CustomerOrderAlert[] = [];

  for (const order of input.next) {
    const prev = prevById.get(order.id);
    if (!prev) continue;

    if (prev.status !== 'ready' && order.status === 'ready') {
      alerts.push({
        orderId: order.id,
        displayNumber: order.displayNumber,
        pharmacyName: order.pharmacyName,
        kind: 'ready',
        message: `Pedido #${order.displayNumber} listo para recoger`,
      });
    }

    if (!prev.expressQuotePending && order.expressQuotePending) {
      alerts.push({
        orderId: order.id,
        displayNumber: order.displayNumber,
        pharmacyName: order.pharmacyName,
        kind: 'express_quote',
        message: `Presupuesto del pedido #${order.displayNumber} pendiente de aceptación`,
      });
    }
  }

  return alerts;
}

/**
 * Retira avisos que ya no coinciden con el estado actual del pedido.
 * Conserva el histórico del pedido en la lista; solo limpia banners activos.
 */
export function reconcileCustomerOrderAlerts(input: {
  alerts: CustomerOrderAlert[];
  orders: SnapshotOrder[];
}): CustomerOrderAlert[] {
  const byId = new Map(input.orders.map((o) => [o.id, o]));
  const seen = new Set<string>();
  const next: CustomerOrderAlert[] = [];

  for (const alert of input.alerts) {
    const key = `${alert.kind}:${alert.orderId}`;
    if (seen.has(key)) continue;

    const order = byId.get(alert.orderId);
    if (!order) continue;

    const stillValid =
      alert.kind === 'ready'
        ? order.status === 'ready'
        : order.expressQuotePending === true;

    if (!stillValid) continue;
    seen.add(key);
    next.push(alert);
  }

  return next;
}
