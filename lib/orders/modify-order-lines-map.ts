import { MAX_UNIT_PRICE } from './order-line-pricing.ts';
import { parseRpcPayload } from './parse-rpc-payload.ts';
import type { OrderStatus, PaymentStatus } from './types.ts';

export const MAX_MODIFY_OPS = 100;
export const MAX_LINE_QUANTITY = 99;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ModifyOrderOp =
  | { op: 'set_qty'; itemId: string; quantity: number }
  | { op: 'remove'; itemId: string }
  | { op: 'add'; productId: string; quantity: number }
  | { op: 'set_price'; itemId: string; unitPrice: number };

export type ModifyOrderExistingLine = {
  id: string;
  productId: string | null;
  quantity: number;
  returnedQuantity?: number;
};

export type ValidateModifyOpsResult =
  | { ok: true }
  | { ok: false; code: string; message: string };

function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID_RE.test(v);
}

function isQty(v: unknown): v is number {
  return (
    typeof v === 'number' &&
    Number.isInteger(v) &&
    v >= 1 &&
    v <= MAX_LINE_QUANTITY
  );
}

/**
 * Validación previa al RPC (espejo de ff_pharmacy_modify_order_lines_v1).
 * El servidor revalida todo; esto da feedback rápido y evita llamadas inútiles.
 */
export function validateModifyOrderOps(input: {
  ops: readonly ModifyOrderOp[];
  existing: readonly ModifyOrderExistingLine[];
}): ValidateModifyOpsResult {
  const { ops, existing } = input;
  const fail = (code: string, message: string): ValidateModifyOpsResult => ({
    ok: false,
    code,
    message,
  });

  if (!Array.isArray(ops) || ops.length === 0) {
    return fail('invalid_ops', 'No hay cambios que aplicar.');
  }
  if (ops.length > MAX_MODIFY_OPS) {
    return fail('invalid_ops', `Máximo ${MAX_MODIFY_OPS} cambios por operación.`);
  }

  const byId = new Map(existing.map((l) => [l.id, l]));
  const removed = new Set<string>();
  const seenKey = new Set<string>();
  const addedProducts = new Set<string>();
  const existingProducts = new Set(
    existing.map((l) => l.productId).filter((p): p is string => !!p)
  );

  for (const op of ops) {
    if (!op || typeof op !== 'object') {
      return fail('invalid_ops', 'Cambio no válido.');
    }

    if (op.op === 'add') {
      if (!isUuid(op.productId)) {
        return fail('invalid_ops', 'El identificador del producto no es válido.');
      }
      if (!isQty(op.quantity)) {
        return fail('invalid_quantity', 'Cantidad no válida (1–99).');
      }
      if (existingProducts.has(op.productId) || addedProducts.has(op.productId)) {
        return fail(
          'duplicate_product_in_order',
          'El producto ya está en el pedido. Cambia su cantidad en su lugar.'
        );
      }
      addedProducts.add(op.productId);
      continue;
    }

    if (
      op.op !== 'set_qty' &&
      op.op !== 'remove' &&
      op.op !== 'set_price'
    ) {
      return fail('invalid_ops', 'Operación desconocida.');
    }

    if (!isUuid(op.itemId)) {
      return fail('invalid_ops', 'Línea no válida.');
    }
    const line = byId.get(op.itemId);
    if (!line) {
      return fail('invalid_ops', 'La línea ya no existe en el pedido.');
    }
    if (removed.has(op.itemId)) {
      return fail('invalid_ops', 'No se puede modificar una línea eliminada.');
    }
    const key = `${op.op}:${op.itemId}`;
    if (seenKey.has(key)) {
      return fail('invalid_ops', 'Hay cambios repetidos sobre la misma línea.');
    }
    seenKey.add(key);

    const returned = line.returnedQuantity ?? 0;

    if (op.op === 'set_qty') {
      if (!isQty(op.quantity)) {
        return fail('invalid_quantity', 'Cantidad no válida (1–99).');
      }
      if (op.quantity < returned) {
        return fail(
          'invalid_quantity',
          'La cantidad no puede ser menor que las unidades ya devueltas.'
        );
      }
    } else if (op.op === 'remove') {
      if (returned > 0) {
        return fail(
          'item_has_returns',
          'No se puede eliminar una línea con devoluciones registradas.'
        );
      }
      removed.add(op.itemId);
    } else {
      if (
        typeof op.unitPrice !== 'number' ||
        !Number.isFinite(op.unitPrice) ||
        op.unitPrice < 0 ||
        op.unitPrice > MAX_UNIT_PRICE ||
        Math.round(op.unitPrice * 100) / 100 !== op.unitPrice
      ) {
        return fail('invalid_amount', 'Precio unitario no válido (≥ 0, 2 decimales).');
      }
      if (returned > 0) {
        return fail(
          'item_has_returns',
          'No se puede cambiar el precio de una línea con devoluciones.'
        );
      }
    }
  }

  const remaining = existing.filter((l) => !removed.has(l.id)).length + addedProducts.size;
  if (remaining === 0) {
    return fail(
      'empty_order',
      'El pedido no puede quedar sin líneas. Cancélalo en su lugar.'
    );
  }

  return { ok: true };
}

