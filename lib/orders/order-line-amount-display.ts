/**
 * Desglose unitario + importe de línea (qty > 1) para QR, ticket y panel.
 * No recalcula importes: usa unitPrice / lineTotal ya persistidos.
 */

export type OrderLineAmountParts = {
  showUnitBreakdown: boolean;
  unitPrice: number;
  lineTotal: number;
};

export function orderLineAmountParts(item: {
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}): OrderLineAmountParts {
  return {
    showUnitBreakdown: item.quantity > 1,
    unitPrice: item.unitPrice,
    lineTotal: item.lineTotal,
  };
}

/** Etiqueta secundaria «X,XX € / ud.» cuando qty > 1 y el precio está valorado. */
export function orderLineUnitHint(
  item: { quantity: number; unitPrice: number },
  formatMoney: (amount: number) => string
): string | null {
  if (item.quantity <= 1) return null;
  return `${formatMoney(item.unitPrice)} / ud.`;
}
