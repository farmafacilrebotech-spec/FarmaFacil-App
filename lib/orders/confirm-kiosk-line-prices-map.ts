import { parseRpcPayload } from './parse-rpc-payload.ts';
import type { OrderStatus, PaymentStatus } from './types.ts';

export type ConfirmKioskLinePricesResult =
  | {
      ok: true;
      unchanged: boolean;
      orderId: string;
      status: OrderStatus;
      paymentStatus: PaymentStatus;
      totalAmount: number;
      changedLines: number;
      amountConfirmed: boolean;
      pendingProductNames: string[];
      updatedAt: string | null;
    }
  | {
      ok: false;
      error: string;
      code?: string;
      /** concurrent_modification: updated_at actual del servidor. */
      updatedAt?: string | null;
    };

function toNames(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.map((n) => String(n)) : [];
}

/** Mapeo de respuesta RPC ff_confirm_kiosk_order_line_prices_v1 (puro). */
export function mapConfirmKioskLinePricesPayload(
  data: unknown
): ConfirmKioskLinePricesResult {
  const payload = parseRpcPayload(data);
  const status = payload && 'status' in payload ? String(payload.status) : '';

  if (status === 'ok') {
    const updatedRaw = payload!.updated_at;
    return {
      ok: true,
      unchanged: payload!.unchanged === true,
      orderId: String(payload!.order_id),
      status: String(payload!.order_status) as OrderStatus,
      paymentStatus: String(payload!.payment_status) as PaymentStatus,
      totalAmount: Number(payload!.total_amount),
      changedLines: Number(payload!.changed_lines ?? 0),
      amountConfirmed: payload!.amount_confirmed === true,
      pendingProductNames: toNames(payload!.pending_product_names),
      updatedAt:
        updatedRaw == null || updatedRaw === '' ? null : String(updatedRaw),
    };
  }

  const errors: Record<string, string> = {
    unauthenticated: 'Debes iniciar sesión.',
    forbidden: 'No tienes permiso para valorar este pedido.',
    not_found: 'Pedido no encontrado en esta farmacia.',
    not_kiosk_order:
      'Solo se valoran así los pedidos de kiosko. Las solicitudes QR usan su propia valoración.',
    order_cancelled: 'El pedido está cancelado.',
    order_delivered: 'El pedido ya está entregado.',
    already_paid: 'El pedido ya está cobrado.',
    refunded: 'El pedido está reembolsado.',
    invalid_payment_status: 'Este estado de pago no admite valoración.',
    concurrent_modification:
      'El pedido cambió mientras lo editabas. Se han recargado los datos actuales; revísalos antes de guardar de nuevo.',
    invalid_lines: 'Indica el precio de todas las líneas del pedido.',
    invalid_amount: 'Hay un precio unitario no válido.',
    empty_order: 'El pedido no tiene líneas.',
    invalid_request: 'Solicitud de valoración no válida.',
  };

  if (status in errors) {
    return {
      ok: false,
      error: errors[status],
      code: status,
      updatedAt:
        payload && payload.updated_at != null ? String(payload.updated_at) : null,
    };
  }
  return {
    ok: false,
    error: 'No se ha podido confirmar la valoración.',
    code: status || 'unknown',
  };
}
