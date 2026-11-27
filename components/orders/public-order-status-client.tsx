'use client';

import * as React from 'react';

import { refreshPublicOrderAction } from '@/app/o/[token]/actions';
import {
  PRICE_COPY,
  formatOrderLinePriceLabel,
  isOrderLinePricePending,
} from '@/lib/catalog/price-display';
import {
  PUBLIC_ORDER_POLL_INTERVAL_MS,
  computePublicOrderTotals,
  createOrderRefresher,
  formatLastUpdated,
  getOrderProgressSteps,
  isOrderPaid,
  isTerminalOrderStatus,
  orderStatusLabel,
  shouldPollOrder,
  type PublicOrderSnapshot,
} from '@/lib/orders/public-order-view';
import { cn } from '@/lib/utils';

function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: currency || 'EUR',
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} €`;
  }
}

function statusTone(status: string): string {
  switch (status) {
    case 'ready':
      return 'border-[#1ABBB3] bg-[#1ABBB3]/10 text-[#0B6F6A]';
    case 'delivered':
      return 'border-slate-200 bg-slate-50 text-slate-700';
    case 'cancelled':
      return 'border-red-200 bg-red-50 text-red-800';
    case 'pending_payment':
      return 'border-amber-200 bg-amber-50 text-amber-950';
    default:
      return 'border-[#1ABBB3]/40 bg-[#1ABBB3]/5 text-[#0B0B0B]';
  }
}

export function PublicOrderStatusClient({
  token,
  initialOrder,
}: {
  token: string;
  initialOrder: PublicOrderSnapshot;
}) {
  const [order, setOrder] = React.useState<PublicOrderSnapshot>(initialOrder);
  const [lastUpdated, setLastUpdated] = React.useState<Date | null>(null);
  const [stale, setStale] = React.useState(false);

  const refresherRef = React.useRef<ReturnType<
    typeof createOrderRefresher
  > | null>(null);
  if (refresherRef.current === null) {
    refresherRef.current = createOrderRefresher({
      fetcher: () => refreshPublicOrderAction(token),
      onSuccess: (next, at) => {
        setOrder(next);
        setLastUpdated(at);
        setStale(false);
      },
      // Se conserva el último estado válido; solo se avisa de forma discreta.
      onFailure: () => setStale(true),
    });
  }

  const orderStatus = order.orderStatus;

  React.useEffect(() => {
    // El snapshot SSR es reciente: marca la hora al montar (evita mismatch de hidratación).
    setLastUpdated((prev) => prev ?? new Date());
  }, []);

  React.useEffect(() => {
    if (isTerminalOrderStatus(orderStatus)) return;
    const refresher = refresherRef.current;
    if (!refresher) return;

    let timer: ReturnType<typeof setInterval> | null = null;
    const canPoll = () =>
      shouldPollOrder({
        visibilityState: document.visibilityState,
        orderStatus,
      });

    const stop = () => {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    };
    const start = () => {
      if (timer !== null) return;
      timer = setInterval(() => {
        if (canPoll()) void refresher.refresh();
      }, PUBLIC_ORDER_POLL_INTERVAL_MS);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refresher.refresh();
        start();
      } else {
        stop();
      }
    };
    const onFocus = () => {
      if (canPoll()) void refresher.refresh();
    };

    if (document.visibilityState === 'visible') start();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
    };
  }, [orderStatus]);

  const { hasPending, valuedSubtotal } = computePublicOrderTotals(order.items);
  const steps = getOrderProgressSteps(orderStatus);
  const paid = isOrderPaid(order.paymentStatus);
  const unpaid = order.paymentStatus === 'unpaid';

  return (
    <div className="mx-auto w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
      <p className="text-center text-sm font-medium text-[#1ABBB3]">
        {order.pharmacyName}
      </p>
      <h1 className="mt-1 text-center text-2xl font-bold text-[#0B0B0B]">
        Pedido {order.displayNumber}
      </h1>

      <div
        role="status"
        aria-live="polite"
        className={cn(
          'mt-4 rounded-2xl border-2 px-4 py-4 text-center text-xl font-bold leading-snug sm:text-2xl',
          statusTone(orderStatus)
        )}
      >
        {orderStatusLabel(orderStatus)}
      </div>

      {steps ? (
        <ol
          aria-label="Progreso del pedido"
          className="mt-4 grid grid-cols-3 gap-2"
        >
          {steps.map((step, idx) => (
            <li
              key={step.key}
              aria-current={step.state === 'current' ? 'step' : undefined}
              className="flex flex-col items-center gap-1.5 text-center"
            >
              <span
                className={cn(
                  'flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold',
                  step.state === 'done' &&
                    'border-[#1ABBB3] bg-[#1ABBB3] text-white',
                  step.state === 'current' &&
                    'border-[#1ABBB3] bg-white text-[#1ABBB3]',
                  step.state === 'upcoming' &&
                    'border-slate-200 bg-white text-slate-400'
                )}
              >
                {step.state === 'done' ? '✓' : idx + 1}
              </span>
              <span
                className={cn(
                  'text-xs leading-tight',
                  step.state === 'upcoming'
                    ? 'text-slate-400'
                    : 'font-semibold text-[#0B0B0B]'
                )}
              >
                {step.label}
              </span>
            </li>
          ))}
        </ol>
      ) : null}

      <ul className="mt-6 divide-y divide-dashed divide-slate-200 border-t border-dashed border-slate-200">
        {order.items.map((item, idx) => {
          const pending = isOrderLinePricePending(item);
          return (
            <li key={`${item.productName}-${idx}`} className="py-3">
              <p className="w-full break-words text-base font-medium text-[#0B0B0B]">
                {item.quantity}× {item.productName}
              </p>
              <p
                className={cn(
                  'mt-0.5 text-sm',
                  pending
                    ? 'font-medium text-amber-800'
                    : 'font-semibold text-slate-800'
                )}
              >
                {pending || item.unitPrice === 0
                  ? formatOrderLinePriceLabel(item)
                  : formatMoney(item.unitPrice, order.currency)}
              </p>
            </li>
          );
        })}
      </ul>

      <div className="border-t border-dashed border-slate-200 pt-4">
        {hasPending ? (
          <>
            <div className="flex justify-between gap-3 text-base font-semibold">
              <span>{PRICE_COPY.valuedSubtotal}</span>
              <span className="shrink-0">
                {formatMoney(valuedSubtotal, order.currency)}
              </span>
            </div>
            <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-center text-sm text-amber-900">
              {PRICE_COPY.definitivePending}
            </p>
          </>
        ) : (
          <div className="flex justify-between gap-3 text-xl font-bold">
            <span>Total</span>
            <span className="shrink-0">
              {formatMoney(order.totalAmount, order.currency)}
            </span>
          </div>
        )}
      </div>

      {paid ? (
        <p className="mt-5 rounded-2xl bg-emerald-50 px-4 py-3 text-center text-base font-semibold text-emerald-900">
          Pagado
        </p>
      ) : unpaid && orderStatus !== 'pending_payment' && orderStatus !== 'cancelled' ? (
        <p className="mt-5 rounded-2xl bg-amber-50 px-4 py-3 text-center text-base font-semibold text-amber-950">
          Pago pendiente en mostrador
        </p>
      ) : null}

      <p
        className="mt-5 text-center text-xs text-slate-400"
        aria-live="off"
      >
        {lastUpdated ? (
          <>
            Actualizado a las {formatLastUpdated(lastUpdated)}
            {stale ? ' · sin conexión, mostrando último estado' : ''}
          </>
        ) : (
          '\u00A0'
        )}
      </p>
      <p className="mt-2 text-center text-sm text-slate-500">
        Tu farmacia, más cerca de tus clientes
      </p>
    </div>
  );
}
