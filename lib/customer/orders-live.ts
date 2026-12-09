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