/** Formato jsonb del RPC (snake_case). */
export function toRpcOps(ops: readonly ModifyOrderOp[]): Array<Record<string, unknown>> {
  return ops.map((op) => {
    switch (op.op) {
      case 'set_qty':
        return { op: 'set_qty', item_id: op.itemId, quantity: op.quantity };
      case 'remove':
        return { op: 'remove', item_id: op.itemId };
      case 'add':
        return { op: 'add', product_id: op.productId, quantity: op.quantity };
      case 'set_price':
        return { op: 'set_price', item_id: op.itemId, unit_price: op.unitPrice };
    }
  });
}

export type ModifyOrderPreviewLine = {
  itemId: string;
  productId: string | null;
  productName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  pricePending: boolean;
};

export type ModifyOrderLinesResult =
  | {
      ok: true;
      /** true = vista previa; no se ha guardado nada. */
      dryRun: boolean;
      orderId: string;
      status: OrderStatus;
      paymentStatus: PaymentStatus;
      oldTotalAmount: number;
      totalAmount: number;
      lines: ModifyOrderPreviewLine[];
      pendingProductNames: string[];
      amountConfirmed: boolean;
      updatedAt: string | null;
    }
  | {
      ok: false;
      error: string;
      code?: string;
      updatedAt?: string | null;
    };

function mapPreviewLine(raw: unknown): ModifyOrderPreviewLine {
  const l = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    itemId: String(l.item_id ?? ''),
    productId: l.product_id == null ? null : String(l.product_id),
    productName: String(l.product_name ?? ''),
    quantity: Number(l.quantity ?? 0),
    unitPrice: Number(l.unit_price ?? 0),
    lineTotal: Number(l.line_total ?? 0),
    pricePending: l.price_pending === true,
  };
}

/** Mapeo de respuesta RPC ff_pharmacy_modify_order_lines_v1 (puro). */
export function mapModifyOrderLinesPayload(
  data: unknown
): ModifyOrderLinesResult {
  const payload = parseRpcPayload(data);
  const status = payload && 'status' in payload ? String(payload.status) : '';

  if (status === 'ok' || status === 'dry_run') {
    const updatedRaw = payload!.updated_at;
    return {
      ok: true,
      dryRun: status === 'dry_run' || payload!.dry_run === true,
      orderId: String(payload!.order_id),
      status: String(payload!.order_status) as OrderStatus,
      paymentStatus: String(payload!.payment_status) as PaymentStatus,
      oldTotalAmount: Number(payload!.old_total_amount ?? 0),
      totalAmount: Number(payload!.total_amount ?? 0),
      lines: Array.isArray(payload!.lines)
        ? payload!.lines.map(mapPreviewLine)
        : [],
      pendingProductNames: Array.isArray(payload!.pending_product_names)
        ? payload!.pending_product_names.map((n) => String(n))
        : [],
      amountConfirmed: payload!.amount_confirmed === true,
      updatedAt:
        updatedRaw == null || updatedRaw === '' ? null : String(updatedRaw),
    };
  }

  const errors: Record<string, string> = {
    unauthenticated: 'Debes iniciar sesión.',
    forbidden: 'No tienes permiso para modificar este pedido.',
    not_found: 'Pedido no encontrado en esta farmacia.',
    invalid_request: 'Solicitud no válida.',
    invalid_ops: 'Algún cambio no es válido. Revísalos e inténtalo de nuevo.',
    invalid_quantity: 'Cantidad no válida.',
    invalid_amount: 'Precio unitario no válido.',
    not_supported_for_source:
      'Los pedidos QR público se modifican con su flujo de presupuesto.',
    order_cancelled: 'El pedido está cancelado.',
    order_delivered: 'El pedido ya está entregado.',
    payment_status_not_modifiable: 'Solo se puede modificar un pedido sin cobrar.',
    concurrent_modification:
      'El pedido cambió mientras lo editabas. Se han recargado los datos actuales; revísalos antes de guardar de nuevo.',
    item_has_returns:
      'No se puede cambiar una línea con devoluciones registradas.',
    product_not_found: 'Producto no encontrado.',
    product_wrong_pharmacy: 'El producto no pertenece a esta farmacia.',
    product_inactive: 'El producto está inactivo.',
    duplicate_product_in_order:
      'El producto ya está en el pedido. Cambia su cantidad en su lugar.',
    empty_order:
      'El pedido no puede quedar sin líneas. Cancélalo en su lugar.',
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
    error: 'No se ha podido modificar el pedido.',
    code: status || 'unknown',
  };
}
