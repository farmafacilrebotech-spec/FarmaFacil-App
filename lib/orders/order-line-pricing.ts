/**
 * Helpers puros de valoración de líneas (migración 106). Sin I/O; testeable
 * en Node strip-types. El servidor (RPC) sigue siendo la fuente de verdad.
 */

import { isOrderLinePricePending } from '../catalog/price-display.ts';

export const MAX_UNIT_PRICE = 9_999_999.99;

export type PricedLineLike = {
  id: string;
  productName: string;
  unitPrice: number;
  pricePending?: boolean;
  availabilityStatus?: string | null;
  pricedAt?: string | null;
  /** Precio orientativo guardado al crear el pedido. No es el catálogo actual. */
  indicativeUnitPrice?: number | null;
};

/**
 * Línea sin valorar (excluye las «no disponibles», igual que el helper SQL).
 * Legacy (sin columna price_pending): 0 € sin `pricedAt` = pendiente; 0 € con
 * `pricedAt` = valorada (gratis).
 */
export function isLineAwaitingValuation(item: PricedLineLike): boolean {
  if (item.availabilityStatus === 'unavailable') return false;
  if (item.pricePending === undefined && item.pricedAt) return false;
  return isOrderLinePricePending(item);
}

export function listLinesAwaitingValuation<T extends PricedLineLike>(
  items: readonly T[]
): T[] {
  return items.filter(isLineAwaitingValuation);
}

/**
 * Precio orientativo original de la línea.
 * Prioriza el importe conservado al crear el pedido. Si esa columna aún no
 * existe, usa el unit_price guardado mientras la línea sigue pendiente.
 * Un 0 pendiente no es un precio: la línea sigue sin valorar.
 */
export function originalIndicativeUnitPrice(item: {
  unitPrice: number;
  pricePending?: boolean;
  indicativeUnitPrice?: number | null;
}): number | null {
  const stored = item.indicativeUnitPrice;
  if (stored != null && Number.isFinite(stored) && stored > 0) {
    return Math.round(stored * 100) / 100;
  }
  if (
    item.pricePending !== false &&
    Number.isFinite(item.unitPrice) &&
    item.unitPrice > 0
  ) {
    return Math.round(item.unitPrice * 100) / 100;
  }
  return null;
}

function formatDraftPrice(amount: number): string {
  return amount.toFixed(2).replace('.', ',');
}

/**
 * Borrador de valoración kiosko.
 * Precarga el orientativo original como propuesta editable.
 * Sin precio orientativo, el campo queda vacío (no se interpreta como gratis).
 * Línea ya confirmada: muestra el precio definitivo, incluido 0 = gratis.
 */
export function kioskValuationDraftsFromItems(
  items: ReadonlyArray<{
    id: string;
    unitPrice: number;
    pricePending?: boolean;
    availabilityStatus?: string | null;
    pricedAt?: string | null;
    indicativeUnitPrice?: number | null;
    productName?: string;
  }>
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const item of items) {
    if (item.availabilityStatus === 'unavailable') {
      next[item.id] = '';
      continue;
    }
    if (!isLineAwaitingValuation({ ...item, productName: item.productName ?? '' })) {
      next[item.id] = formatDraftPrice(item.unitPrice);
      continue;
    }
    const indicative = originalIndicativeUnitPrice(item);
    next[item.id] = indicative == null ? '' : formatDraftPrice(indicative);
  }
  return next;
}

/** Suma de precios orientativos originales. Las líneas sin precio no suman 0. */
export function originalEstimatedTotal(
  items: ReadonlyArray<{
    quantity: number;
    unitPrice: number;
    pricePending?: boolean;
    indicativeUnitPrice?: number | null;
    availabilityStatus?: string | null;
  }>
): { total: number; pricedLines: number; unpricedLines: number } {
  let cents = 0;
  let pricedLines = 0;
  let unpricedLines = 0;
  for (const item of items) {
    if (item.availabilityStatus === 'unavailable') continue;
    const indicative = originalIndicativeUnitPrice(item);
    if (indicative == null) {
      unpricedLines += 1;
      continue;
    }
    pricedLines += 1;
    cents += Math.round(indicative * item.quantity * 100);
  }
  return { total: cents / 100, pricedLines, unpricedLines };
}

