'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Check,
  Copy,
  Minus,
  Plus,
  Share2,
  ShoppingBag,
  X,
} from 'lucide-react';

import {
  searchPublicCatalogAction,
  submitPublicCatalogRequestAction,
} from '@/app/e/[publicId]/catalogo/actions';
import { PharmacyLogo } from '@/components/brand';
import type { PublicCatalogItem } from '@/lib/kiosk/public-catalog';
import type { PharmacyCatalogMode } from '@/lib/catalog/catalog-mode';
import { sanitizePublicCatalogNote } from '@/lib/kiosk/public-catalog-note';
import {
  emptyPublicQrCart,
  filterPublicCatalogItems,
  mergePublicCatalogItems,
  parsePublicQrCart,
  publicQrCartStorageKey,
  publicQrCartUnitCount,
  serializePublicQrCart,
  upsertPublicQrCartLine,
  type PublicQrCartState,
} from '@/lib/kiosk/public-catalog-cart-state';
import { normalizeSpanishPhone } from '@/lib/kiosk/public-catalog-request-validation';
import type {
  PublicQrCheckoutIdentityMode,
  PublicQrCheckoutPrefill,
} from '@/lib/kiosk/public-qr-customer-link';
import {
  listPublicCatalogCategoryChips,
  resolveMasterCategoryIcon,
} from '@/lib/catalog/category-icons';
import { resolveCatalogCategoryIcon } from '@/lib/catalog/taxonomy';
import { resolveProductIllustration } from '@/lib/catalog/product-illustration';
import { customerOrderStatusLabel } from '@/lib/customer/order-display';
import {
  MOBILE_SEARCH_HELP_BODY,
  MOBILE_SEARCH_HELP_TITLE,
  SEARCH_EMPTY_RETRY,
} from '@/lib/search/empty-copy';

function detectOriginSurface(): 'qr_catalog' | 'customer_app' | 'other' {
  if (typeof window === 'undefined') return 'qr_catalog';
  try {
    if (window.matchMedia('(display-mode: standalone)').matches) {
      return 'customer_app';
    }
  } catch {
    /* ignore */
  }
  return 'qr_catalog';
}

function detectDeviceClass(): 'mobile' | 'desktop' | 'other' | 'unknown' {
  if (typeof window === 'undefined') return 'unknown';
  const ua = navigator.userAgent || '';
  if (/Mobi|Android|iPhone|iPad|iPod/i.test(ua)) return 'mobile';
  if (/Windows|Macintosh|Linux/i.test(ua)) return 'desktop';
  return 'other';
}

type Props = {
  publicId: string;
  pharmacyName: string;
  pharmacyLogoUrl?: string | null;
  catalogMode: PharmacyCatalogMode;
  note: string | null;
  items: PublicCatalogItem[];
  /** ¿Hay más productos tras la primera página de exploración? */
  initialHasMore?: boolean;
  /** Offset crudo para «Más resultados» (exploración). */
  initialNextOffset?: number;
  initialQuery?: string;
  /**
   * Sesión customer|both: datos disponibles tras «Usar mis datos».
   * No se muestran PII hasta esa elección.
   */
  authenticatedPrefill?: PublicQrCheckoutPrefill | null;
  /**
   * Cuando el catálogo usa la barra inferior del área cliente,
   * el acceso al carrito se eleva para no solapar la navegación.
   */
  elevateCartAboveBottomNav?: boolean;
};

function availabilityLabel(status: string): string {
  if (status === 'confirm_with_pharmacy') {
    return 'Precio y disponibilidad a confirmar por tu farmacia';
  }
  if (status === 'unavailable') return 'No disponible';
  return 'Precio y disponibilidad a confirmar por tu farmacia';
}

