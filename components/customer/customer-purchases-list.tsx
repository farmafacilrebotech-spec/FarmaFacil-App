'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { RotateCcw } from 'lucide-react';

import { refreshCustomerPurchasesAction } from '@/app/e/[publicId]/cuenta/pedidos/actions';
import { checkReorderProductAction } from '@/app/e/[publicId]/cuenta/compras/reorder-action';
import type {
  CustomerPurchaseLine,
  CustomerPurchasePharmacyOption,
} from '@/lib/customer/queries';
import {
  customerPaymentStatusLabel,
  purchaseReturnLabel,
} from '@/lib/customer/purchases';
import {
  detectForeignCartConflict,
  reorderBlockedMessage,
} from '@/lib/customer/reorder';
import { resolveProductIllustration } from '@/lib/catalog/product-illustration';
import {
  emptyPublicQrCart,
  parsePublicQrCart,
  PUBLIC_QR_CART_STORAGE_PREFIX,
  publicQrCartStorageKey,
  serializePublicQrCart,
  upsertPublicQrCartLine,
} from '@/lib/kiosk/public-catalog-cart-state';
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

function listOtherCartsWithLines(excludePublicId: string): string[] {
  if (typeof window === 'undefined') return [];
  const exclude = excludePublicId.trim().toLowerCase();
  const found: string[] = [];
  try {
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i);
      if (!key || !key.startsWith(PUBLIC_QR_CART_STORAGE_PREFIX)) continue;
      const publicId = key.slice(PUBLIC_QR_CART_STORAGE_PREFIX.length);
      if (!publicId || publicId === exclude) continue;
      const cart = parsePublicQrCart(sessionStorage.getItem(key), publicId);
      if (cart && cart.lines.length > 0) found.push(publicId);
    }
  } catch {
    /* ignore */
  }
  return found;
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
  const [period, setPeriod] = React.useState(initialPeriod || 'all');
  const [toast, setToast] = React.useState<{
    message: string;
    catalogHref: string;
  } | null>(null);
  const [busyItemId, setBusyItemId] = React.useState<string | null>(null);
  const [rowError, setRowError] = React.useState<string | null>(null);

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

  async function onReorder(row: CustomerPurchaseLine) {
    setRowError(null);
    setToast(null);
    if (!row.productId) {
      setRowError(reorderBlockedMessage('missing_product'));
      return;
    }
    if (!row.pharmacyPublicId) {
      setRowError(reorderBlockedMessage('missing_pharmacy'));
      return;
    }

    const others = listOtherCartsWithLines(row.pharmacyPublicId);
    if (
      detectForeignCartConflict({
        targetPublicId: row.pharmacyPublicId,
        otherCartsWithLines: others,
      })
    ) {
      setRowError(reorderBlockedMessage('cart_conflict'));
      return;
    }

    setBusyItemId(row.itemId);
    try {
      const checked = await checkReorderProductAction({
        contextPublicId: publicId,
        pharmacyPublicId: row.pharmacyPublicId,
        productId: row.productId,
      });
      if (!checked.ok) {
        setRowError(checked.message);
        return;
      }

      const key = publicQrCartStorageKey(checked.product.pharmacyPublicId);
      const prev =
        parsePublicQrCart(
          typeof window !== 'undefined' ? sessionStorage.getItem(key) : null,
          checked.product.pharmacyPublicId
        ) ?? emptyPublicQrCart(checked.product.pharmacyPublicId);
      const next = upsertPublicQrCartLine(prev, {
        productId: checked.product.id,
        name: checked.product.name,
        delta: 1,
      });
      sessionStorage.setItem(key, serializePublicQrCart(next));
      const catalogHref = `/e/${checked.product.pharmacyPublicId}/catalogo`;
      setToast({
        message: 'Producto añadido al carrito',
        catalogHref,
      });
    } finally {
      setBusyItemId(null);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Historial de compras entregadas y cobradas (o exentas). Precio y
        disponibilidad al volver a solicitar los confirma la farmacia.
      </p>

      {toast ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#1ABBB3]/35 bg-[#1ABBB3]/10 px-3.5 py-2.5 text-sm text-[#0B0B0B] dark:text-white">
          <span className="font-medium">{toast.message}</span>
          <Link
            href={toast.catalogHref}
            className="shrink-0 text-xs font-semibold text-[#0B6F6A] underline-offset-2 hover:underline dark:text-[#1ABBB3]"
          >
            Revisar carrito →
          </Link>
        </div>
      ) : null}
      {rowError ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
          {rowError}
        </p>
      ) : null}

      <form
        className="space-y-3 rounded-2xl border border-[#C5CCD3]/45 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.04]"
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch();
        }}
      >
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">
            Buscar producto o marca
          </span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Ej. Sesderma, crema…"
            className="w-full rounded-xl border border-[#C5CCD3]/60 bg-[#F7F9FA] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#1ABBB3] dark:border-white/10 dark:bg-black/20"
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-500">Farmacia</span>
            <select
              value={pharmacyId}
              onChange={(e) => setPharmacyId(e.target.value)}
              className="w-full rounded-xl border border-[#C5CCD3]/60 bg-[#F7F9FA] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#1ABBB3] dark:border-white/10 dark:bg-black/20"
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
            <span className="text-xs font-medium text-slate-500">Periodo</span>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="w-full rounded-xl border border-[#C5CCD3]/60 bg-[#F7F9FA] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#1ABBB3] dark:border-white/10 dark:bg-black/20"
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
        <p className="rounded-xl border border-dashed border-[#C5CCD3]/60 bg-white px-4 py-8 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-white/[0.04]">
          Aún no tienes compras registradas. Cuando un pedido se entregue y se
          cobre (o quede exento), aparecerá aquí.
        </p>
      ) : (
        <>
          <p className="text-xs text-slate-500">
            {total} {total === 1 ? 'compra' : 'compras'}
          </p>
          <ul className="space-y-3">
            {purchases.map((row) => {
              const returnLabel = purchaseReturnLabel(row.returnState);
              const illustration = resolveProductIllustration(
                {
                  name: row.productName,
                  category: row.category,
                  subcategory: row.subcategory,
                },
                null
              );
              const canReorder = Boolean(row.productId && row.pharmacyPublicId);
              return (
                <li
                  key={row.itemId}
                  className="rounded-2xl border border-[#C5CCD3]/45 bg-white p-3.5 shadow-sm dark:border-white/10 dark:bg-white/[0.04]"
                >
                  <div className="flex items-start gap-3">
                    <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[#F7F9FA] ring-1 ring-[#C5CCD3]/40 dark:bg-white/5">
                      <Image
                        src={illustration.src}
                        alt=""
                        fill
                        className="object-contain p-1.5"
                        sizes="56px"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-[#0B0B0B] dark:text-white">
                        {row.productName}
                      </p>
                      {row.brand ? (
                        <p className="text-xs text-slate-500">{row.brand}</p>
                      ) : null}
                      <p className="mt-1 text-xs text-slate-500">
                        {row.pharmacyName || 'Farmacia'} ·{' '}
                        {formatDate(row.purchasedAt)}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        <Link
                          href={`/e/${publicId}/cuenta/pedidos/${row.orderId}`}
                          className="font-medium text-[#0B6F6A] hover:underline dark:text-[#1ABBB3]"
                        >
                          Pedido #{row.displayNumber}
                        </Link>
                        {' · '}
                        {row.netQuantity}{' '}
                        {row.netQuantity === 1 ? 'ud.' : 'uds.'}
                        {row.returnedQuantity > 0
                          ? ` · ${row.returnedQuantity} dev.`
                          : ''}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#0B0B0B] dark:text-white">
                          {formatMoney(row.netAmount, row.currency)}
                        </span>
                        <span className="rounded-full bg-[#F7F9FA] px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-white/10 dark:text-slate-300">
                          {customerPaymentStatusLabel(row.paymentStatus)}
                        </span>
                        {returnLabel ? (
                          <span className="text-[11px] font-medium text-amber-800 dark:text-amber-200">
                            {returnLabel}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!canReorder || busyItemId === row.itemId}
                    onClick={() => void onReorder(row)}
                    className={cn(
                      'mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#1ABBB3]/40 bg-[#1ABBB3]/10 px-3 py-2 text-sm font-semibold text-[#0B6F6A] transition hover:bg-[#1ABBB3]/18 disabled:opacity-50 dark:text-[#1ABBB3]'
                    )}
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden />
                    {busyItemId === row.itemId
                      ? 'Añadiendo…'
                      : 'Volver a solicitar'}
                  </button>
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
          className="w-full rounded-2xl border border-[#C5CCD3]/50 bg-white px-4 py-3 text-sm font-medium disabled:opacity-60 dark:border-white/10 dark:bg-white/[0.04]"
        >
          {loadingMore ? 'Cargando…' : 'Ver más compras'}
        </button>
      ) : null}
    </div>
  );
}
