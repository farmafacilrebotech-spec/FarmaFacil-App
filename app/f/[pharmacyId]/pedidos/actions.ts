'use server';

import { revalidatePath } from 'next/cache';

import { confirmPharmacyOrderAmount } from '@/lib/orders/confirm-amount';
import { confirmKioskLinePrices } from '@/lib/orders/confirm-kiosk-line-prices';
import { confirmPublicQrLineValuation } from '@/lib/orders/confirm-line-valuation';
import { issuePublicQrQuoteLink } from '@/lib/orders/issue-quote-link';
import { issuePharmacyOrderTrackingLink } from '@/lib/orders/issue-tracking-link';
import type { ValuationLineInput } from '@/lib/orders/line-valuation';
import {
  modifyPharmacyOrderLines,
  type ModifyOrderOp,
} from '@/lib/orders/modify-order-lines';
import { listPharmacyOrderQuoteEvents } from '@/lib/orders/quote-events';
import {
  getPharmacyOrderDetail,
  listPharmacyOrders,
} from '@/lib/orders/queries';
import {
  assignPharmacyOrder,
  claimPharmacyOrder,
  handoverPharmacyOrder,
  listPharmacyOrderAssignmentEvents,
  listPharmacyOrderAssignments,
  reassignPharmacyOrder,
} from '@/lib/orders/assignment';
import {
  registerPharmacyOrderReturn,
  type ReturnItemInput,
} from '@/lib/orders/register-order-return';
import { searchProductsForOrder } from '@/lib/orders/search-products-for-order';
import {
  updatePharmacyOrderPaymentStatus,
  updatePharmacyOrderStatus,
} from '@/lib/orders/update-status';
import type { OrderStatus, PaymentStatus } from '@/lib/orders/types';

function revalidateOrders(pharmacyId: string) {
  revalidatePath(`/f/${pharmacyId}/pedidos`);
}

export async function listPharmacyOrdersAction(
  pharmacyId: string,
  options?: { status?: OrderStatus; limit?: number }
) {
  return listPharmacyOrders(pharmacyId, options);
}

export async function getPharmacyOrderDetailAction(
  pharmacyId: string,
  orderId: string
) {
  return getPharmacyOrderDetail(pharmacyId, orderId);
}

export async function updatePharmacyOrderStatusAction(input: {
  pharmacyId: string;
  orderId: string;
  newStatus: OrderStatus;
  currentStatus?: OrderStatus;
}) {
  const result = await updatePharmacyOrderStatus(input);
  if (result.ok) {
    revalidateOrders(input.pharmacyId);
  }
  return result;
}

export async function updatePharmacyOrderPaymentStatusAction(input: {
  pharmacyId: string;
  orderId: string;
  newPaymentStatus: PaymentStatus;
  currentPaymentStatus?: PaymentStatus;
}) {
  const result = await updatePharmacyOrderPaymentStatus(input);
  if (result.ok) {
    revalidateOrders(input.pharmacyId);
  }
  return result;
}

export async function confirmPharmacyOrderAmountAction(input: {
  pharmacyId: string;
  orderId: string;
  amount: number;
}) {
  const result = await confirmPharmacyOrderAmount(input);
  if (result.ok) {
    revalidateOrders(input.pharmacyId);
  }
  return result;
}

export async function confirmPublicQrLineValuationAction(input: {
  pharmacyId: string;
  orderId: string;
  lines: ValuationLineInput[];
  expectedUpdatedAt?: string | null;
  allowRevision?: boolean;
}) {
  const result = await confirmPublicQrLineValuation(input);
  if (result.ok) {
    revalidateOrders(input.pharmacyId);
  }
  return result;
}

/** Valoración de líneas de pedido kiosko (106). unitPrice >= 0 (0 = gratis). */
export async function confirmKioskLinePricesAction(input: {
  pharmacyId: string;
  orderId: string;
  lines: Array<{ itemId: string; unitPrice: number }>;
  expectedUpdatedAt?: string | null;
}) {
  const result = await confirmKioskLinePrices(input);
  if (result.ok) {
    revalidateOrders(input.pharmacyId);
  }
  return result;
}

/**
 * Modificar líneas de un pedido sin cobrar (106).
 * confirm=false → vista previa (dry_run); confirm=true → guarda.
 */
export async function modifyPharmacyOrderLinesAction(input: {
  pharmacyId: string;
  orderId: string;
  ops: ModifyOrderOp[];
  confirm: boolean;
  expectedUpdatedAt?: string | null;
}) {
  const result = await modifyPharmacyOrderLines(input);
  // Solo revalida si realmente se guardó (la vista previa no tiene efectos).
  if (result.ok && !result.dryRun) {
    revalidateOrders(input.pharmacyId);
  }
  return result;
}

/** Registrar devolución parcial/total (106). Sin transferencia automática. */
export async function registerPharmacyOrderReturnAction(input: {
  pharmacyId: string;
  orderId: string;
  items: ReturnItemInput[];
  reason: string;
}) {
  const result = await registerPharmacyOrderReturn(input);
  if (result.ok) {
    revalidateOrders(input.pharmacyId);
  }
  return result;
}

/**
 * Buscador de catálogo para añadir líneas al modificar un pedido.
 * Exige orders.manage; aísla por farmacia; stock no bloqueante.
 */
export async function searchPharmacyProductsForOrderAction(input: {
  pharmacyId: string;
  query: string;
  limit?: number;
}) {
  return searchProductsForOrder(input);
}

export async function issuePublicQrQuoteLinkAction(input: {
  pharmacyId: string;
  orderId: string;
}) {
  return issuePublicQrQuoteLink(input);
}

export async function issuePharmacyOrderTrackingLinkAction(input: {
  pharmacyId: string;
  orderId: string;
}) {
  return issuePharmacyOrderTrackingLink(input);
}

export async function listPharmacyOrderQuoteEventsAction(input: {
  pharmacyId: string;
  orderId: string;
}) {
  return listPharmacyOrderQuoteEvents(input);
}

export async function assignPharmacyOrderAction(input: {
  pharmacyId: string;
  orderId: string;
  toProfileId: string | null;
  expectedAssignedTo: string | null;
}) {
  const result = await assignPharmacyOrder(input);
  if (result.ok) {
    revalidateOrders(input.pharmacyId);
  }
  return result;
}

export async function claimPharmacyOrderAction(input: {
  pharmacyId: string;
  orderId: string;
}) {
  const result = await claimPharmacyOrder(input);
  if (result.ok) {
    revalidateOrders(input.pharmacyId);
  }
  return result;
}

export async function handoverPharmacyOrderAction(input: {
  pharmacyId: string;
  orderId: string;
  toProfileId: string;
}) {
  const result = await handoverPharmacyOrder(input);
  if (result.ok) {
    revalidateOrders(input.pharmacyId);
  }
  return result;
}

export async function reassignPharmacyOrderAction(input: {
  pharmacyId: string;
  orderId: string;
  toProfileId: string;
}) {
  const result = await reassignPharmacyOrder(input);
  if (result.ok) {
    revalidateOrders(input.pharmacyId);
  }
  return result;
}

export async function listPharmacyOrderAssignmentsAction(pharmacyId: string) {
  return listPharmacyOrderAssignments(pharmacyId);
}

export async function listPharmacyOrderAssignmentEventsAction(input: {
  pharmacyId: string;
  orderId: string;
}) {
  return listPharmacyOrderAssignmentEvents(input);
}
