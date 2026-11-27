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
};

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
