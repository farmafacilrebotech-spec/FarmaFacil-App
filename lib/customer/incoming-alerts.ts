/**
 * Preferencias y claves de aviso del área cliente (consultas + pedidos).
 * Sin I/O de red; apto para unit tests.
 */

export const CUSTOMER_ALERTS_SOUND_KEY = (publicId: string) =>
  `ff:customer-alerts:${publicId}:sound`;

/** Compat: clave antigua solo consultas. */
export const CUSTOMER_CONSULT_SOUND_KEY_LEGACY = (publicId: string) =>
  `ff:customer-consults:${publicId}:sound`;

export const CUSTOMER_ALERTS_SOUNDED_KEY = (publicId: string) =>
  `ff:customer-alerts:${publicId}:sounded`;

export type CustomerIncomingAlertKind =
  | 'consult_reply'
  | 'order_ready'
  | 'express_quote';

export type CustomerIncomingAlert = {
  kind: CustomerIncomingAlertKind;
  /** Clave estable del evento (anti-duplicado sonoro). */
  eventKey: string;
  title: string;
  href: string;
  publicId: string;
  pharmacyName: string;
};

/** Preferencia y avisos ya sonados, independientes de la farmacia abierta. */
export const CUSTOMER_ALERTS_GLOBAL_SCOPE = 'global';

export function readCustomerAlertsSoundOn(publicId: string): boolean {
  try {
    const next = localStorage.getItem(CUSTOMER_ALERTS_SOUND_KEY(publicId));
    if (next === '0' || next === '1') return next === '1';
    // Migrar preferencia legada de consultas.
    const legacy = localStorage.getItem(
      CUSTOMER_CONSULT_SOUND_KEY_LEGACY(publicId)
    );
    if (legacy === '0') return false;
    return true;
  } catch {
    return true;
  }
}

export function writeCustomerAlertsSoundOn(
  publicId: string,
  on: boolean
): void {
  try {
    localStorage.setItem(
      CUSTOMER_ALERTS_SOUND_KEY(publicId),
      on ? '1' : '0'
    );
  } catch {
    /* ignore */
  }
}

export function loadSoundedEventKeys(publicId: string): Set<string> {
  try {
    const raw = localStorage.getItem(CUSTOMER_ALERTS_SOUNDED_KEY(publicId));
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as unknown;
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

export function saveSoundedEventKeys(
  publicId: string,
  keys: Set<string>,
  max = 80
): void {
  try {
    const trimmed = Array.from(keys).slice(-max);
    localStorage.setItem(
      CUSTOMER_ALERTS_SOUNDED_KEY(publicId),
      JSON.stringify(trimmed)
    );
  } catch {
    /* ignore */
  }
}

/**
 * Construye eventKey de consulta: id + unread + lastMessageAt.
 * No incluye texto clínico.
 */
export function consultReplyEventKey(input: {
  id: string;
  unreadCount: number;
  lastMessageAt?: string | null;
}): string {
  const at = (input.lastMessageAt ?? '').trim() || '0';
  return `consult:${input.id}:u${Math.max(0, input.unreadCount)}:${at}`;
}

export function orderReadyEventKey(orderId: string, status: string): string {
  return `order:${orderId}:${status}`;
}

export function expressQuoteEventKey(orderId: string): string {
  return `quote:${orderId}`;
}

export type CustomerNoticeOrder = {
  id: string;
  publicId: string;
  pharmacyName: string;
  status: string;
  displayNumber: string;
  expressQuotePending?: boolean;
};

export type CustomerNoticeConsult = {
  id: string;
  publicId: string;
  pharmacyName: string;
  unreadCount: number;
  lastMessageAt?: string | null;
  displayCode: string;
};

const EXPRESS_STATUSES = new Set([
  'request_pending',
  'pending_payment',
  'preparing',
  'ready',
]);

/**
 * Avisos pendientes de leer, uno por consulta o pedido.
 * Un pedido listo no se repite como presupuesto pendiente.
 */
export function buildCustomerNotices(input: {
  orders: CustomerNoticeOrder[];
  consults: CustomerNoticeConsult[];
}): CustomerIncomingAlert[] {
  const notices: CustomerIncomingAlert[] = [];
  const seenKeys = new Set<string>();
  const seenOrders = new Set<string>();

  for (const consult of input.consults) {
    const unread = Math.max(0, consult.unreadCount || 0);
    if (unread < 1) continue;
    const publicId = consult.publicId.trim();
    if (!publicId) continue;
    const eventKey = consultReplyEventKey(consult);
    if (seenKeys.has(eventKey)) continue;
    seenKeys.add(eventKey);
    notices.push({
      kind: 'consult_reply',
      eventKey,
      publicId,
      pharmacyName: consult.pharmacyName.trim() || 'Farmacia',
      title:
        unread === 1
          ? `Nuevo mensaje en ${consult.displayCode}`
          : `${unread} mensajes nuevos en ${consult.displayCode}`,
      href: `/e/${publicId}/cuenta/consultas?consult=${encodeURIComponent(consult.id)}`,
    });
  }

  for (const order of input.orders) {
    const publicId = order.publicId.trim();
    if (!publicId || seenOrders.has(order.id)) continue;
    if (order.status === 'ready') {
      const eventKey = orderReadyEventKey(order.id, order.status);
      if (seenKeys.has(eventKey)) continue;
      seenKeys.add(eventKey);
      seenOrders.add(order.id);
      notices.push({
        kind: 'order_ready',
        eventKey,
        publicId,
        pharmacyName: order.pharmacyName.trim() || 'Farmacia',
        title: `Pedido #${order.displayNumber} listo para recoger`,
        href: `/e/${publicId}/cuenta/pedidos/${order.id}`,
      });
      continue;
    }
    if (
      order.expressQuotePending === true &&
      EXPRESS_STATUSES.has(order.status)
    ) {
      const eventKey = expressQuoteEventKey(order.id);
      if (seenKeys.has(eventKey)) continue;
      seenKeys.add(eventKey);
      seenOrders.add(order.id);
      notices.push({
        kind: 'express_quote',
        eventKey,
        publicId,
        pharmacyName: order.pharmacyName.trim() || 'Farmacia',
        title: `Presupuesto #${order.displayNumber} por aceptar`,
        href: `/e/${publicId}/cuenta/pedidos/${order.id}`,
      });
    }
  }

  return notices;
}
