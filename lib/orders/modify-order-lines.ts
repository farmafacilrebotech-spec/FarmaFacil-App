import { createClient } from '@/lib/supabase/server';
import { requireOrdersManage } from '@/lib/orders/authz';
import {
  mapModifyOrderLinesPayload,
  toRpcOps,
  validateModifyOrderOps,
  type ModifyOrderLinesResult,
  type ModifyOrderOp,
} from '@/lib/orders/modify-order-lines-map';
import { getPharmacyOrderDetail } from '@/lib/orders/queries';

export type { ModifyOrderLinesResult, ModifyOrderOp };
export { mapModifyOrderLinesPayload } from '@/lib/orders/modify-order-lines-map';

/**
 * Modifica líneas de un pedido sin cobrar (RPC 106).
 * `confirm=false` → vista previa (dry_run, sin efectos). `confirm=true` → guarda.
 * Misma identidad de pedido (número / token no cambian).
 */
export async function modifyPharmacyOrderLines(input: {
  pharmacyId: string;
  orderId: string;
  ops: ModifyOrderOp[];
  confirm: boolean;
  expectedUpdatedAt?: string | null;
}): Promise<ModifyOrderLinesResult> {
  const auth = await requireOrdersManage(input.pharmacyId);
  if (!auth.ok) {
    return { ok: false, error: auth.error, code: 'forbidden' };
  }

  const detail = await getPharmacyOrderDetail(input.pharmacyId, input.orderId);
  if (!detail.ok) {
    return { ok: false, error: detail.error, code: detail.reason ?? 'not_found' };
  }

  if (detail.order.source === 'public_qr') {
    return {
      ok: false,
      error: 'Los pedidos QR público se modifican con su flujo de presupuesto.',
      code: 'not_supported_for_source',
    };
  }

  const validated = validateModifyOrderOps({
    ops: input.ops,
    existing: detail.order.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      quantity: i.quantity,
      returnedQuantity: i.returnedQuantity,
    })),
  });
  if (!validated.ok) {
    return { ok: false, error: validated.message, code: validated.code };
  }

  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    'ff_pharmacy_modify_order_lines_v1',
    {
      p_pharmacy_id: input.pharmacyId,
      p_order_id: input.orderId,
      p_ops: toRpcOps(input.ops),
      p_expected_updated_at: input.expectedUpdatedAt ?? null,
      p_confirm: input.confirm === true,
    }
  );

  if (error) {
    console.error('[orders] modify lines', error.message);
    if (
      /ff_pharmacy_modify_order_lines|does not exist|schema cache/i.test(
        error.message
      )
    ) {
      return {
        ok: false,
        error:
          'La modificación de pedidos aún no está disponible en esta base de datos (migración 106 pendiente).',
        code: 'rpc_unavailable',
      };
    }
    return {
      ok: false,
      error: 'No se ha podido modificar el pedido.',
      code: 'network_error',
    };
  }

  return mapModifyOrderLinesPayload(data);
}
