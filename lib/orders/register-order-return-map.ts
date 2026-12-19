import { formatValuationRequiredMessage } from './order-line-pricing.ts';
import { MAX_LINE_QUANTITY } from './modify-order-lines-map.ts';
import { parseRpcPayload } from './parse-rpc-payload.ts';
import type { OrderStatus, PaymentStatus } from './types.ts';

export const MAX_RETURN_REASON_LENGTH = 500;
export const MAX_RETURN_ITEMS = 100;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ReturnItemInput = { itemId: string; quantity: number };

export type ReturnableLine = {
  id: string;
  quantity: number;
  returnedQuantity?: number;
};

/** Unidades aún devolvibles de una línea. */
export function returnableQuantity(line: ReturnableLine): number {
  return Math.max(0, line.quantity - (line.returnedQuantity ?? 0));
}

export type ValidateReturnResult =
  | { ok: true; items: ReturnItemInput[]; reason: string }
  | { ok: false; code: string; message: string };

/**
 * Valida una devolución antes del RPC (espejo de
 * ff_pharmacy_register_order_return_v1). Ignora filas con cantidad 0.
 */
export function validateReturnRequest(input: {
  items: readonly ReturnItemInput[];
  reason: string | null | undefined;
  lines: readonly ReturnableLine[];
}): ValidateReturnResult {
  const reason = String(input.reason ?? '').trim();
  if (reason.length === 0 || reason.length > MAX_RETURN_REASON_LENGTH) {
    return {
      ok: false,
      code: 'invalid_reason',
      message: `Indica el motivo de la devolución (máx. ${MAX_RETURN_REASON_LENGTH} caracteres).`,
    };
  }

  const items = input.items.filter((i) => i.quantity !== 0);
  if (items.length === 0) {
    return {
      ok: false,
      code: 'invalid_items',
      message: 'Selecciona al menos una unidad a devolver.',
    };
  }
  if (items.length > MAX_RETURN_ITEMS) {
    return {
      ok: false,
      code: 'invalid_items',
      message: `Máximo ${MAX_RETURN_ITEMS} líneas por devolución.`,
    };
  }

  const byId = new Map(input.lines.map((l) => [l.id, l]));
  const seen = new Set<string>();
  for (const item of items) {
    if (!UUID_RE.test(item.itemId) || !byId.has(item.itemId)) {
      return {
        ok: false,
        code: 'invalid_items',
        message: 'Una de las líneas no pertenece al pedido.',
      };
    }
    if (seen.has(item.itemId)) {
      return {
        ok: false,
        code: 'invalid_items',
        message: 'Línea repetida en la devolución.',
      };
    }
    seen.add(item.itemId);
    if (
      !Number.isInteger(item.quantity) ||
      item.quantity <= 0 ||
      item.quantity > MAX_LINE_QUANTITY
    ) {
      return {
        ok: false,
        code: 'invalid_items',
        message: 'Cantidad a devolver no válida.',
      };
    }
    const max = returnableQuantity(byId.get(item.itemId)!);
    if (item.quantity > max) {
      return {
        ok: false,
        code: 'return_quantity_exceeded',
        message: `No se pueden devolver más de ${max} unidades de esta línea.`,
      };
    }
  }

  return { ok: true, items, reason };
}

export type RegisterOrderReturnResult =
  | {
      ok: true;
      returnId: string;
      orderId: string;
      kind: 'partial' | 'total';
      totalAmount: number;
      status: OrderStatus;
      paymentStatus: PaymentStatus;
      remainingUnits: number;
      /** Siempre false: no hay transferencia bancaria automática. */
      bankTransfer: boolean;
      updatedAt: string | null;
    }
  | {
      ok: false;
      error: string;
      code?: string;
      pendingProductNames?: string[];
    };

/** Mapeo de respuesta RPC ff_pharmacy_register_order_return_v1 (puro). */
export function mapRegisterOrderReturnPayload(
  data: unknown
): RegisterOrderReturnResult {
  const payload = parseRpcPayload(data);
  const status = payload && 'status' in payload ? String(payload.status) : '';

  if (status === 'ok') {
    const updatedRaw = payload!.updated_at;
    return {
      ok: true,
      returnId: String(payload!.return_id),
      orderId: String(payload!.order_id),
      kind: payload!.kind === 'total' ? 'total' : 'partial',
      totalAmount: Number(payload!.total_amount ?? 0),
      status: String(payload!.order_status) as OrderStatus,
      paymentStatus: String(payload!.payment_status) as PaymentStatus,
      remainingUnits: Number(payload!.remaining_units ?? 0),
      bankTransfer: payload!.bank_transfer === true,
      updatedAt:
        updatedRaw == null || updatedRaw === '' ? null : String(updatedRaw),
    };
  }

  if (status === 'valuation_required') {
    const names = Array.isArray(payload!.pending_product_names)
      ? payload!.pending_product_names.map((n) => String(n))
      : [];
    return {
      ok: false,
      code: 'valuation_required',
      pendingProductNames: names,
      error:
        typeof payload!.message === 'string' && payload!.message
          ? payload!.message
          : formatValuationRequiredMessage(names),
    };
  }

  const errors: Record<string, string> = {
    unauthenticated: 'Debes iniciar sesión.',
    forbidden: 'No tienes permiso para registrar devoluciones.',
    not_found: 'Pedido no encontrado en esta farmacia.',
    invalid_request: 'Solicitud no válida.',
    invalid_reason:
      'Indica el motivo de la devolución (máx. 500 caracteres).',
    invalid_items: 'Revisa las líneas y cantidades a devolver.',
    return_quantity_exceeded:
      'La cantidad a devolver supera las unidades pendientes de devolver.',
    return_not_allowed:
      'Solo se registran devoluciones de pedidos cobrados o entregados.',
    order_cancelled: 'El pedido está cancelado.',
    already_refunded: 'El pedido ya está reembolsado por completo.',
  };

  if (status in errors) {
    return { ok: false, error: errors[status], code: status };
  }
  return {
    ok: false,
    error: 'No se ha podido registrar la devolución.',
    code: status || 'unknown',
  };
}