export function PublicCatalogRequestClient({
  publicId,
  pharmacyName,
  pharmacyLogoUrl = null,
  catalogMode,
  note,
  items,
  initialHasMore = false,
  initialNextOffset,
  initialQuery = '',
  authenticatedPrefill = null,
  elevateCartAboveBottomNav = false,
}: Props) {
  const isAuthenticatedCustomer = Boolean(authenticatedPrefill);
  const visibleNote = sanitizePublicCatalogNote(note);
  const cartBarBottomStyle = elevateCartAboveBottomNav
    ? {
        bottom: 'calc(3.75rem + env(safe-area-inset-bottom))',
        paddingBottom: '0.75rem',
      }
    : {
        bottom: 0,
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
      };
  const listPadClass = elevateCartAboveBottomNav ? 'pb-36' : 'pb-28';
  const [cart, setCart] = React.useState<PublicQrCartState>(() =>
    emptyPublicQrCart(publicId)
  );
  const [hydrated, setHydrated] = React.useState(false);
  const [query, setQuery] = React.useState(initialQuery);
  // Exploración (primera página + «Más resultados») y búsqueda en servidor.
  // El carrito vive aparte: cambiar de lista nunca lo toca ni lo remonta.
  const [browseItems, setBrowseItems] =
    React.useState<PublicCatalogItem[]>(items);
  const [browseHasMore, setBrowseHasMore] = React.useState(initialHasMore);
  const [browseNextOffset, setBrowseNextOffset] = React.useState(
    initialNextOffset ?? items.length
  );
  const [searchItems, setSearchItems] =
    React.useState<PublicCatalogItem[]>([]);
  const [searchHasMore, setSearchHasMore] = React.useState(false);
  const [searchNextOffset, setSearchNextOffset] = React.useState(0);
  const [searchedQuery, setSearchedQuery] = React.useState('');
  const [searching, setSearching] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [searchError, setSearchError] = React.useState<string | null>(null);
  const searchSeqRef = React.useRef(0);
  /** Productos vistos (browse + búsqueda) para resolver líneas del carrito. */
  const knownItemsRef = React.useRef<Map<string, PublicCatalogItem>>(
    new Map(items.map((i) => [i.id, i]))
  );
  const [categoryFilter, setCategoryFilter] = React.useState<string | null>(
    null
  );
  const [panelOpen, setPanelOpen] = React.useState(false);
  /** Con sesión: empezar en choose (sin PII). Sin sesión: guest implícito. */
  const [identityMode, setIdentityMode] =
    React.useState<PublicQrCheckoutIdentityMode | null>(() =>
      authenticatedPrefill ? 'choose' : null
    );
  const [name, setName] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [noteText, setNoteText] = React.useState('');
  const [privacy, setPrivacy] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [detailItem, setDetailItem] = React.useState<PublicCatalogItem | null>(
    null
  );
  const [confirmation, setConfirmation] = React.useState<{
    displayNumber: string;
    pharmacyName: string;
    linkedToCustomer: boolean;
    trackingUrl: string | null;
    orderStatus: string;
    pricingPending: boolean;
    totalAmount: number;
    currency: string;
    lines: Array<{ name: string; quantity: number }>;
  } | null>(null);
  const [copied, setCopied] = React.useState(false);
  const requestIdRef = React.useRef<string | null>(null);

  const showContactForm =
    !isAuthenticatedCustomer ||
    identityMode === 'account' ||
    identityMode === 'guest';
  const linkToCustomer = identityMode === 'account';

  function chooseAccountIdentity() {
    if (!authenticatedPrefill) return;
    setIdentityMode('account');
    setName(authenticatedPrefill.displayName);
    setPhone(authenticatedPrefill.phone);
    setPrivacy(Boolean(authenticatedPrefill.privacyAlreadyAccepted));
    setError(null);
  }

  function chooseGuestIdentity() {
    setIdentityMode('guest');
    setName('');
    setPhone('');
    setPrivacy(false);
    setError(null);
  }

  function resetIdentityChoice() {
    setIdentityMode('choose');
    setName('');
    setPhone('');
    setPrivacy(false);
    setError(null);
  }

  React.useEffect(() => {
    const key = publicQrCartStorageKey(publicId);
    try {
      const restored = parsePublicQrCart(
        window.sessionStorage.getItem(key),
        publicId
      );
      if (restored) setCart(restored);
      else setCart(emptyPublicQrCart(publicId));
    } catch {
      setCart(emptyPublicQrCart(publicId));
    }
    setHydrated(true);
  }, [publicId]);

  React.useEffect(() => {
    if (!hydrated) return;
    // Tras envío exitoso no rehidratar ni reescribir el carrito antiguo.
    if (confirmation) return;
    try {
      const key = publicQrCartStorageKey(publicId);
      if (cart.lines.length === 0) {
        window.sessionStorage.setItem(key, serializePublicQrCart(cart));
        return;
      }
      window.sessionStorage.setItem(key, serializePublicQrCart(cart));
    } catch {
      /* sessionStorage no disponible */
    }
  }, [cart, hydrated, publicId, confirmation]);

  const trimmedQuery = query.trim();
  const searchActive = trimmedQuery.length >= 2;

  React.useEffect(() => {
    if (!searchActive) {
      // Invalida respuestas en vuelo y vuelve a la exploración.
      searchSeqRef.current += 1;
      setSearching(false);
      setSearchError(null);
      setSearchItems([]);
      setSearchHasMore(false);
      setSearchedQuery('');
      return;
    }
    const seq = ++searchSeqRef.current;
    setSearching(true);
    setSearchError(null);
    const timer = window.setTimeout(async () => {
      try {
        const result = await searchPublicCatalogAction(publicId, {
          q: trimmedQuery,
        });
        if (seq !== searchSeqRef.current) return; // respuesta obsoleta
        if (!result.ok) {
          setSearchError(result.message);
          setSearchItems([]);
          setSearchHasMore(false);
        } else {
          for (const it of result.items) knownItemsRef.current.set(it.id, it);
          setSearchItems(result.items);
          setSearchHasMore(result.hasMore);
          setSearchNextOffset(result.nextOffset);
          setSearchedQuery(trimmedQuery);
        }
      } catch {
        if (seq !== searchSeqRef.current) return;
        setSearchError('No se ha podido buscar. Inténtalo de nuevo.');
      } finally {
        if (seq === searchSeqRef.current) setSearching(false);
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [publicId, searchActive, trimmedQuery]);

  async function loadMore() {
    if (loadingMore || searching) return;
    const inSearch = searchActive && searchedQuery === trimmedQuery;
    setLoadingMore(true);
    setSearchError(null);
    const seq = searchSeqRef.current;
    try {
      const result = await searchPublicCatalogAction(publicId, {
        q: inSearch ? trimmedQuery : undefined,
        offset: inSearch ? searchNextOffset : browseNextOffset,
      });
      if (seq !== searchSeqRef.current) return;
      if (!result.ok) {
        setSearchError(result.message);
        return;
      }
      for (const it of result.items) knownItemsRef.current.set(it.id, it);
      if (inSearch) {
        setSearchItems((prev) => mergePublicCatalogItems(prev, result.items));
        setSearchHasMore(result.hasMore);
        setSearchNextOffset(result.nextOffset);
      } else {
        setBrowseItems((prev) => mergePublicCatalogItems(prev, result.items));
        setBrowseHasMore(result.hasMore);
        setBrowseNextOffset(result.nextOffset);
      }
    } catch {
      setSearchError('No se han podido cargar más resultados.');
    } finally {
      setLoadingMore(false);
    }
  }

  function resetCheckoutForm() {
    setName('');
    setPhone('');
    setNoteText('');
    setPrivacy(false);
    setError(null);
    setIdentityMode(isAuthenticatedCustomer ? 'choose' : null);
    requestIdRef.current = null;
  }

  function clearCartPersistently() {
    const empty = emptyPublicQrCart(publicId);
    setCart(empty);
    try {
      const key = publicQrCartStorageKey(publicId);
      window.sessionStorage.setItem(key, serializePublicQrCart(empty));
    } catch {
      /* ignore */
    }
  }

  // Con búsqueda activa y resultados del servidor se muestran estos; mientras
  // llegan, filtro local instantáneo sobre lo ya cargado (incluye marca como fallback).
  const serverSearchReady = searchActive && searchedQuery === trimmedQuery;
  const listItems = serverSearchReady
    ? searchItems
    : searchActive
      ? filterPublicCatalogItems(browseItems, { query: trimmedQuery })
      : browseItems;

  const categories = React.useMemo(
    () => listPublicCatalogCategoryChips(listItems),
    [listItems]
  );

  const visibleItems = React.useMemo(
    () =>
      filterPublicCatalogItems(listItems, {
        // El servidor ya filtró por texto; evita doble filtro que oculte marca.
        query: serverSearchReady ? '' : searchActive ? '' : query,
        category: categoryFilter,
      }),
    [listItems, query, categoryFilter, serverSearchReady, searchActive]
  );
  const canLoadMore = serverSearchReady ? searchHasMore : !searchActive && browseHasMore;

  const totalUnits = publicQrCartUnitCount(cart);

  function upsertLine(item: PublicCatalogItem, delta: number) {
    if (!item.requestable || item.availabilityStatus === 'unavailable') return;
    setError(null);
    setCart((prev) =>
      upsertPublicQrCartLine(prev, {
        productId: item.id,
        name: item.name,
        delta,
      })
    );
  }

  function qtyOf(productId: string): number {
    return cart.lines.find((l) => l.productId === productId)?.quantity ?? 0;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || cart.lines.length === 0) return;
    setBusy(true);
    setError(null);

    if (!normalizeSpanishPhone(phone)) {
      setBusy(false);
      setError(
        'Indica un teléfono español válido (9 dígitos, o con prefijo +34 / 0034).'
      );
      return;
    }

    if (!requestIdRef.current) {
      requestIdRef.current =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `pub-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }

    const linesSnapshot = cart.lines.map((l) => ({
      name: l.name,
      quantity: l.quantity,
    }));

    const result = await submitPublicCatalogRequestAction({
      publicId,
      clientRequestId: requestIdRef.current,
      lines: cart.lines.map((l) => ({
        productId: l.productId,
        quantity: l.quantity,
        name: l.name,
      })),
      customerName: name,
      customerPhone: phone,
      privacyAccepted: privacy,
      customerNote: noteText.trim() || undefined,
      linkToCustomer,
      originSurface: detectOriginSurface(),
      originDeviceClass: detectDeviceClass(),
    });

    setBusy(false);

    if (!result.ok) {
      setError(result.message);
      return;
    }

    setConfirmation({
      displayNumber: result.displayNumber,
      pharmacyName: result.pharmacyName || pharmacyName,
      linkedToCustomer: result.linkedToCustomer,
      trackingUrl: result.trackingUrl,
      orderStatus: result.orderStatus,
      pricingPending: result.pricingPending,
      totalAmount: result.totalAmount,
      currency: result.currency,
      lines: linesSnapshot,
    });
    setCopied(false);
    clearCartPersistently();
    resetCheckoutForm();
    setPanelOpen(false);
  }

  if (confirmation) {
    const statusLabel = customerOrderStatusLabel(confirmation.orderStatus);
    const amountLabel = confirmation.pricingPending
      ? 'Importe pendiente de valoración por la farmacia'
      : new Intl.NumberFormat('es-ES', {
          style: 'currency',
          currency: confirmation.currency || 'EUR',
        }).format(confirmation.totalAmount);

    const copyTrackingLink = async () => {
      if (!confirmation.trackingUrl) return;
      try {
        await navigator.clipboard.writeText(confirmation.trackingUrl);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2500);
      } catch {
        setError('No se ha podido copiar el enlace. Cópialo manualmente.');
      }
    };

    const shareTrackingLink = async () => {
      if (!confirmation.trackingUrl) return;
      if (typeof navigator.share === 'function') {
        try {
          await navigator.share({
            title: `Pedido #${confirmation.displayNumber}`,
            text: `Seguimiento del pedido #${confirmation.displayNumber} en ${confirmation.pharmacyName}`,
            url: confirmation.trackingUrl,
          });
          return;
        } catch {
          /* usuario cancela o no disponible → copiar */
        }
      }
      await copyTrackingLink();
    };

    return (
      <div className="mx-auto max-w-lg space-y-4 rounded-3xl border border-emerald-100 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <PharmacyLogo
            name={confirmation.pharmacyName}
            logoUrl={pharmacyLogoUrl}
            logoColor="#2EC4C7"
            size={56}
            rounded="xl"
          />
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-emerald-700">
              Solicitud enviada
            </p>
            <h2 className="mt-1 text-2xl font-semibold text-slate-900">
              Pedido #{confirmation.displayNumber}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {confirmation.pharmacyName}
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-slate-50 px-4 py-3 text-left text-sm text-slate-700">
          <p>
            <span className="font-medium text-slate-900">Estado:</span>{' '}
            {statusLabel}
          </p>
          <p className="mt-1">
            <span className="font-medium text-slate-900">Importe:</span>{' '}
            {amountLabel}
          </p>
        </div>

        {confirmation.lines.length > 0 ? (
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-100 text-left text-sm">
            {confirmation.lines.map((line, idx) => (
              <li
                key={`${line.name}-${idx}`}
                className="flex items-center justify-between gap-3 px-4 py-2.5"
              >
                <span className="min-w-0 truncate text-slate-800">
                  {line.name}
                </span>
                <span className="shrink-0 tabular-nums text-slate-500">
                  ×{line.quantity}
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        {confirmation.trackingUrl ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">
              Conserva el enlace de seguimiento para consultar el estado más
              adelante, incluso si cierras el navegador. No hace falta
              registrarse.
            </p>
            <a
              href={confirmation.trackingUrl}
              className="flex w-full items-center justify-center rounded-2xl bg-[#2EC4C7] px-6 py-3.5 text-base font-semibold text-white"
            >
              Consultar mi pedido
            </a>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => void copyTrackingLink()}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800"
              >
                {copied ? (
                  <Check className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {copied ? 'Enlace copiado' : 'Copiar enlace de seguimiento'}
              </button>
              <button
                type="button"
                onClick={() => void shareTrackingLink()}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800"
              >
                <Share2 className="h-4 w-4" />
                Compartir / guardar
              </button>
            </div>
            <p className="break-all rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
              {confirmation.trackingUrl}
            </p>
          </div>
        ) : (
          <p className="text-sm text-amber-800">
            El pedido se ha registrado, pero el enlace de seguimiento no está
            disponible ahora. Conserva la referencia #
            {confirmation.displayNumber} y pregunta en el mostrador si lo
            necesitas.
          </p>
        )}

        {confirmation.linkedToCustomer ? (
          <p className="text-sm text-emerald-800">
            Pedido vinculado a tu cuenta.{' '}
            <Link
              href={`/e/${publicId}/cuenta/pedidos`}
              className="font-medium underline"
            >
              Ver Mis pedidos
            </Link>
            .
          </p>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-3 text-sm text-slate-600">
            <p>
              ¿Quieres guardar este pedido en tu cuenta? Es voluntario.
            </p>
            <Link
              href={`/e/${publicId}/cuenta/entrar?next=${encodeURIComponent(`/e/${publicId}/cuenta/pedidos`)}`}
              className="mt-2 inline-flex font-semibold text-[#0F7A7E] underline"
            >
              Crear cuenta o iniciar sesión
            </Link>
          </div>
        )}

        <button
          type="button"
          className="w-full rounded-2xl border border-slate-200 px-6 py-3 text-sm font-semibold text-slate-700"
          onClick={() => {
            clearCartPersistently();
            resetCheckoutForm();
            setConfirmation(null);
          }}
        >
          Volver al catálogo
        </button>
      </div>
    );
  }

  return (
    <div
      className={`relative min-w-0 max-w-full overflow-x-hidden ${listPadClass}`}
    >
      <div className="mb-4 min-w-0">
        <label htmlFor="public-catalog-search" className="sr-only">
          Buscar producto o categoría
        </label>
        <input
          id="public-catalog-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar producto, marca o categoría"
          className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-base outline-none ring-[#2EC4C7] focus:ring-2"
        />
        <div className="mt-1 min-h-[1.25rem] text-xs" aria-live="polite">
          {searching ? (
            <span className="text-slate-500">Buscando en el catálogo…</span>
          ) : searchError ? (
            <span className="text-red-700" role="alert">
              {searchError}
            </span>
          ) : null}
        </div>
        <aside className="mt-3 rounded-2xl border border-teal-100 bg-white px-4 py-3 text-sm text-slate-600">
          <p className="font-medium text-slate-800">{MOBILE_SEARCH_HELP_TITLE}</p>
          <p className="mt-1 leading-relaxed">{MOBILE_SEARCH_HELP_BODY}</p>
          <Link
            href={`/e/${publicId}/catalogo?consulta=1`}
            className="mt-2 inline-flex text-sm font-semibold text-[#0F7A7E] underline-offset-2 hover:underline"
          >
            Consultar al farmacéutico
          </Link>
        </aside>
      </div>

      {categories.length > 0 ? (
        <div
          className="mb-5 flex min-w-0 gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          data-testid="public-catalog-category-chips"
        >
          {categories.map((cat) => {
            const isTodas = cat === 'Todas';
            const icon = isTodas
              ? null
              : resolveCatalogCategoryIcon(cat) ??
                resolveMasterCategoryIcon(cat);
            const active = isTodas
              ? categoryFilter == null
              : categoryFilter === cat;
            return (
              <button
                type="button"
                key={cat}
                onClick={() => setCategoryFilter(isTodas ? null : cat)}
                title={cat}
                className={
                  active
                    ? 'inline-flex max-w-full shrink-0 items-center gap-2 rounded-2xl bg-[#2EC4C7] px-3 py-2 text-xs font-semibold text-white'
                    : 'inline-flex max-w-full shrink-0 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700'
                }
              >
                {icon ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={icon.iconSrc}
                    alt=""
                    width={22}
                    height={22}
                    className="h-[22px] w-[22px] shrink-0 object-contain"
                  />
                ) : null}
                <span className="whitespace-nowrap sm:max-w-[11rem] sm:truncate">
                  {cat}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      {visibleNote ? (
        <p className="mb-4 rounded-2xl border border-teal-100 bg-teal-50/60 px-4 py-3 text-sm text-teal-900">
          {visibleNote}
        </p>
      ) : null}
      {catalogMode !== 'generic' ? (
        <p className="mb-4 rounded-2xl border border-teal-100 bg-teal-50/60 px-4 py-3 text-sm text-teal-900">
          Tu farmacia te confirmará cuándo puedes recogerlo.
        </p>
      ) : null}

      {visibleItems.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          {searching
            ? 'Buscando…'
            : browseItems.length === 0 && !searchActive
              ? 'No hay productos visibles en este catálogo.'
              : `No hemos encontrado coincidencias en el catálogo publicado. ${SEARCH_EMPTY_RETRY}`}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
          {visibleItems.map((item) => {
            const qty = qtyOf(item.id);
            const disabled =
              !item.requestable || item.availabilityStatus === 'unavailable';
            const categoryIcon =
              resolveCatalogCategoryIcon(item.category) ??
              resolveMasterCategoryIcon(item.category);
            const illustration = resolveProductIllustration(
              {
                name: item.name,
                category: item.category,
                subcategory: item.subcategory,
              },
              categoryIcon
                ? { src: categoryIcon.iconSrc, slug: categoryIcon.slug }
                : null
            );
            return (
              <li
                key={item.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm"
              >
                <button
                  type="button"
                  className="flex aspect-square items-center justify-center bg-[#F2F7F7] p-4 text-left"
                  onClick={() => setDetailItem(item)}
                  aria-label={`Ver ficha de ${item.name}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={illustration.src}
                    alt=""
                    width={160}
                    height={160}
                    className="h-full w-full max-h-[7.5rem] object-contain sm:max-h-[9rem]"
                    data-illustration-kind={illustration.kind}
                    data-illustration-slug={illustration.slug}
                  />
                </button>
                <div className="flex flex-1 flex-col gap-2 p-3 sm:p-3.5">
                  <button
                    type="button"
                    className="line-clamp-2 text-left text-sm font-semibold leading-snug text-[#0F2A2E]"
                    onClick={() => setDetailItem(item)}
                  >
                    {item.name}
                  </button>
                  {item.category ? (
                    <p className="truncate text-xs text-slate-500">
                      {item.category}
                    </p>
                  ) : null}
                  {item.availabilityStatus === 'unavailable' ? (
                    <p className="text-xs font-medium text-[#0F766E]">
                      No disponible
                    </p>
                  ) : null}
                  <div className="mt-auto pt-1">
                    {!disabled ? (
                      qty > 0 ? (
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            aria-label={`Quitar uno de ${item.name}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-[#0F2A2E]"
                            onClick={() => upsertLine(item, -1)}
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span className="min-w-[1.5rem] text-center text-sm font-semibold tabular-nums text-[#0F2A2E]">
                            {qty}
                          </span>
                          <button
                            type="button"
                            aria-label={`Añadir uno de ${item.name}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#2EC4C7] text-white"
                            onClick={() => upsertLine(item, 1)}
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Añadir ${item.name} al carrito`}
                          className="inline-flex w-full items-center justify-center rounded-xl bg-[#2EC4C7] px-3 py-2.5 text-xs font-semibold text-white sm:text-sm"
                          onClick={() => upsertLine(item, 1)}
                        >
                          Añadir
                        </button>
                      )
                    ) : (
                      <span className="block rounded-xl bg-slate-100 px-3 py-2.5 text-center text-xs text-slate-400">
                        No disponible
                      </span>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {canLoadMore ? (
        <div className="mt-5 flex justify-center">
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loadingMore || searching}
            className="rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-[#0F2A2E] disabled:opacity-60"
          >
            {loadingMore ? 'Cargando…' : 'Más resultados'}
          </button>
        </div>
      ) : null}

      {totalUnits > 0 ? (
        <div
          className="fixed inset-x-0 z-40 border-t border-[#C5CCD3]/50 bg-white/95 px-3 pt-3 backdrop-blur dark:border-white/10 dark:bg-[#0B0B0B]/95"
          style={cartBarBottomStyle}
        >
          <div className="mx-auto flex max-w-6xl min-w-0 items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
              <ShoppingBag className="h-4 w-4 shrink-0 text-[#1ABBB3]" />
              <span className="min-w-0 truncate">
                {totalUnits} {totalUnits === 1 ? 'ud.' : 'uds.'} ·{' '}
                {cart.lines.length}{' '}
                {cart.lines.length === 1 ? 'prod.' : 'prods.'}
              </span>
            </div>
            <button
              type="button"
              className="shrink-0 rounded-2xl bg-[#1ABBB3] px-4 py-3 text-sm font-semibold text-white"
              onClick={() => setPanelOpen(true)}
            >
              Revisar
            </button>
          </div>
        </div>
      ) : null}

      {panelOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 sm:items-center sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="public-request-title"
            className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl"
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-5 pb-3 pt-5">
              <div className="min-w-0">
                <h2
                  id="public-request-title"
                  className="text-lg font-semibold text-slate-900"
                >
                  Resumen de solicitud
                </h2>
                <div className="mt-2 flex items-center gap-2">
                  {pharmacyLogoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={pharmacyLogoUrl}
                      alt=""
                      width={28}
                      height={28}
                      className="h-7 w-7 rounded-lg object-contain ring-1 ring-slate-100"
                    />
                  ) : null}
                  <p className="truncate text-xs text-slate-500">
                    {pharmacyName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Cerrar"
                className="rounded-full p-2 text-slate-500 hover:bg-slate-100"
                onClick={() => setPanelOpen(false)}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
              <ul className="mb-4 space-y-2">
                {cart.lines.map((line) => {
                  const catalogItem = knownItemsRef.current.get(line.productId);
                  return (
                    <li
                      key={line.productId}
                      className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm"
                    >
                      <span className="min-w-0 flex-1 truncate">{line.name}</span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Quitar uno de ${line.name}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white"
                          onClick={() => {
                            if (catalogItem) upsertLine(catalogItem, -1);
                            else {
                              setCart((prev) =>
                                upsertPublicQrCartLine(prev, {
                                  productId: line.productId,
                                  name: line.name,
                                  delta: -1,
                                })
                              );
                            }
                          }}
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-[1.25rem] text-center font-semibold tabular-nums">
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Añadir uno de ${line.name}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#2EC4C7] text-white"
                          onClick={() => {
                            if (catalogItem) upsertLine(catalogItem, 1);
                            else {
                              setCart((prev) =>
                                upsertPublicQrCartLine(prev, {
                                  productId: line.productId,
                                  name: line.name,
                                  delta: 1,
                                })
                              );
                            }
                          }}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {cart.lines.length > 0 ? (
                <button
                  type="button"
                  className="mb-4 text-xs font-medium text-slate-500 underline"
                  onClick={() => {
                    if (
                      typeof window !== 'undefined' &&
                      window.confirm('¿Vaciar la solicitud?')
                    ) {
                      clearCartPersistently();
                      setPanelOpen(false);
                    }
                  }}
                >
                  Vaciar solicitud
                </button>
              ) : null}

              <p className="mb-4 text-xs text-slate-500">
                Precio y disponibilidad a confirmar por tu farmacia. No se
                realiza ningún cobro ahora.
              </p>

              {isAuthenticatedCustomer ? (
                <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-xs text-slate-700">
                  <p className="font-medium text-slate-900">
                    Estás utilizando tu cuenta de FarmaFácil
                  </p>
                  <p className="mt-1 text-slate-600">
                    Elige cómo completar esta solicitud. No mostramos tus datos
                    personales hasta que lo indiques.
                  </p>
                  {identityMode === 'choose' ? (
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <button
                        type="button"
                        className="inline-flex flex-1 items-center justify-center rounded-xl bg-[#2EC4C7] px-3 py-2.5 text-xs font-semibold text-white"
                        onClick={chooseAccountIdentity}
                      >
                        Usar mis datos
                      </button>
                      <button
                        type="button"
                        className="inline-flex flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800"
                        onClick={chooseGuestIdentity}
                      >
                        Pedir como invitado
                      </button>
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 ring-1 ring-slate-200">
                        {identityMode === 'account'
                          ? 'Pedido con tu cuenta (aparecerá en Mis pedidos)'
                          : 'Pedido como invitado (sin vincular a la cuenta)'}
                      </span>
                      <button
                        type="button"
                        className="text-[11px] font-medium text-[#0F2A2E] underline"
                        onClick={resetIdentityChoice}
                      >
                        Cambiar
                      </button>
                    </div>
                  )}
                </div>
              ) : null}

              {showContactForm ? (
                <form
                  id="public-request-form"
                  className="space-y-4 pb-2"
                  onSubmit={(e) => void onSubmit(e)}
                >
                  {identityMode === 'account' ? (
                    <p className="text-[11px] text-slate-500">
                      Nombre y teléfono se usan solo en esta solicitud; no se
                      actualiza tu perfil.
                    </p>
                  ) : null}
                  <div>
                    <label
                      htmlFor="pub-name"
                      className="mb-1 block text-xs font-medium text-slate-600"
                    >
                      Nombre
                    </label>
                    <input
                      id="pub-name"
                      type="text"
                      autoComplete="name"
                      required
                      maxLength={80}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-[#2EC4C7]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="pub-phone"
                      className="mb-1 block text-xs font-medium text-slate-600"
                    >
                      Teléfono
                    </label>
                    <input
                      id="pub-phone"
                      type="tel"
                      autoComplete="tel"
                      inputMode="tel"
                      required
                      maxLength={20}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="612 345 678 o +34…"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-[#2EC4C7]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="pub-note"
                      className="mb-1 block text-xs font-medium text-slate-600"
                    >
                      Nota (opcional)
                    </label>
                    <textarea
                      id="pub-note"
                      maxLength={280}
                      rows={2}
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-[#2EC4C7]"
                    />
                  </div>
                  <label className="flex items-start gap-3 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={privacy}
                      onChange={(e) => setPrivacy(e.target.checked)}
                      required
                    />
                    <span>
                      {linkToCustomer
                        ? 'Confirmo que la farmacia puede usar el nombre y teléfono de esta solicitud para gestionar el pedido vinculado a mi cuenta.'
                        : 'He leído y acepto que la farmacia use mi nombre y teléfono únicamente para gestionar esta solicitud de productos. No se creará una cuenta ni se enviarán comunicaciones comerciales desde este formulario.'}
                    </span>
                  </label>

                  {error ? (
                    <p
                      className="rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-sm text-red-700"
                      role="alert"
                    >
                      {error}
                    </p>
                  ) : null}
                </form>
              ) : null}
            </div>

            {showContactForm ? (
              <div className="shrink-0 border-t border-slate-100 bg-white px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
                <button
                  type="submit"
                  form="public-request-form"
                  disabled={busy || cart.lines.length === 0}
                  className="inline-flex w-full items-center justify-center rounded-2xl bg-[#2EC4C7] px-6 py-3.5 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {busy ? 'Enviando…' : 'Enviar solicitud'}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {detailItem ? (
        <ProductDetailSheet
          item={detailItem}
          catalogMode={catalogMode}
          quantity={qtyOf(detailItem.id)}
          onClose={() => setDetailItem(null)}
          onChangeQty={(delta) => upsertLine(detailItem, delta)}
        />
      ) : null}
    </div>
  );
}

function ProductDetailSheet({
  item,
  catalogMode,
  quantity,
  onClose,
  onChangeQty,
}: {
  item: PublicCatalogItem;
  catalogMode: PharmacyCatalogMode;
  quantity: number;
  onClose: () => void;
  onChangeQty: (delta: number) => void;
}) {
  const disabled =
    !item.requestable || item.availabilityStatus === 'unavailable';
  const categoryIcon = resolveMasterCategoryIcon(item.category);
  const illustration = resolveProductIllustration(
    {
      name: item.name,
      category: item.category,
      subcategory: item.subcategory,
    },
    categoryIcon ? { src: categoryIcon.iconSrc, slug: categoryIcon.slug } : null
  );

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/40 sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-detail-title"
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
            Ficha de producto
          </p>
          <button
            type="button"
            aria-label="Cerrar ficha"
            className="rounded-full p-2 text-slate-500 hover:bg-slate-100"
            onClick={onClose}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
          <div className="mx-auto mb-4 flex aspect-square max-w-[14rem] items-center justify-center rounded-2xl bg-[#F2F7F7] p-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={illustration.src}
              alt=""
              width={200}
              height={200}
              className="h-full w-full object-contain"
            />
          </div>
          <h2
            id="product-detail-title"
            className="text-xl font-semibold text-[#0F2A2E]"
          >
            {item.name}
          </h2>
          {item.category ? (
            <p className="mt-1 text-sm text-slate-500">{item.category}</p>
          ) : null}
          {item.subcategory ? (
            <p className="text-xs text-slate-400">{item.subcategory}</p>
          ) : null}
          <p className="mt-3 text-sm font-medium text-[#0F766E]">
            {catalogMode === 'generic'
              ? item.availabilityStatus === 'unavailable'
                ? 'No disponible'
                : 'Disponible para solicitar.'
              : availabilityLabel(item.availabilityStatus)}
          </p>
          {catalogMode === 'generic' ? null : (
            <p className="mt-2 text-sm text-slate-600">
              Producto del catálogo de tu farmacia.
            </p>
          )}
        </div>
        <div className="shrink-0 border-t border-slate-100 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          {!disabled ? (
            quantity > 0 ? (
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  aria-label={`Quitar uno de ${item.name}`}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-slate-50"
                  onClick={() => onChangeQty(-1)}
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="text-base font-semibold tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  aria-label={`Añadir uno de ${item.name}`}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#2EC4C7] text-white"
                  onClick={() => onChangeQty(1)}
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="inline-flex w-full items-center justify-center rounded-2xl bg-[#2EC4C7] px-6 py-3.5 text-sm font-semibold text-white"
                onClick={() => onChangeQty(1)}
              >
                Añadir a la solicitud
              </button>
            )
          ) : (
            <p className="rounded-xl bg-slate-100 px-3 py-3 text-center text-sm text-slate-500">
              No disponible
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
