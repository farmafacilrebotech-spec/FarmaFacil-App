'use server';

import {
  getCustomerOrderDetail,
  listCustomerOrders,
  listCustomerPurchases,
} from '@/lib/customer/queries';
import { requireCustomerForPublicId } from '@/lib/customer/require-customer';
import { resolvePublicEntrypoint } from '@/lib/kiosk/resolve-public-entrypoint';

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
  return listCustomerOrders({ ...opts, publicId: id });
}

/** Detalle de pedido (estados / líneas) sin recargar la PWA. */
export async function refreshCustomerOrderDetailAction(
  publicId: string,
  orderId: string
) {
  const id = String(publicId ?? '').trim();
  if (!id) {
    return { ok: false as const, error: 'Farmacia no válida.' };
  }
  await requireCustomerForPublicId(id);
  const entry = await resolvePublicEntrypoint(id);
  const detail = await getCustomerOrderDetail(orderId);
  if (!detail.ok) return detail;
  if (
    entry.ok &&
    entry.pharmacyId &&
    detail.order.pharmacyId !== entry.pharmacyId
  ) {
    return {
      ok: false as const,
      error: 'Pedido no encontrado.',
      code: 'not_found' as const,
    };
  }
  return detail;
}

/**
 * Listado / filtros «Mis compras». Solo pedidos del auth.uid().
 * Por defecto acota a la farmacia activa del publicId.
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
  const entry = await resolvePublicEntrypoint(id);
  const pharmacyId =
    opts?.pharmacyId?.trim() ||
    (entry.ok ? entry.pharmacyId : null) ||
    null;
  return listCustomerPurchases({ ...opts, pharmacyId });
}
