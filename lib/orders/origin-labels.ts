/**
 * Etiquetas de canal / tipo de cliente / dispositivo para listado y detalle.
 * No inventa histórico: si falta metadato → omitir o «No identificado».
 */

import type { OrderSource } from '@/lib/orders/types';

export type OrderOriginSurface =
  | 'qr_catalog'
  | 'customer_app'
  | 'kiosk'
  | 'counter'
  | 'other';

export type OrderOriginDeviceClass =
  | 'mobile'
  | 'desktop'
  | 'other'
  | 'unknown';

export type OrderClientKind = 'guest' | 'registered' | 'unknown';

export function resolveOrderClientKind(input: {
  source: OrderSource | string;
  customerProfileId?: string | null;
  linkedToCustomer?: boolean | null;
}): OrderClientKind {
  if (input.source === 'kiosk' || input.source === 'counter') {
    return 'unknown';
  }
  if (input.linkedToCustomer === true || Boolean(input.customerProfileId)) {
    return 'registered';
  }
  if (input.source === 'public_qr' || input.source === 'online') {
    // Sin profile_id en pedido public_qr = invitado (RPC 072 default).
    return 'guest';
  }
  return 'unknown';
}

export function formatOrderOriginLabel(input: {
  source: OrderSource | string;
  originSurface?: string | null;
  originDeviceClass?: string | null;
  customerProfileId?: string | null;
  linkedToCustomer?: boolean | null;
}): string {
  const device =
    input.originDeviceClass === 'mobile'
      ? 'Móvil'
      : input.originDeviceClass === 'desktop'
        ? 'Ordenador'
        : input.originDeviceClass === 'other'
          ? 'Otro dispositivo'
          : null;

  const channel = (() => {
    if (input.source === 'kiosk') return 'Kiosko';
    if (input.source === 'counter') return 'Mostrador';
    if (input.originSurface === 'customer_app') return 'Aplicación cliente';
    if (input.source === 'public_qr' || input.originSurface === 'qr_catalog') {
      return 'Acceso QR';
    }
    if (input.source === 'online') return 'Online';
    if (input.source === 'other') return 'Otro';
    return String(input.source);
  })();

  const kind = resolveOrderClientKind(input);
  const kindLabel =
    kind === 'guest'
      ? 'Invitado'
      : kind === 'registered'
        ? 'Registrado'
        : null;

  // Kiosko: solo canal (sin tipo de cliente inventado).
  if (input.source === 'kiosk') {
    return device ? `${device} · Kiosko` : 'Kiosko';
  }

  const parts = [device, channel, kindLabel].filter(Boolean) as string[];
  return parts.length ? parts.join(' · ') : channel;
}
