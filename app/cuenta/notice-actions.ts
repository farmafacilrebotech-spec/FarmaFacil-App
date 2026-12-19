'use server';

import { getCustomerProfile, listCustomerOrders } from '@/lib/customer/queries';
import { listSavedPharmacies } from '@/lib/customer/saved-pharmacies';
import {
  buildCustomerNotices,
  type CustomerIncomingAlert,
  type CustomerNoticeConsult,
  type CustomerNoticeOrder,
} from '@/lib/customer/incoming-alerts';
import { listCustomerPharmacistConsults } from '@/lib/kiosk/assistant/consults/customer-portal';

const MAX_PHARMACIES = 12;

/**
 * Avisos pendientes del cliente en todas las farmacias guardadas
 * y, si se indica, en la farmacia abierta aunque no esté guardada.
 */
export async function listGlobalCustomerNoticesAction(
  extraPublicId?: string | null
): Promise<
  | { ok: true; notices: CustomerIncomingAlert[] }
  | { ok: false; error: string }
> {
  const profile = await getCustomerProfile();
  if (!profile.ok) return { ok: false, error: 'unauthorized' };

  const saved = await listSavedPharmacies();
  const pharmacies: Array<{ publicId: string; pharmacyName: string }> = [];
  const seen = new Set<string>();

  if (saved.ok) {
    for (const item of saved.items) {
      const publicId = item.publicId.trim().toLowerCase();
      if (!publicId || seen.has(publicId)) continue;
      seen.add(publicId);
      pharmacies.push({ publicId, pharmacyName: item.pharmacyName });
    }
  }

  const extra = extraPublicId?.trim().toLowerCase() ?? '';
  if (extra && !seen.has(extra)) {
    pharmacies.push({ publicId: extra, pharmacyName: 'Farmacia' });
  }

  const orders: CustomerNoticeOrder[] = [];
  const consults: CustomerNoticeConsult[] = [];

  await Promise.all(
    pharmacies.slice(0, MAX_PHARMACIES).map(async (pharmacy) => {
      const [orderResult, consultResult] = await Promise.all([
        listCustomerOrders({
          publicId: pharmacy.publicId,
          limit: 40,
          offset: 0,
        }),
        listCustomerPharmacistConsults(pharmacy.publicId),
      ]);

      if (orderResult.ok) {
        for (const order of orderResult.orders) {
          orders.push({
            id: order.id,
            publicId: pharmacy.publicId,
            pharmacyName: order.pharmacyName?.trim() || pharmacy.pharmacyName,
            status: order.status,
            displayNumber: order.displayNumber,
            expressQuotePending: order.expressQuotePending === true,
          });
        }
      }

      if (consultResult.ok) {
        for (const consult of consultResult.consults) {
          consults.push({
            id: consult.id,
            publicId: pharmacy.publicId,
            pharmacyName: pharmacy.pharmacyName,
            unreadCount: consult.unreadCount ?? 0,
            lastMessageAt: consult.lastMessageAt ?? null,
            displayCode: consult.displayCode,
          });
        }
      }
    })
  );

  return { ok: true, notices: buildCustomerNotices({ orders, consults }) };
}
