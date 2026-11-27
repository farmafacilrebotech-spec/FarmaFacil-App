'use server';

import { getOrderByAccessToken } from '@/lib/orders/order-access-token';
import type { PublicOrderRefreshResult } from '@/lib/orders/public-order-view';

/**
 * Refresca el estado público del pedido. El token viaja en el cuerpo de la
 * Server Action (POST), nunca en query ni en logs de acceso, y no se devuelve.
 */
export async function refreshPublicOrderAction(
  token: string
): Promise<PublicOrderRefreshResult> {
  const plain = typeof token === 'string' ? token.trim() : '';
  if (!plain || plain.length < 43 || plain.length > 256) {
    return { ok: false, error: 'Enlace no válido.' };
  }
  return getOrderByAccessToken(plain);
}
