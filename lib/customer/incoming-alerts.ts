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

export type CustomerIncomingAlertKind = 'consult_reply' | 'order_ready';

export type CustomerIncomingAlert = {
  kind: CustomerIncomingAlertKind;
  /** Clave estable del evento (anti-duplicado sonoro). */
  eventKey: string;
  title: string;
  href: string;
};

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
