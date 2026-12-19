import { formatValuationRequiredMessage } from './order-line-pricing.ts';
import { parseRpcPayload } from './parse-rpc-payload.ts';
import type { OrderStatus, PaymentStatus } from './types.ts';

export type UpdateOrderStatusResult =
  | {
      ok: true;
      unchanged: boolean;
      orderId: string;
      status: OrderStatus;
      paymentStatus: PaymentStatus;
    }
  | {
      ok: false;
      error: string;
      code?: string;
      /** valuation_required (106): productos sin valorar. */
      pendingProductNames?: string[];
    };

/** Mapeo de respuesta RPC de estado operativo / pago (puro, testeable). */
export function mapUpdatePayload(data: unknown): UpdateOrderStatusResult {
  const payload = parseRpcPayload(data);
  const status = payload && 'status' in payload ? String(payload.status) : '';

  if (status === 'ok') {
    return {
      ok: true,
      unchanged: payload!.unchanged === true,
      orderId: String(payload!.order_id),
      status: String(payload!.order_status) as OrderStatus,
      paymentStatus: String(payload!.payment_status) as PaymentStatus,
    };
  }

  if (status === 'forbidden' || status === 'unauthenticated') {
    return {
      ok: false,
      error: 'No tienes permiso para gestionar este pedido.',
      code: 'forbidden',
    };
  }
  if (status === 'not_found') {
    return {
      ok: false,
      error: 'Pedido no encontrado en esta farmacia.',
      code: 'not_found',
    };
  }
  if (status === 'invalid_transition') {
    return {
      ok: false,
      error: 'Transición de estado no permitida.',
      code: 'invalid_transition',
    };
  }
  if (status === 'amount_not_confirmed') {
    return {
      ok: false,
      error:
        'Confirma primero el importe total antes de marcar la solicitud como cobrada.',
      code: 'amount_not_confirmed',
    };
  }
  if (status === 'valuation_required') {
    // 106: la RPC devuelve mensaje + nombres de productos pendientes
    // (ready/delivered/paid). El gate public_qr (062) solo trae mensaje.
    const names = Array.isArray(payload!.pending_product_names)
      ? payload!.pending_product_names.map((n) => String(n))
      : [];
    const message =
      typeof payload!.message === 'string' && payload!.message.trim()
        ? payload!.message.trim()
        : names.length > 0
          ? formatValuationRequiredMessage(names)
          : 'Confirma disponibilidad y precios por producto antes de continuar.';
    return {
      ok: false,
      error: message,
      code: 'valuation_required',
      ...(names.length > 0 ? { pendingProductNames: names } : {}),
    };
  }
  if (status === 'quote_awaiting_customer_acceptance') {
    return {
      ok: false,
      error:
        'Presupuesto pendiente de aceptación del cliente. No se puede avanzar el estado operativo todavía.',
      code: 'quote_awaiting_customer_acceptance',
    };
  }
  if (status === 'quote_rejected') {
    return {
      ok: false,
      error:
        'El cliente rechazó el presupuesto. No se puede preparar este pedido.',
      code: 'quote_rejected',
    };
  }
  return { ok: false, error: 'No se ha podido actualizar el pedido.' };
}
