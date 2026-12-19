import { createClient } from '@/lib/supabase/server';
import { requireOrdersManage } from '@/lib/orders/authz';
import { getPharmacyOrderDetail } from '@/lib/orders/queries';
import {
  mapRegisterOrderReturnPayload,
  validateReturnRequest,
  type RegisterOrderReturnResult,
  type ReturnItemInput,
} from '@/lib/orders/register-order-return-map';

export type { RegisterOrderReturnResult, ReturnItemInput };
export { mapRegisterOrderReturnPayload } from '@/lib/orders/register-order-return-map';

/**
 * Registra una devolución parcial/total (RPC 106). No hay transferencia
 * bancaria automática; solo queda constancia y se actualiza el estado de pago.
 */
export async function registerPharmacyOrderReturn(input: {
  pharmacyId: string;
  orderId: string;
  items: ReturnItemInput[];
  reason: string;
}): Promise<RegisterOrderReturnResult> {
  const auth = await requireOrdersManage(input.pharmacyId);
  if (!auth.ok) {
    return { ok: false, error: auth.error, code: 'forbidden' };
  }

  const detail = await getPharmacyOrderDetail(input.pharmacyId, input.orderId);
  if (!detail.ok) {
    return { ok: false, error: detail.error, code: detail.reason ?? 'not_found' };
  }

  const validated = validateReturnRequest({
    items: input.items,
    reason: input.reason,
    lines: detail.order.items.map((i) => ({
      id: i.id,
      quantity: i.quantity,
      returnedQuantity: i.returnedQuantity,
    })),
  });
  if (!validated.ok) {
    return { ok: false, error: validated.message, code: validated.code };
  }

  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    'ff_pharmacy_register_order_return_v1',
    {
      p_pharmacy_id: input.pharmacyId,
      p_order_id: input.orderId,
      p_items: validated.items.map((i) => ({
        item_id: i.itemId,
        quantity: i.quantity,
      })),
      p_reason: validated.reason,
    }
  );

  if (error) {
    console.error('[orders] register return', error.message);
    if (
      /ff_pharmacy_register_order_return|does not exist|schema cache/i.test(
        error.message
      )
    ) {
      return {
        ok: false,
        error:
          'Las devoluciones aún no están disponibles en esta base de datos (migración 106 pendiente).',
        code: 'rpc_unavailable',
      };
    }
    return {
      ok: false,
      error: 'No se ha podido registrar la devolución.',
      code: 'network_error',
    };
  }

  return mapRegisterOrderReturnPayload(data);
}