/**
 * Convierte texto de precio unitario → número.
 * Acepta «1,5», «1.50», «0» (gratis expreso). Máx. 2 decimales, >= 0.
 * Vacío / inválido → null.
 */
export function parseUnitPriceInput(raw: string | null | undefined): number | null {
  const text = String(raw ?? '').trim().replace(',', '.');
  if (text === '') return null;
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0 || n > MAX_UNIT_PRICE) return null;
  return Math.round(n * 100) / 100;
}

/** Mensaje de aviso (espeja ff_order_pending_price_message_v1). */
export function formatValuationRequiredMessage(
  names: readonly string[]
): string {
  const clean = names.map((n) => n.trim()).filter((n) => n.length > 0);
  if (clean.length === 0) {
    return 'Faltan precios por valorar. Valora las líneas antes de continuar.';
  }
  const shown = clean.slice(0, 5).join(', ');
  const extra = clean.length > 5 ? ` y ${clean.length - 5} más` : '';
  return `Faltan precios por valorar en: ${shown}${extra}. Valora las líneas antes de continuar.`;
}

export type KioskPriceLine = { itemId: string; unitPrice: number };

export type ValidateKioskPricesResult =
  | { ok: true; lines: KioskPriceLine[] }
  | {
      ok: false;
      code: 'empty' | 'missing_price' | 'invalid_price';
      message: string;
      itemId?: string;
    };

/**
 * Valida borradores de precio de TODAS las líneas (la RPC exige todas).
 * 0 permitido = gratis expreso; vacío = falta valorar.
 */
export function validateKioskLinePrices(input: {
  items: ReadonlyArray<{ id: string; productName: string }>;
  drafts: Readonly<Record<string, string | undefined>>;
}): ValidateKioskPricesResult {
  if (input.items.length === 0) {
    return { ok: false, code: 'empty', message: 'El pedido no tiene líneas.' };
  }
  const lines: KioskPriceLine[] = [];
  for (const item of input.items) {
    const raw = String(input.drafts[item.id] ?? '').trim();
    if (raw === '') {
      return {
        ok: false,
        code: 'missing_price',
        itemId: item.id,
        message: `Indica el precio de «${item.productName}» (0 = gratis).`,
      };
    }
    const unitPrice = parseUnitPriceInput(raw);
    if (unitPrice == null) {
      return {
        ok: false,
        code: 'invalid_price',
        itemId: item.id,
        message: `Precio no válido en «${item.productName}» (máx. 2 decimales, ≥ 0).`,
      };
    }
    lines.push({ itemId: item.id, unitPrice });
  }
  return { ok: true, lines };
}

/**
 * Subtotal de líneas ya valoradas / con precio en borrador.
 * No exige que todas las líneas estén completas (a diferencia de validate*).
 */
export function previewValuedSubtotal(input: {
  items: ReadonlyArray<{
    id: string;
    quantity: number;
    unitPrice: number;
    productName: string;
    pricePending?: boolean;
    availabilityStatus?: string | null;
    pricedAt?: string | null;
  }>;
  drafts: Readonly<Record<string, string | undefined>>;
}): { valuedSubtotal: number; pendingNames: string[]; hasPending: boolean } {
  let cents = 0;
  const pendingNames: string[] = [];
  for (const item of input.items) {
    if (item.availabilityStatus === 'unavailable') continue;
    const raw = String(input.drafts[item.id] ?? '').trim();
    const fromDraft = raw === '' ? null : parseUnitPriceInput(raw);
    if (fromDraft != null) {
      cents += Math.round(fromDraft * item.quantity * 100);
      continue;
    }
    if (!isLineAwaitingValuation(item)) {
      cents += Math.round(item.unitPrice * item.quantity * 100);
      continue;
    }
    pendingNames.push(item.productName);
  }
  return {
    valuedSubtotal: cents / 100,
    pendingNames,
    hasPending: pendingNames.length > 0,
  };
}

/** Total de vista previa a partir de borradores ya validados. */
export function previewKioskTotal(
  items: ReadonlyArray<{ id: string; quantity: number }>,
  lines: readonly KioskPriceLine[]
): number {
  const byId = new Map(lines.map((l) => [l.itemId, l.unitPrice]));
  let cents = 0;
  for (const item of items) {
    const unit = byId.get(item.id) ?? 0;
    cents += Math.round(unit * item.quantity * 100);
  }
  return cents / 100;
}
