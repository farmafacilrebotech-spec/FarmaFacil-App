/**
 * Reglas de «Mis compras» (espejo SQL 132).
 * Autocontenido para `node --test` + strip-types.
 */

export type PurchaseEligibilityInput = {
  orderStatus: string;
  paymentStatus: string;
};

/** Compra efectiva: entregada y cobrada/exenta; refunded conserva neto histórico. */
export function isEffectiveCustomerPurchase(
  input: PurchaseEligibilityInput
): boolean {
  if (input.orderStatus !== 'delivered') return false;
  return (
    input.paymentStatus === 'paid' ||
    input.paymentStatus === 'waived' ||
    input.paymentStatus === 'refunded'
  );
}

export function computePurchaseLineNet(input: {
  quantity: number;
  returnedQuantity: number;
  unitPrice: number;
}): {
  netQuantity: number;
  netAmount: number;
  returnState: 'none' | 'partial' | 'total';
} {
  const qty = Math.max(0, Math.floor(Number(input.quantity) || 0));
  const returned = Math.max(
    0,
    Math.min(qty, Math.floor(Number(input.returnedQuantity) || 0))
  );
  const netQuantity = Math.max(0, qty - returned);
  const unit = Number(input.unitPrice) || 0;
  const netAmount = Math.round(unit * netQuantity * 100) / 100;
  const returnState =
    returned <= 0 ? 'none' : returned >= qty ? 'total' : 'partial';
  return { netQuantity, netAmount, returnState };
}

export function customerPaymentStatusLabel(status: string): string {
  switch (status) {
    case 'paid':
      return 'Cobrado';
    case 'waived':
      return 'Exento';
    case 'refunded':
      return 'Reembolsado';
    case 'pending_confirmation':
      return 'Pago por confirmar';
    case 'unpaid':
      return 'Sin cobrar';
    default:
      return 'Pago desconocido';
  }
}

export function purchaseReturnLabel(state: string): string | null {
  switch (state) {
    case 'partial':
      return 'Devolución parcial';
    case 'total':
      return 'Devuelto';
    default:
      return null;
  }
}
