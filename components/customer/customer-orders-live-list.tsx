'use client';

import * as React from 'react';
import Link from 'next/link';
import { Volume2, VolumeX } from 'lucide-react';

import { refreshCustomerOrdersAction } from '@/app/e/[publicId]/cuenta/pedidos/actions';
import {
  customerOrderListPresentation,
} from '@/lib/customer/order-display';
import type { CustomerOrderSummary } from '@/lib/customer/queries';
import {
  CUSTOMER_ORDERS_POLL_MS,
  CUSTOMER_ORDERS_SOUND_KEY,
  diffCustomerOrderAlerts,
  reconcileCustomerOrderAlerts,
  type CustomerOrderAlert,
} from '@/lib/customer/orders-live';
import {
  playNotificationChime,
  unlockNotificationAudio,
} from '@/lib/ui/notification-chime';
import { cn } from '@/lib/utils';

function formatDate(iso: string) {
  try {
    return new Intl.DateTimeFormat('es-ES', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function CustomerOrdersLiveList({
  publicId,
  pharmacyLabel,
  initialOrders,
  initialError,
  initialHasMore = false,
}: {
  publicId: string;
  pharmacyLabel: string | null;
  initialOrders: CustomerOrderSummary[];
  initialError: string | null;
  initialHasMore?: boolean;
}) {
  const [orders, setOrders] = React.useState(initialOrders);
  const [error, setError] = React.useState<string | null>(initialError);
  const [hasMore, setHasMore] = React.useState(initialHasMore);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [alerts, setAlerts] = React.useState<CustomerOrderAlert[]>([]);
  const [soundOn, setSoundOn] = React.useState(false);
  const [soundHint, setSoundHint] = React.useState<string | null>(null);
  const prevRef = React.useRef<CustomerOrderSummary[] | null>(null);
  const primedRef = React.useRef(false);
  const ordersLenRef = React.useRef(initialOrders.length);
  ordersLenRef.current = orders.length;

  React.useEffect(() => {
    try {
      setSoundOn(localStorage.getItem(CUSTOMER_ORDERS_SOUND_KEY(publicId)) === '1');
    } catch {
      setSoundOn(false);
    }
  }, [publicId]);

  const refresh = React.useCallback(async () => {
    if (
      typeof document !== 'undefined' &&
      document.visibilityState === 'hidden'
    ) {
      return;
    }
    const result = await refreshCustomerOrdersAction(publicId, {
      limit: Math.max(50, ordersLenRef.current || 50),
      offset: 0,
    });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    setHasMore(result.hasMore);
    const next = result.orders;
    if (primedRef.current) {
      const newAlerts = diffCustomerOrderAlerts({
        previous: prevRef.current,
        next,
      });
      setAlerts((prev) => {
        const seen = new Set(prev.map((a) => `${a.kind}:${a.orderId}`));
        const merged = [...prev];
        for (const a of newAlerts) {
          const key = `${a.kind}:${a.orderId}`;
          if (!seen.has(key)) {
            seen.add(key);
            merged.unshift(a);
          }
        }
        return reconcileCustomerOrderAlerts({
          alerts: merged.slice(0, 8),
          orders: next,
        });
      });
      if (newAlerts.length > 0 && soundOn) {
        const played = await playNotificationChime();
        if (!played) {
          setSoundHint(
            'Activa el sonido con «Probar» (bloqueo del navegador).'
          );
        }
      }
    } else {
      primedRef.current = true;
      setAlerts((prev) =>
        reconcileCustomerOrderAlerts({ alerts: prev, orders: next })
      );
    }
    prevRef.current = next;
    setOrders(next);
  }, [publicId, soundOn]);

  React.useEffect(() => {
    prevRef.current = initialOrders;
    primedRef.current = true;
    setHasMore(initialHasMore);
  }, [initialOrders, initialHasMore]);

  async function loadMore() {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const result = await refreshCustomerOrdersAction(publicId, {
        limit: 50,
        offset: orders.length,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOrders((prev) => {
        const seen = new Set(prev.map((o) => o.id));
        const merged = [...prev];
        for (const o of result.orders) {
          if (!seen.has(o.id)) {
            seen.add(o.id);
            merged.push(o);
          }
        }
        return merged;
      });
      setHasMore(result.hasMore);
    } finally {
      setLoadingMore(false);
    }
  }

  React.useEffect(() => {
    let cancelled = false;
    let timer: number | null = null;

    async function tick() {
      if (cancelled) return;
      await refresh();
    }

    function schedule() {
      if (timer) window.clearInterval(timer);
      timer = window.setInterval(() => void tick(), CUSTOMER_ORDERS_POLL_MS);
    }

    schedule();

    function onVisibility() {
      if (document.visibilityState === 'visible') {
        void tick();
        schedule();
      } else if (timer) {
        window.clearInterval(timer);
        timer = null;
      }
    }

    function onFocus() {
      void tick();
    }

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pageshow', onFocus);

    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pageshow', onFocus);
    };
  }, [refresh]);

  function setSoundPreference(next: boolean) {
    setSoundOn(next);
    try {
      localStorage.setItem(CUSTOMER_ORDERS_SOUND_KEY(publicId), next ? '1' : '0');
    } catch {
      /* ignore */
    }
  }

  async function onTestSound() {
    await unlockNotificationAudio();
    const ok = await playNotificationChime();
    if (ok) {
      setSoundPreference(true);
      setSoundHint('Sonido activado para cambios de pedido.');
    } else {
      setSoundHint('No se pudo reproducir el sonido.');
    }
  }

  function dismissAlert(alert: CustomerOrderAlert) {
    setAlerts((prev) =>
      prev.filter((a) => !(a.orderId === alert.orderId && a.kind === alert.kind))
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Solo aparecen pedidos vinculados a tu cuenta. Las solicitudes hechas
          como invitado (solo teléfono) no se asocian automáticamente al perfil.
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setSoundPreference(!soundOn)}
            className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-foreground"
          >
            {soundOn ? (
              <Volume2 className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <VolumeX className="h-3.5 w-3.5" aria-hidden />
            )}
            Sonido {soundOn ? 'on' : 'off'}
          </button>
          <button
            type="button"
            onClick={() => void onTestSound()}
            className="rounded-full border border-border bg-muted/50 px-2.5 py-1 text-[11px] font-medium text-foreground"
          >
            Probar
          </button>
        </div>
      </div>
      {soundHint ? (
        <p className="text-xs text-amber-800">{soundHint}</p>
      ) : null}

      {alerts.length > 0 ? (
        <ul className="space-y-2" aria-live="polite">
          {alerts.map((alert) => (
            <li
              key={`${alert.kind}:${alert.orderId}`}
              className={cn(
                'flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm shadow-soft',
                alert.kind === 'ready'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                  : 'border-amber-200 bg-amber-50 text-amber-950'
              )}
            >
              <div className="min-w-0">
                <p className="font-semibold">{alert.message}</p>
                {alert.pharmacyName ? (
                  <p className="text-xs opacity-80">{alert.pharmacyName}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismissAlert(alert)}
                className="shrink-0 text-xs font-medium underline-offset-2 hover:underline"
              >
                Cerrar
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {error ? (
        <p className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      ) : orders.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
          Aún no tienes pedidos vinculados a tu cuenta.
        </p>
      ) : (
        <ul className="space-y-3">
          {orders.map((o) => {
            const { statusLabel, amountLabel } = customerOrderListPresentation(o);
            const counts =
              o.productCount != null && o.unitCount != null
                ? `${o.productCount} ${o.productCount === 1 ? 'producto' : 'productos'} · ${o.unitCount} ${o.unitCount === 1 ? 'unidad' : 'unidades'}`
                : null;
            const highlightReady = o.status === 'ready';
            const highlightQuote = o.expressQuotePending === true;
            return (
              <li key={o.id}>
                <Link
                  href={`/e/${publicId}/cuenta/pedidos/${o.id}`}
                  className={cn(
                    'block min-w-0 rounded-2xl border bg-card p-4 shadow-soft transition hover:border-[#1ABBB3]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1ABBB3]',
                    highlightReady
                      ? 'border-emerald-300 ring-1 ring-emerald-200'
                      : highlightQuote
                        ? 'border-amber-300 ring-1 ring-amber-200'
                        : 'border-border'
                  )}
                >
                  <div className="flex items-start gap-3">
                    {o.pharmacyLogoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={o.pharmacyLogoUrl}
                        alt=""
                        width={40}
                        height={40}
                        className="h-10 w-10 shrink-0 rounded-xl bg-white object-contain ring-1 ring-slate-100"
                      />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">
                            {o.pharmacyName || pharmacyLabel || 'Farmacia'}
                          </p>
                          <p className="font-semibold text-foreground">
                            #{o.displayNumber}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {formatDate(o.createdAt)}
                          </p>
                        </div>
                        <span
                          className={cn(
                            'shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium',
                            highlightReady
                              ? 'bg-emerald-100 text-emerald-900'
                              : highlightQuote
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-muted text-foreground'
                          )}
                        >
                          {highlightQuote && o.status === 'request_pending'
                            ? 'Presupuesto por aceptar'
                            : statusLabel}
                        </span>
                      </div>
                      {counts ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {counts}
                        </p>
                      ) : null}
                      <p className="mt-1 text-sm text-muted-foreground">
                        {amountLabel}
                      </p>
                      <p className="mt-2 text-xs font-medium text-[#0B6F6A]">
                        Ver detalle →
                      </p>
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {hasMore ? (
        <button
          type="button"
          onClick={() => void loadMore()}
          disabled={loadingMore}
          className="w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-soft disabled:opacity-60"
        >
          {loadingMore ? 'Cargando…' : 'Ver pedidos anteriores'}
        </button>
      ) : null}
    </div>
  );
}
