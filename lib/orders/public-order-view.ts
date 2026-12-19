import {
  classifyOrderLinePrice,
  isOrderLinePricePending,
} from '../catalog/price-display.ts';
import { CUSTOMER_REQUEST_PENDING_LABEL } from '../customer/order-display.ts';

/** Resumen público de devoluciones (sin motivos ni auditoría). */
export type PublicOrderReturnsSummary = {
  hasReturns: boolean;
  returnedAmount: number;
  /** Última devolución registrada: parcial o total. */
  kind?: 'partial' | 'total';
};

/** Snapshot público de pedido (mismo shape que `getOrderByAccessToken`). */
export type PublicOrderSnapshot = {
  displayNumber: string;
  orderStatus: string;
  paymentStatus: string;
  totalAmount: number;
  currency: string;
  pharmacyName: string;
  createdAt: string;
  items: Array<{
    productName: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    /** 106: false + 0 € = «Gratis»; ausente = legacy (0 € → pendiente). */
    pricePending?: boolean;
    /** 108: unidades ya devueltas (0..quantity). */
    returnedQuantity?: number;
  }>;
  /** 108: agregados de devolución; ausente si la RPC aún no lo expone. */
  returns?: PublicOrderReturnsSummary;
};

export type PublicOrderRefreshResult =
  | { ok: true; order: PublicOrderSnapshot }
  | { ok: false; error: string };

/** Intervalo de sondeo mientras la pestaña está visible (objetivo QA 2–5 s). */
export const PUBLIC_ORDER_POLL_INTERVAL_MS = 4_000;

/**
 * Estado operativo cerrado para la barra de progreso.
 * Las devoluciones pueden ocurrir tras `delivered`: el sondeo NO se detiene aquí.
 */
export function isTerminalOrderStatus(status: string): boolean {
  return status === 'delivered' || status === 'cancelled';
}

export function orderStatusLabel(status: string): string {
  switch (status) {
    case 'request_pending':
      return CUSTOMER_REQUEST_PENDING_LABEL;
    case 'pending_payment':
      return 'Pago pendiente en mostrador';
    case 'preparing':
      return 'En preparación';
    case 'ready':
      return 'Listo para recoger';
    case 'delivered':
      return 'Entregado';
    case 'cancelled':
      return 'Cancelado';
    default:
      return 'Estado desconocido';
  }
}

export type OrderStepState = 'done' | 'current' | 'upcoming';

export type OrderProgressStep = {
  key: 'preparing' | 'ready' | 'delivered';
  label: string;
  state: OrderStepState;
};

const STEP_DEFS: Array<{ key: OrderProgressStep['key']; label: string }> = [
  { key: 'preparing', label: 'Preparando' },
  { key: 'ready', label: 'Listo' },
  { key: 'delivered', label: 'Entregado' },
];

/**
 * Pasos simples preparando → listo → entregado.
 * `request_pending` (pendiente de confirmar por la farmacia): TODOS «upcoming»;
 * no se marca «Preparando» hasta que la farmacia lo confirme.
 * `pending_payment` mantiene «Preparando» como paso actual.
 * `cancelled` devuelve null (no aplica progreso).
 */
export function getOrderProgressSteps(
  status: string
): OrderProgressStep[] | null {
  if (status === 'cancelled') return null;
  if (status === 'request_pending') {
    return STEP_DEFS.map((def) => ({ ...def, state: 'upcoming' as const }));
  }
  let activeIdx: number;
  switch (status) {
    case 'ready':
      activeIdx = 1;
      break;
    case 'delivered':
      activeIdx = 2;
      break;
    default:
      activeIdx = 0;
  }
  return STEP_DEFS.map((def, idx) => ({
    ...def,
    state:
      status === 'delivered'
        ? 'done'
        : idx < activeIdx
          ? 'done'
          : idx === activeIdx
            ? 'current'
            : 'upcoming',
  }));
}

