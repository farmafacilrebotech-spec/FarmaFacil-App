'use server';

import { listCustomerOrders } from '@/lib/customer/queries';
import { requireCustomerForPublicId } from '@/lib/customer/require-customer';

/**
 * Refresco del listado «Mis pedidos» (cliente registrado).
 * Aislamiento: requireCustomerForPublicId + RPC por auth.uid().
 */
export async function refreshCustomerOrdersAction(publicId: string) {
  const id = String(publicId ?? '').trim();
  if (!id) {
    return { ok: false as const, error: 'Farmacia no válida.' };
  }
  await requireCustomerForPublicId(id);
  return listCustomerOrders();
}
