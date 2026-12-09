'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

import { refreshCustomerPurchasesAction } from '@/app/e/[publicId]/cuenta/pedidos/actions';
import type {
  CustomerPurchaseLine,
  CustomerPurchasePharmacyOption,
} from '@/lib/customer/queries';
import {
  customerPaymentStatusLabel,
  purchaseReturnLabel,
} from '@/lib/customer/purchases';
import { cn } from '@/lib/utils';

function formatDate(iso: string) {
  try {
    return new Intl.DateTimeFormat('es-ES', {
      dateStyle: 'medium',
      timeZone: 'Europe/Madrid',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatMoney(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: currency || 'EUR',
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} €`;
  }
}

function periodToRange(period: string): {
  from: string | null;
  to: string | null;
} {
  const now = new Date();
  if (period === '30d') {
    const from = new Date(now);
    from.setDate(from.getDate() - 30);
    return { from: from.toISOString(), to: null };
  }
  if (period === '90d') {
    const from = new Date(now);
    from.setDate(from.getDate() - 90);
    return { from: from.toISOString(), to: null };
  }
  if (period === 'year') {
    const from = new Date(now.getFullYear(), 0, 1);
    return { from: from.toISOString(), to: null };
  }
  return { from: null, to: null };
}

export function CustomerPurchasesList({
  publicId,
  initialPurchases,
  initialPharmacies,
  initialTotal,
  initialHasMore,
  initialError,
  initialQ,
  initialPharmacyId,
  initialPeriod,
}: {
  publicId: string;
  initialPurchases: CustomerPurchaseLine[];
  initialPharmacies: CustomerPurchasePharmacyOption[];
  initialTotal: number;
  initialHasMore: boolean;
  initialError: string | null;
  initialQ: string;
  initialPharmacyId: string;
  initialPeriod: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [purchases, setPurchases] = React.useState(initialPurchases);
  const [pharmacies] = React.useState(initialPharmacies);
  const [total, setTotal] = React.useState(initialTotal);
  const [hasMore, setHasMore] = React.useState(initialHasMore);
  const [error, setError] = React.useState(initialError);
  const [loading, setLoading] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [q, setQ] = React.useState(initialQ);
  const [pharmacyId, setPharmacyId] = React.useState(initialPharmacyId);
  const [period, setPeriod] = React.useState(initialPeriod);

  function syncUrl(next: {
    q: string;
    pharmacyId: string;
    period: string;
  }) {
    const params = new URLSearchParams(searchParams?.toString() ?? '');
    if (next.q.trim()) params.set('q', next.q.trim());
    else params.delete('q');
    if (next.pharmacyId) params.set('pharmacy', next.pharmacyId);
    else params.delete('pharmacy');
    if (next.period && next.period !== 'all') params.set('period', next.period);
    else params.delete('period');
    const qs = params.toString();
    router.replace(
      qs
        ? `/e/${publicId}/cuenta/compras?${qs}`
        : `/e/${publicId}/cuenta/compras`
    );
  }

  async function runSearch(opts?: {
    q?: string;
    pharmacyId?: string;
    period?: string;
    append?: boolean;
  }) {
    const nextQ = opts?.q ?? q;
    const nextPharmacy = opts?.pharmacyId ?? pharmacyId;
    const nextPeriod = opts?.period ?? period;
    const range = periodToRange(nextPeriod);
    const append = opts?.append === true;
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const result = await refreshCustomerPurchasesAction(publicId, {
        limit: 50,
        offset: append ? purchases.length : 0,
        q: nextQ.trim() || null,
        pharmacyId: nextPharmacy || null,
        from: range.from,
        to: range.to,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setTotal(result.total);
      setHasMore(result.hasMore);
      if (append) {
        setPurchases((prev) => {
          const seen = new Set(prev.map((p) => p.itemId));
          const merged = [...prev];
          for (const row of result.purchases) {
            if (!seen.has(row.itemId)) {
              seen.add(row.itemId);
              merged.push(row);
            }
          }
          return merged;
        });
      } else {
        setPurchases(result.purchases);
      }
      if (!append) {
        syncUrl({
          q: nextQ,
          pharmacyId: nextPharmacy,
          period: nextPeriod,
        });
      }
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Compras entregadas y cobradas (o exentas) en todas tus farmacias
        FarmaFácil. Las solicitudes pendientes o canceladas no aparecen aquí.
      </p>

      <form
        className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-soft"
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch();
        }}
      >
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted-foreground">
            Buscar producto o marca
          </span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Ej. Sesderma, crema…"
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-[#1ABBB3]"
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-foreground">
              Farmacia
            </span>
            <select
              value={pharmacyId}
              onChange={(e) => setPharmacyId(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-[#1ABBB3]"
            >
              <option value="">Todas</option>
              {pharmacies.map((p) => (
                <option key={p.pharmacyId} value={p.pharmacyId}>
                  {p.pharmacyName}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-foreground">
              Periodo
            </span>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-[#1ABBB3]"
            >
              <option value="all">Todo</option>
              <option value="30d">Últimos 30 días</option>
              <option value="90d">Últimos 90 días</option>
              <option value="year">Este año</option>
            </select>
          </label>
        </div>
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-[#1ABBB3] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          {loading ? 'Buscando…' : 'Aplicar filtros'}
        </button>
      </form>

      {error ? (
        <p className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      ) : purchases.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
          Aún no tienes compras registradas. Cuando un pedido se entregue y se
          cobre (o quede exento), aparecerá aquí.
        </p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            {total} {total === 1 ? 'compra' : 'compras'}
          </p>
          <ul className="space-y-3">
            {purchases.map((row) => {
              const returnLabel = purchaseReturnLabel(row.returnState);
              return (
                <li key={row.itemId}>
                  <Link
                    href={`/e/${publicId}/cuenta/pedidos/${row.orderId}`}
                    className={cn(
                      'block rounded-2xl border border-border bg-card p-4 shadow-soft transition hover:border-[#1ABBB3]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1ABBB3]'
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground">
                          {row.productName}
                        </p>
                        {row.brand ? (
                          <p className="text-xs text-muted-foreground">
                            {row.brand}
                          </p>
                        ) : null}
                        <p className="mt-1 text-xs text-muted-foreground">
                          {row.pharmacyName || 'Farmacia'} ·{' '}
                          {formatDate(row.purchasedAt)} · #{row.displayNumber}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {row.netQuantity}{' '}
                          {row.netQuantity === 1 ? 'ud.' : 'uds.'}
                          {row.returnedQuantity > 0
                            ? ` · ${row.returnedQuantity} dev.`
                            : ''}{' '}
                          · {customerPaymentStatusLabel(row.paymentStatus)}
                        </p>
                        {returnLabel ? (
                          <p className="mt-1 text-xs font-medium text-amber-800">
                            {returnLabel}
                          </p>
                        ) : null}
                      </div>
                      <p className="shrink-0 text-sm font-semibold text-foreground">
                        {formatMoney(row.netAmount, row.currency)}
                      </p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {hasMore ? (
        <button
          type="button"
          onClick={() => void runSearch({ append: true })}
          disabled={loadingMore}
          className="w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-soft disabled:opacity-60"
        >
          {loadingMore ? 'Cargando…' : 'Ver más compras'}
        </button>
      ) : null}
    </div>
  );
}
