/**
 * Borrador de «Modificar pedido» → operaciones RPC (puro, sin I/O).
 */

import type { ModifyOrderOp } from './modify-order-lines-map.ts';

export type ModifyAddDraft = {
  key: string;
  productId: string;
  quantity: string;
  /** Etiqueta UI (nombre del catálogo). No viaja al RPC. */
  productName?: string;
  /** Etiqueta de precio del catálogo para la fila del borrador. */
  priceLabel?: string;
  /** Precio unitario del catálogo (vista previa de importes; 0 = pendiente). */
  unitPrice?: number;
  pricePending?: boolean;
};

/**
 * Importe estimado del borrador (cliente). Las líneas pendientes no suman.
 * El servidor recalcula al guardar.
 */
export function previewModifyDraftAmount(input: {
  items: ReadonlyArray<{
    id: string;
    quantity: number;
    unitPrice: number;
    pricePending?: boolean;
  }>;
  qtyDraft: Readonly<Record<string, string | undefined>>;
  removed: Readonly<Record<string, boolean | undefined>>;
  adds: ReadonlyArray<{
    quantity: string;
    unitPrice?: number;
    pricePending?: boolean;
  }>;
}): { newAmount: number; hasPending: boolean } {
  let cents = 0;
  let hasPending = false;
  for (const item of input.items) {
    if (input.removed[item.id]) continue;
    const raw = String(input.qtyDraft[item.id] ?? '').trim();
    const qty = /^\d+$/.test(raw) ? Number(raw) : item.quantity;
    if (!Number.isSafeInteger(qty) || qty < 1) continue;
    if (item.pricePending === true || (item.pricePending === undefined && item.unitPrice === 0)) {
      hasPending = true;
      continue;
    }
    cents += Math.round(item.unitPrice * qty * 100);
  }
  for (const add of input.adds) {
    const raw = String(add.quantity ?? '').trim();
    if (!/^\d+$/.test(raw)) continue;
    const qty = Number(raw);
    if (!Number.isSafeInteger(qty) || qty < 1) continue;
    if (add.pricePending || add.unitPrice == null || add.unitPrice <= 0) {
      hasPending = true;
      continue;
    }
    cents += Math.round(add.unitPrice * qty * 100);
  }
  return { newAmount: cents / 100, hasPending };
}

export type BuildModifyOpsResult =
  | { ok: true; ops: ModifyOrderOp[] }
  | { ok: false; message: string };

function parseIntStrict(raw: string | undefined): number | null {
  const t = String(raw ?? '').trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return Number.isSafeInteger(n) ? n : null;
}

/**
 * Convierte el borrador del formulario en operaciones.
 * Solo emite `set_qty` si la cantidad cambia; `remove` para líneas quitadas.
 * Devuelve ok:true con ops vacías si no hay cambios.
 */
export function buildModifyOpsFromDraft(input: {
  items: ReadonlyArray<{ id: string; productName: string; quantity: number }>;
  qtyDraft: Readonly<Record<string, string | undefined>>;
  removed: Readonly<Record<string, boolean | undefined>>;
  adds: ReadonlyArray<{ productId: string; quantity: string }>;
}): BuildModifyOpsResult {
  const ops: ModifyOrderOp[] = [];

  for (const item of input.items) {
    if (input.removed[item.id]) {
      ops.push({ op: 'remove', itemId: item.id });
      continue;
    }
    const qty = parseIntStrict(input.qtyDraft[item.id]);
    if (qty == null) {
      return {
        ok: false,
        message: `Cantidad no válida en «${item.productName}».`,
      };
    }
    if (qty !== item.quantity) {
      ops.push({ op: 'set_qty', itemId: item.id, quantity: qty });
    }
  }

  for (const add of input.adds) {
    const productId = add.productId.trim();
    if (productId === '') {
      return {
        ok: false,
        message: 'Selecciona un producto del catálogo para añadir.',
      };
    }
    const qty = parseIntStrict(add.quantity);
    if (qty == null || qty < 1 || qty > 99) {
      return {
        ok: false,
        message: 'Cantidad no válida en el producto añadido (1–99).',
      };
    }
    ops.push({ op: 'add', productId, quantity: qty });
  }

  return { ok: true, ops };
}
