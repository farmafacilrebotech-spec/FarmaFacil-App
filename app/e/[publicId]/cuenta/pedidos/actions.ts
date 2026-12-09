'use server';

import {
  listCustomerOrders,
  listCustomerPurchases,
} from '@/lib/customer/queries';
import { requireCustomerForPublicId } from '@/lib/customer/require-customer';

/**
 * Refresco del listado «Mis pedidos» (cliente registrado).
 * Aislamiento: requireCustomerForPublicId + RPC por auth.uid().
 */
export async function refreshCustomerOrdersAction(
  publicId: string,
  opts?: { limit?: number; offset?: number }
) {
  const id = String(publicId ?? '').trim();
  if (!id) {
    return { ok: false as const, error: 'Farmacia no válida.' };
  }
  await requireCustomerForPublicId(id);
  return listCustomerOrders(opts);
}

/**
 * Listado / filtros «Mis compras». Solo pedidos del auth.uid().
 */
export async function refreshCustomerPurchasesAction(
  publicId: string,
  opts?: {
    limit?: number;
    offset?: number;
    q?: string | null;
    pharmacyId?: string | null;
    from?: string | null;
    to?: string | null;
  }
) {
  const id = String(publicId ?? '').trim();
  if (!id) {
    return { ok: false as const, error: 'Farmacia no válida.' };
  }
  await requireCustomerForPublicId(id);
  return listCustomerPurchases(opts);
}