export function isOrderPaid(paymentStatus: string): boolean {
  return paymentStatus === 'paid';
}

export function isOrderRefunded(paymentStatus: string): boolean {
  return paymentStatus === 'refunded';
}

export type PublicOrderTotals = {
  hasPending: boolean;
  valuedSubtotal: number;
  /** Suma de líneas con PVP orientativo (aún no confirmadas). */
  estimatedSubtotal: number;
};

export function computePublicOrderTotals(
  items: PublicOrderSnapshot['items']
): PublicOrderTotals {
  const hasPending = items.some((item) => isOrderLinePricePending(item));
  const valuedSubtotal = items
    .filter((item) => {
      const kind = classifyOrderLinePrice(item);
      return kind === 'confirmed' || kind === 'free';
    })
    .reduce((sum, item) => sum + item.lineTotal, 0);
  const estimatedSubtotal = items
    .filter((item) => classifyOrderLinePrice(item) === 'estimated')
    .reduce((sum, item) => sum + item.lineTotal, 0);
  return { hasPending, valuedSubtotal, estimatedSubtotal };
}

export type PublicOrderMoneySummary = {
  originalAmount: number;
  returnedAmount: number;
  netAmount: number;
  hasReturns: boolean;
  returnKind?: 'partial' | 'total';
  /** Devolución registrada en farmacia (puede no implicar reembolso monetario). */
  returnRegistered: boolean;
  /** Reembolso monetario marcado en el pedido (`payment_status = refunded`). */
  monetaryRefundDone: boolean;
};

/**
 * Importes públicos tras devoluciones.
 * Conserva el total histórico (`totalAmount`) como importe original.
 */
export function computePublicOrderMoneySummary(
  order: Pick<PublicOrderSnapshot, 'totalAmount' | 'paymentStatus' | 'returns'>
): PublicOrderMoneySummary {
  const returnedAmount = Math.max(0, Number(order.returns?.returnedAmount ?? 0));
  const hasReturns = Boolean(order.returns?.hasReturns) || returnedAmount > 0;
  const originalAmount = Number(order.totalAmount) || 0;
  const netAmount = Math.max(0, Math.round((originalAmount - returnedAmount) * 100) / 100);
  return {
    originalAmount,
    returnedAmount,
    netAmount,
    hasReturns,
    returnKind: order.returns?.kind,
    returnRegistered: hasReturns,
    monetaryRefundDone: isOrderRefunded(order.paymentStatus),
  };
}

/**
 * Decide si el sondeo automático debe ejecutarse ahora.
 * Sigue activo en pedidos entregados (devoluciones posteriores).
 * Solo exige pestaña visible; el enlace caducado lo corta el fetch.
 */
export function shouldPollOrder(opts: {
  visibilityState: string;
  orderStatus: string;
}): boolean {
  void opts.orderStatus;
  return opts.visibilityState === 'visible';
}

/**
 * Refresco con protección frente a solicitudes solapadas y conservación del
 * último estado válido ante errores de red o respuestas no ok.
 */
export function createOrderRefresher(opts: {
  fetcher: () => Promise<PublicOrderRefreshResult>;
  onSuccess: (order: PublicOrderSnapshot, at: Date) => void;
  onFailure?: (message: string) => void;
  now?: () => Date;
}): { refresh: () => Promise<void>; isInFlight: () => boolean } {
  let inFlight = false;
  const now = opts.now ?? (() => new Date());

  return {
    isInFlight: () => inFlight,
    async refresh() {
      if (inFlight) return;
      inFlight = true;
      try {
        const result = await opts.fetcher();
        if (result.ok) {
          opts.onSuccess(result.order, now());
        } else {
          opts.onFailure?.(result.error);
        }
      } catch {
        opts.onFailure?.('Sin conexión');
      } finally {
        inFlight = false;
      }
    },
  };
}

export function formatLastUpdated(date: Date): string {
  return new Intl.DateTimeFormat('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}
