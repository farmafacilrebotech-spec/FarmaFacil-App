'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, MessageCircle, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import {
  claimPharmacyOrderAction,
  confirmPublicQrLineValuationAction,
  getPharmacyOrderDetailAction,
  handoverPharmacyOrderAction,
  issuePharmacyOrderTrackingLinkAction,
  issuePublicQrQuoteLinkAction,
  listPharmacyOrderAssignmentEventsAction,
  listPharmacyOrderQuoteEventsAction,
  listPharmacyOrdersAction,
  reassignPharmacyOrderAction,
  updatePharmacyOrderPaymentStatusAction,
  updatePharmacyOrderStatusAction,
} from '@/app/f/[pharmacyId]/pedidos/actions';
import {
  canMutateAssignedOrder,
  type OrderAssignmentEvent,
  type OrderAssignmentMember,
} from '@/lib/orders/assignment-policy';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { OrderKioskValuationSection } from '@/components/pharmacy-tenant/order-kiosk-valuation-section';
import { OrderModifySection } from '@/components/pharmacy-tenant/order-modify-section';
import { OrderReturnSection } from '@/components/pharmacy-tenant/order-return-section';
import { formatOrderLinePriceLabel } from '@/lib/catalog/price-display';
import {
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  formatOrderAmount,
  formatEuro,
  isPublicQrAmountPending,
  nextOrderStatusOptions,
  nextPaymentStatusOptionsForOrder,
} from '@/lib/orders/labels';
import { formatOrderOriginLabel } from '@/lib/orders/origin-labels';
import {
  filterOrderStatusOptionsForPublicQr,
  isLegacyTotalOnlyPublicQr,
  validatePublicQrLineValuation,
} from '@/lib/orders/line-valuation';
import { draftsFromOrderItems } from '@/lib/orders/line-valuation-drafts';
import {
  canModifyOrderLines,
  canRegisterOrderReturn,
  canValuateKioskLines,
} from '@/lib/orders/order-line-gates';
import { isLineAwaitingValuation } from '@/lib/orders/order-line-pricing';
import { canConfirmOrderAmount } from '@/lib/orders/public-qr-display';
import { QUOTE_EVENT_TYPE_LABELS } from '@/lib/orders/quote-event-labels';
import type { PharmacyOrderQuoteEvent } from '@/lib/orders/quote-events';
import { useLiveRefresh } from '@/lib/ui/use-live-refresh';
import {
  QUOTE_BUDGET_STATUS_LABELS,
  canIssueQuoteLink,
  deriveQuoteBudgetStatus,
  valuationLockedByStatus,
  valuationNeedsExplicitRevision,
} from '@/lib/orders/quote-status';
import type {
  OrderStatus,
  PaymentStatus,
  PharmacyOrderDetail,
  PharmacyOrderSummary,
} from '@/lib/orders/types';
import { buildManualPickupWhatsAppLink } from '@/lib/orders/whatsapp-notify';
import { cn } from '@/lib/utils';

const STATUS_FILTERS: Array<{ value: OrderStatus | 'all'; label: string }> = [
  { value: 'all', label: 'Todos' },
  { value: 'request_pending', label: 'Solicitudes' },
  { value: 'pending_payment', label: 'Pago pendiente' },
  { value: 'preparing', label: 'Preparación' },
  { value: 'ready', label: 'Listos' },
  { value: 'delivered', label: 'Entregados' },
  { value: 'cancelled', label: 'Cancelados' },
];

type LineDraft = {
  availability: 'available' | 'unavailable' | 'pending';
  unitPrice: string;
  staffNote: string;
};

function statusBadgeClass(status: OrderStatus): string {
  switch (status) {
    case 'request_pending':
      return 'bg-violet-50 text-violet-900 border-violet-200';
    case 'pending_payment':
      return 'bg-amber-50 text-amber-900 border-amber-200';
    case 'preparing':
      return 'bg-sky-50 text-sky-900 border-sky-200';
    case 'ready':
      return 'bg-emerald-50 text-emerald-900 border-emerald-200';
    case 'delivered':
      return 'bg-slate-100 text-slate-700 border-slate-200';
    case 'cancelled':
      return 'bg-red-50 text-red-800 border-red-200';
    default:
      return '';
  }
}

function draftsFromOrder(order: PharmacyOrderDetail): Record<string, LineDraft> {
  return draftsFromOrderItems(order.items);
}

function previewTotal(
  order: PharmacyOrderDetail,
  drafts: Record<string, LineDraft>
): number | null {
  const submitted = order.items.map((item) => {
    const d = drafts[item.id];
    const availability =
      d?.availability === 'available' || d?.availability === 'unavailable'
        ? d.availability
        : null;
    const unitPrice = Number(String(d?.unitPrice ?? '').trim().replace(',', '.'));
    return {
      itemId: item.id,
      availability: availability as 'available' | 'unavailable',
      unitPrice: Number.isFinite(unitPrice) ? unitPrice : null,
      staffNote: d?.staffNote ?? null,
    };
  });
  if (submitted.some((s) => !s.availability)) return null;
  const validated = validatePublicQrLineValuation({
    existingLines: order.items.map((i) => ({
      itemId: i.id,
      quantity: i.quantity,
    })),
    submitted: submitted.map((s) => ({
      itemId: s.itemId,
      availability: s.availability!,
      unitPrice: s.unitPrice,
      staffNote: s.staffNote,
    })),
  });
  return validated.ok ? validated.totalAmount : null;
}

export function PharmacyOrdersPanel({
  pharmacyId,
  pharmacyName,
  initialOrders,
  canManage,
  canSupervise = false,
  actorId = '',
  members = [],
  initialOrderId = null,
}: {
  pharmacyId: string;
  pharmacyName: string;
  initialOrders: PharmacyOrderSummary[];
  canManage: boolean;
  canSupervise?: boolean;
  actorId?: string;
  members?: OrderAssignmentMember[];
  /** Deep-link desde notificaciones (`?order=`). */
  initialOrderId?: string | null;
}) {
  const [orders, setOrders] = React.useState(initialOrders);
  const [filter, setFilter] = React.useState<OrderStatus | 'all'>('all');
  /** Pedido en vista detalle; null = vista listado. */
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  /** Resaltado en listado tras «Volver» (no abre detalle). */
  const [lastViewedId, setLastViewedId] = React.useState<string | null>(null);
  const [detail, setDetail] = React.useState<PharmacyOrderDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [quoteLinkUrl, setQuoteLinkUrl] = React.useState<string | null>(null);
  const [trackingLinkUrl, setTrackingLinkUrl] = React.useState<string | null>(
    null
  );
  const [quoteEvents, setQuoteEvents] = React.useState<
    PharmacyOrderQuoteEvent[]
  >([]);
  const [quoteEventsAvailable, setQuoteEventsAvailable] = React.useState(false);
  const [assignmentEvents, setAssignmentEvents] = React.useState<
    OrderAssignmentEvent[]
  >([]);
  const [handoverTo, setHandoverTo] = React.useState('');
  const [confirmRevision, setConfirmRevision] = React.useState(false);
  const [whatsappError, setWhatsappError] = React.useState<string | null>(null);
  const [lineDrafts, setLineDrafts] = React.useState<Record<string, LineDraft>>(
    {}
  );
  const rootRef = React.useRef<HTMLDivElement>(null);
  const savedScrollYRef = React.useRef(0);
  const ordersRef = React.useRef(orders);
  ordersRef.current = orders;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const syncingUrlRef = React.useRef(false);

  const visible =
    filter === 'all' ? orders : orders.filter((o) => o.status === filter);
  const showingDetail = selectedId != null;

  function canMutateCurrent() {
    return canMutateAssignedOrder({
      canManage,
      canSupervise,
      actorId,
      assignedTo: detail?.assignedTo,
    });
  }

  function canMutateOrder(order: PharmacyOrderSummary) {
    return canMutateAssignedOrder({
      canManage,
      canSupervise,
      actorId,
      assignedTo: order.assignedTo,
    });
  }

  async function refreshAssignment(orderId: string) {
    const [listed, events] = await Promise.all([
      listPharmacyOrdersAction(pharmacyId, { limit: 80 }),
      listPharmacyOrderAssignmentEventsAction({ pharmacyId, orderId }),
    ]);
    if (listed.ok) setOrders(listed.orders);
    const refreshed = await getPharmacyOrderDetailAction(pharmacyId, orderId);
    if (refreshed.ok) setDetail(refreshed.order);
    if (events.ok) setAssignmentEvents(events.events);
  }

  async function claimOrder(orderId: string) {
    if (!canManage) return;
    setBusy(true);
    setError(null);
    const result = await claimPharmacyOrderAction({ pharmacyId, orderId });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      await refreshList();
      return;
    }
    setMessage('Te has encargado de este pedido.');
    if (selectedId === orderId) {
      await refreshAssignment(orderId);
    } else {
      await refreshList({ preserveSuccessMessage: true });
    }
  }

  async function handoverOrder() {
    if (!detail || !handoverTo) return;
    setBusy(true);
    setError(null);
    const result = await handoverPharmacyOrderAction({
      pharmacyId,
      orderId: detail.id,
      toProfileId: handoverTo,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setMessage('Pedido relevado.');
    setHandoverTo('');
    await refreshAssignment(detail.id);
  }

  async function reassignOrder() {
    if (!detail || !handoverTo || !canSupervise) return;
    setBusy(true);
    setError(null);
    const result = await reassignPharmacyOrderAction({
      pharmacyId,
      orderId: detail.id,
      toProfileId: handoverTo,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setMessage('Pedido reasignado.');
    setHandoverTo('');
    await refreshAssignment(detail.id);
  }

  function syncOrderQuery(orderId: string | null) {
    const params = new URLSearchParams(searchParams.toString());
    if (orderId) params.set('order', orderId);
    else params.delete('order');
    const qs = params.toString();
    const next = qs ? `${pathname}?${qs}` : pathname;
    const current = `${pathname}${searchParams.toString() ? `?${searchParams.toString()}` : ''}`;
    if (next === current) return;
    syncingUrlRef.current = true;
    router.replace(next, { scroll: false });
    // Liberar el flag en el siguiente tick (el efecto de searchParams puede llegar ya).
    queueMicrotask(() => {
      syncingUrlRef.current = false;
    });
  }

  function openOrder(orderId: string, opts?: { syncUrl?: boolean }) {
    savedScrollYRef.current = window.scrollY;
    setLastViewedId(orderId);
    setSelectedId(orderId);
    setLoadingDetail(true);
    // Feedback inmediato: cabecera desde el listado mientras llega el detalle.
    const summary = ordersRef.current.find((o) => o.id === orderId) ?? null;
    setDetail(
      summary
        ? ({ ...summary, items: [], returns: [] } as PharmacyOrderDetail)
        : null
    );
    setError(null);
    setMessage(null);
    if (opts?.syncUrl !== false) syncOrderQuery(orderId);
    requestAnimationFrame(() => {
      rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function backToList(opts?: { syncUrl?: boolean }) {
    setSelectedId(null);
    setDetail(null);
    setLoadingDetail(false);
    setError(null);
    setWhatsappError(null);
    setQuoteLinkUrl(null);
    setTrackingLinkUrl(null);
    setQuoteEvents([]);
    setQuoteEventsAvailable(false);
    setAssignmentEvents([]);
    setHandoverTo('');
    setConfirmRevision(false);
    if (opts?.syncUrl !== false) syncOrderQuery(null);
    requestAnimationFrame(() => {
      window.scrollTo({ top: savedScrollYRef.current, behavior: 'auto' });
    });
  }

  // Deep-link inicial + clic en «Pedidos» del menú (misma ruta sin ?order=).
  React.useEffect(() => {
    if (syncingUrlRef.current) return;
    const fromUrl =
      searchParams.get('order')?.trim() ||
      initialOrderId?.trim() ||
      null;
    if (fromUrl) {
      if (fromUrl !== selectedId) openOrder(fromUrl, { syncUrl: true });
      return;
    }
    if (selectedId) {
      backToList({ syncUrl: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- URL is source of truth
  }, [searchParams, initialOrderId]);

  const refreshList = React.useCallback(
    async (options?: { preserveSuccessMessage?: boolean }) => {
      const result = await listPharmacyOrdersAction(pharmacyId, { limit: 80 });
      if (!result.ok) {
        // No pisar un OK de valoración con un fallo de listado.
        if (!options?.preserveSuccessMessage) {
          setError(result.error);
        }
        return;
      }
      setOrders(result.orders);
    },
    [pharmacyId]
  );

  // Listado al recuperar foco; no recarga el detalle (protege borradores de valoración).
  useLiveRefresh({
    onRefresh: () => refreshList({ preserveSuccessMessage: true }),
    intervalMs: null,
    enabled: !busy,
    runOnMount: false,
  });

  React.useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      setLoadingDetail(false);
      setQuoteEvents([]);
      setQuoteEventsAvailable(false);
      return;
    }
    let cancelled = false;
    const orderId = selectedId;
    async function load() {
      setLoadingDetail(true);
      setError(null);
      setWhatsappError(null);
      setQuoteLinkUrl(null);
      setQuoteEvents([]);
      setQuoteEventsAvailable(false);
      setConfirmRevision(false);
      try {
        // Detalle + historial de presupuesto en paralelo cuando aplica.
        const summary = ordersRef.current.find((o) => o.id === orderId);
        const detailPromise = getPharmacyOrderDetailAction(pharmacyId, orderId);
        const histPromise =
          summary?.source === 'public_qr'
            ? listPharmacyOrderQuoteEventsAction({ pharmacyId, orderId })
            : Promise.resolve(null);

        const assignmentPromise = listPharmacyOrderAssignmentEventsAction({
          pharmacyId,
          orderId,
        });
        const [result, hist, assignmentHist] = await Promise.all([
          detailPromise,
          histPromise,
          assignmentPromise,
        ]);
        if (cancelled) return;
        if (!result.ok) {
          setError(result.error);
          setDetail(null);
          return;
        }
        setDetail(result.order);
        if (assignmentHist.ok) {
          setAssignmentEvents(assignmentHist.events);
        }
        setLineDrafts(draftsFromOrder(result.order));
        if (hist && hist.ok) {
          setQuoteEvents(hist.events);
          setQuoteEventsAvailable(hist.available);
        } else if (result.order.source === 'public_qr' && !hist) {
          const late = await listPharmacyOrderQuoteEventsAction({
            pharmacyId,
            orderId: result.order.id,
          });
          if (cancelled) return;
          if (late.ok) {
            setQuoteEvents(late.events);
            setQuoteEventsAvailable(late.available);
          }
        }
      } catch {
        if (cancelled) return;
        setError('No se ha podido cargar el detalle del pedido.');
        setDetail(null);
      } finally {
        if (!cancelled) {
          setLoadingDetail(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [pharmacyId, selectedId]);

  /** Errores de estado/pago: si faltan precios, avisa con toast listando productos. */
  function reportActionError(result: { error: string; code?: string }) {
    setError(result.error);
    if (result.code === 'valuation_required') {
      toast.error('Faltan precios por valorar', {
        description: result.error,
        duration: 8000,
      });
    }
  }

  /** Rehidrata detalle + listado tras modificar/valorar/devolver. */
  async function reloadDetail(successMessage?: string) {
    if (!detail) return;
    const refreshed = await getPharmacyOrderDetailAction(pharmacyId, detail.id);
    if (refreshed.ok) {
      setDetail(refreshed.order);
      setLineDrafts(draftsFromOrder(refreshed.order));
    }
    if (successMessage) {
      setMessage(successMessage);
      setError(null);
    }
    await refreshList({ preserveSuccessMessage: true });
  }

  async function changeStatus(next: OrderStatus) {
    if (!detail || !canMutateCurrent()) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    const result = await updatePharmacyOrderStatusAction({
      pharmacyId,
      orderId: detail.id,
      newStatus: next,
      currentStatus: detail.status,
    });
    setBusy(false);
    if (!result.ok) {
      reportActionError(result);
      return;
    }
    setMessage(
      result.unchanged
        ? 'Sin cambios.'
        : `Estado operativo → ${ORDER_STATUS_LABELS[result.status]}`
    );
    setDetail((prev) =>
      prev
        ? { ...prev, status: result.status, paymentStatus: result.paymentStatus }
        : prev
    );
    await refreshList();
  }

  async function changePayment(next: PaymentStatus) {
    if (!detail || !canMutateCurrent()) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    const result = await updatePharmacyOrderPaymentStatusAction({
      pharmacyId,
      orderId: detail.id,
      newPaymentStatus: next,
      currentPaymentStatus: detail.paymentStatus,
    });
    setBusy(false);
    if (!result.ok) {
      reportActionError(result);
      return;
    }
    setMessage(
      result.unchanged
        ? 'Sin cambios.'
        : `Pago → ${PAYMENT_STATUS_LABELS[result.paymentStatus]}`
    );
    setDetail((prev) =>
      prev
        ? { ...prev, status: result.status, paymentStatus: result.paymentStatus }
        : prev
    );
    await refreshList();
  }

  async function confirmValuation() {
    if (!detail || !canMutateCurrent()) return;
    setBusy(true);
    setMessage(null);
    setError(null);

    const lines = detail.items.map((item) => {
      const d = lineDrafts[item.id];
      const availability =
        d?.availability === 'available' || d?.availability === 'unavailable'
          ? d.availability
          : ('pending' as const);
      const unitPrice = Number(
        String(d?.unitPrice ?? '')
          .trim()
          .replace(',', '.')
      );
      return {
        itemId: item.id,
        availability,
        unitPrice: Number.isFinite(unitPrice) ? unitPrice : null,
        staffNote: d?.staffNote?.trim() ? d.staffNote.trim() : null,
      };
    });

    if (lines.some((l) => l.availability === 'pending')) {
      setBusy(false);
      setError('Indica disponibilidad en todas las líneas antes de confirmar.');
      return;
    }

    const needsRevision = valuationNeedsExplicitRevision({
      source: detail.source,
      customerAcceptedAt: detail.customerAcceptedAt,
      status: detail.status,
    });
    if (needsRevision && !confirmRevision) {
      setBusy(false);
      setError(
        'Este presupuesto ya fue aceptado. Marca «Confirmar revisión» para invalidar la aceptación y generar una nueva versión.'
      );
      return;
    }

    const result = await confirmPublicQrLineValuationAction({
      pharmacyId,
      orderId: detail.id,
      expectedUpdatedAt: detail.updatedAt,
      allowRevision: needsRevision && confirmRevision,
      lines: lines.map((l) => ({
        itemId: l.itemId,
        availability: l.availability as 'available' | 'unavailable',
        unitPrice: l.unitPrice,
        staffNote: l.staffNote,
      })),
    });

    if (!result.ok) {
      // Conflicto real: recargar datos del servidor sin sobrescribir a ciegas.
      if (result.code === 'concurrent_modification') {
        const latest = await getPharmacyOrderDetailAction(
          pharmacyId,
          detail.id
        );
        if (latest.ok) {
          setDetail(latest.order);
          setLineDrafts(draftsFromOrder(latest.order));
        }
        await refreshList();
      }
      setBusy(false);
      setError(result.error);
      return;
    }

    // Tras valorar, el pedido ordinario puede pasar a preparación sin aceptación
    // del cliente. El flag RPC awaiting_customer_acceptance es legado (enlace
    // opcional); no debe bloquear ni sugerir un segundo OK del cliente.
    const successMessage = `Valoración confirmada: ${formatEuro(result.totalAmount, detail.currency)}. Ya puedes pasar a preparación (sin cobro).`;

    // Siempre rehidratar desde servidor para sincronizar updatedAt / líneas / total.
    const refreshed = await getPharmacyOrderDetailAction(pharmacyId, detail.id);
    if (refreshed.ok) {
      setDetail(refreshed.order);
      setLineDrafts(draftsFromOrder(refreshed.order));
    } else {
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              totalAmount: result.totalAmount,
              paymentStatus: result.paymentStatus,
              status: result.status,
              amountConfirmedAt: result.amountConfirmedAt,
              linesValuedAt: result.linesValuedAt,
              customerAcceptedAt: result.customerAcceptedAt,
              // Evita falsos concurrent_modification en el siguiente guardado.
              updatedAt: result.updatedAt ?? prev.updatedAt,
            }
          : prev
      );
    }

    setMessage(successMessage);
    setError(null);
    setConfirmRevision(false);
    setQuoteLinkUrl(null);
    setTrackingLinkUrl(null);
    const histAfterValuation = await listPharmacyOrderQuoteEventsAction({
      pharmacyId,
      orderId: detail.id,
    });
    if (histAfterValuation.ok) {
      setQuoteEvents(histAfterValuation.events);
      setQuoteEventsAvailable(histAfterValuation.available);
    }
    await refreshList({ preserveSuccessMessage: true });
    setBusy(false);
  }

  async function copyTrackingLink() {
    if (!detail || !canMutateCurrent()) return;
    setBusy(true);
    setError(null);
    const result = await issuePharmacyOrderTrackingLinkAction({
      pharmacyId,
      orderId: detail.id,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setTrackingLinkUrl(result.url);
    try {
      await navigator.clipboard.writeText(result.url);
      setMessage(
        'Enlace de seguimiento copiado. El cliente consulta el pedido sin registro. No se envía automáticamente.'
      );
    } catch {
      setMessage(
        'Enlace de seguimiento generado. Cópialo manualmente; no se envía automáticamente.'
      );
    }
  }

  async function copyQuoteLink() {
    if (!detail || !canMutateCurrent()) return;
    setBusy(true);
    setError(null);
    const result = await issuePublicQrQuoteLinkAction({
      pharmacyId,
      orderId: detail.id,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setQuoteLinkUrl(result.url);
    const histAfterIssue = await listPharmacyOrderQuoteEventsAction({
      pharmacyId,
      orderId: detail.id,
    });
    if (histAfterIssue.ok) {
      setQuoteEvents(histAfterIssue.events);
      setQuoteEventsAvailable(histAfterIssue.available);
    }
    try {
      await navigator.clipboard.writeText(result.url);
      setMessage(
        `Presupuesto expreso copiado (v${result.quoteVersion}). Pide aceptación al cliente. Caduca: ${new Date(result.expiresAt).toLocaleString('es-ES')}. No se envía automáticamente.`
      );
    } catch {
      setMessage(
        `Presupuesto expreso generado (v${result.quoteVersion}). Cópialo manualmente; no se envía automáticamente.`
      );
    }
  }

  function openWhatsApp() {
    if (!detail) return;
    setWhatsappError(null);
    const confirmed =
      detail.amountConfirmedAt != null ? detail.totalAmount : null;
    const built = buildManualPickupWhatsAppLink({
      pharmacyName,
      displayNumber: detail.displayNumber,
      customerPhone: detail.customerPhone,
      confirmedAmountEuro: confirmed,
      currency: detail.currency,
    });
    if (!built.ok) {
      setWhatsappError(built.error);
      return;
    }
    window.open(built.href, '_blank', 'noopener,noreferrer');
  }

  const amountPending = detail
    ? isPublicQrAmountPending({
        amount: detail.totalAmount,
        source: detail.source,
        paymentStatus: detail.paymentStatus,
        orderStatus: detail.status,
        amountConfirmedAt: detail.amountConfirmedAt,
      })
    : false;

  const legacyTotalOnly = detail
    ? isLegacyTotalOnlyPublicQr({
        source: detail.source,
        quoteLegacyTotalOnly: detail.quoteLegacyTotalOnly,
        amountConfirmedAt: detail.amountConfirmedAt,
        linesValuedAt: detail.linesValuedAt,
        items: detail.items,
      })
    : false;

  const quoteStatus = detail
    ? deriveQuoteBudgetStatus({
        source: detail.source,
        quoteLegacyTotalOnly: detail.quoteLegacyTotalOnly,
        linesValuedAt: detail.linesValuedAt,
        customerAcceptedAt: detail.customerAcceptedAt,
        customerRejectedAt: detail.customerRejectedAt,
        quoteExpiresAt: detail.quoteExpiresAt,
      })
    : null;

  const canMutate = canMutateCurrent();

  const showLineValuation =
    canMutate &&
    detail &&
    detail.source === 'public_qr' &&
    canConfirmOrderAmount(detail.status) &&
    !legacyTotalOnly &&
    !valuationLockedByStatus(detail.status);

  const showKioskValuation =
    canMutate && detail ? canValuateKioskLines(detail) : false;
  const showModify =
    canMutate && detail ? canModifyOrderLines(detail) : false;
  const showReturn =
    canMutate && detail ? canRegisterOrderReturn(detail) : false;
  const pendingPriceCount =
    detail && detail.source !== 'public_qr'
      ? detail.items.filter(isLineAwaitingValuation).length
      : 0;

  const showQuoteLink =
    canMutate &&
    detail &&
    canIssueQuoteLink({
      source: detail.source,
      quoteLegacyTotalOnly: detail.quoteLegacyTotalOnly,
      linesValuedAt: detail.linesValuedAt,
      customerAcceptedAt: detail.customerAcceptedAt,
      customerRejectedAt: detail.customerRejectedAt,
      quoteExpiresAt: detail.quoteExpiresAt,
      status: detail.status,
    });

  const showWhatsApp =
    detail && detail.source === 'public_qr' && detail.status === 'ready';

  const statusOptions = detail
    ? (filterOrderStatusOptionsForPublicQr({
        source: detail.source,
        status: detail.status,
        linesValuedAt: detail.linesValuedAt,
        customerAcceptedAt: detail.customerAcceptedAt,
        customerRejectedAt: detail.customerRejectedAt,
        quoteLegacyTotalOnly: detail.quoteLegacyTotalOnly,
        options: nextOrderStatusOptions(detail.status),
      }) as OrderStatus[])
    : [];

  const liveTotal =
    detail && showLineValuation ? previewTotal(detail, lineDrafts) : null;

  return (
    <div ref={rootRef} className="min-w-0 space-y-4">
      {!showingDetail ? (
      <Card className="min-w-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="flex flex-wrap gap-2">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                onClick={() => setFilter(f.value)}
                className={cn(
                  'rounded-full px-3 py-1.5 text-xs font-medium transition',
                  filter === f.value
                    ? 'bg-teal-700 text-white'
                    : 'bg-muted text-muted-foreground hover:bg-muted/80'
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refreshList()}
          >
            <RefreshCw className="mr-2 h-3.5 w-3.5" />
            Actualizar
          </Button>
        </div>

        {message && !showingDetail ? (
          <p className="px-4 pt-3 text-sm text-emerald-700">{message}</p>
        ) : null}
        {error && !showingDetail ? (
          <p className="px-4 pt-3 text-sm text-red-700">{error}</p>
        ) : null}

        {visible.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-muted-foreground">
            No hay pedidos en este filtro para esta farmacia.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {visible.map((order) => (
              <li key={order.id} className="px-4 py-4">
                <button
                  type="button"
                  onClick={() => openOrder(order.id)}
                  className={cn(
                    'flex w-full items-start justify-between gap-3 text-left transition hover:bg-muted/40',
                    lastViewedId === order.id && 'bg-muted/50'
                  )}
                >
                  <div className="min-w-0">
                    <p className="font-semibold tabular-nums text-foreground">
                      #{order.displayNumber}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {new Date(order.createdAt).toLocaleString('es-ES')} ·{' '}
                      {formatOrderOriginLabel({
                        source: order.source,
                        originSurface: order.originSurface,
                        originDeviceClass: order.originDeviceClass,
                        customerProfileId: order.customerProfileId,
                      })}
                    </p>
                    {order.assignedTo ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        A cargo de {order.assigneeName ?? 'un compañero'}
                        {order.assignedAt
                          ? ` · ${new Date(order.assignedAt).toLocaleString('es-ES')}`
                          : ''}
                      </p>
                    ) : (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Sin asignar
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Badge
                        variant="outline"
                        className={statusBadgeClass(order.status)}
                      >
                        {ORDER_STATUS_LABELS[order.status]}
                      </Badge>
                      <Badge variant="secondary">
                        {PAYMENT_STATUS_LABELS[order.paymentStatus]}
                      </Badge>
                      {order.source === 'public_qr'
                        ? (() => {
                            const qs = deriveQuoteBudgetStatus({
                              source: order.source,
                              quoteLegacyTotalOnly: order.quoteLegacyTotalOnly,
                              linesValuedAt: order.linesValuedAt,
                              customerAcceptedAt: order.customerAcceptedAt,
                              customerRejectedAt: order.customerRejectedAt,
                              quoteExpiresAt: order.quoteExpiresAt,
                            });
                            if (
                              qs === 'not_applicable' ||
                              qs === 'legacy'
                            ) {
                              return null;
                            }
                            return (
                              <Badge variant="outline" className="text-[10px]">
                                {QUOTE_BUDGET_STATUS_LABELS[qs]}
                              </Badge>
                            );
                          })()
                        : null}
                    </div>
                  </div>
                  <p className="shrink-0 max-w-[11rem] text-right text-sm font-semibold leading-snug">
                    {formatOrderAmount({
                      amount: order.totalAmount,
                      currency: order.currency,
                      source: order.source,
                      paymentStatus: order.paymentStatus,
                      orderStatus: order.status,
                      amountConfirmedAt: order.amountConfirmedAt,
                    })}
                  </p>
                </button>
                {canManage && !order.assignedTo ? (
                  <div className="mt-3">
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy}
                      onClick={() => void claimOrder(order.id)}
                    >
                      Me encargo
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
      ) : (
      <Card className="min-w-0 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => backToList()}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver a pedidos
          </Button>
          {detail ? (
            <p className="text-xs text-muted-foreground tabular-nums">
              #{detail.displayNumber}
            </p>
          ) : null}
        </div>

        {loadingDetail && (!detail || detail.items.length === 0) ? (
          <div className="space-y-4 py-2" aria-busy="true" aria-live="polite">
            {detail ? (
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {detail.source === 'public_qr' ? 'Solicitud' : 'Pedido'}
                </p>
                <h2 className="text-xl font-semibold tabular-nums">
                  #{detail.displayNumber}
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {formatOrderOriginLabel({
                    source: detail.source,
                    originSurface: detail.originSurface,
                    originDeviceClass: detail.originDeviceClass,
                    customerProfileId: detail.customerProfileId,
                  })}
                </p>
              </div>
            ) : null}
            <div className="space-y-3">
              <div className="h-16 animate-pulse rounded-lg bg-muted/60" />
              <div className="h-24 animate-pulse rounded-lg bg-muted/50" />
              <div className="h-24 animate-pulse rounded-lg bg-muted/40" />
            </div>
            <p className="text-center text-xs text-muted-foreground">
              Cargando líneas y detalle…
            </p>
          </div>
        ) : error && !detail ? (
          <div className="space-y-4 py-6 text-center">
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
            <p className="text-sm text-muted-foreground">
              No se ha podido cargar el detalle.
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => backToList()}>
              Volver a pedidos
            </Button>
          </div>
        ) : !detail ? (
          <div className="space-y-4 py-6 text-center">
            <p className="text-sm text-muted-foreground">
              No se ha podido cargar el detalle.
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => backToList()}>
              Volver a pedidos
            </Button>
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {detail.source === 'public_qr' ? 'Solicitud' : 'Pedido'}
              </p>
              <h2 className="text-xl font-semibold tabular-nums">
                #{detail.displayNumber}
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {formatOrderOriginLabel({
                  source: detail.source,
                  originSurface: detail.originSurface,
                  originDeviceClass: detail.originDeviceClass,
                  customerProfileId: detail.customerProfileId,
                })}{' '}
                · {new Date(detail.createdAt).toLocaleString('es-ES')}
              </p>
            </div>

            <div className="space-y-3 rounded-lg border border-border bg-muted/20 px-3 py-3">
              {detail.assignedTo ? (
                <p className="text-sm text-foreground">
                  A cargo de {detail.assigneeName ?? 'un compañero'}
                  {detail.assignedAt
                    ? ` desde ${new Date(detail.assignedAt).toLocaleString('es-ES')}`
                    : ''}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Este pedido aún no tiene responsable.
                </p>
              )}
              {canManage && !detail.assignedTo ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => void claimOrder(detail.id)}
                >
                  Me encargo
                </Button>
              ) : null}
              {canManage &&
              (detail.assignedTo === actorId || canSupervise) &&
              members.filter((m) => m.profileId !== actorId).length > 0 ? (
                <div className="flex flex-wrap items-end gap-2">
                  <label className="text-xs text-muted-foreground">
                    {detail.assignedTo === actorId ? 'Relevar a' : 'Reasignar a'}
                    <select
                      className="mt-1 block rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                      value={handoverTo}
                      onChange={(e) => setHandoverTo(e.target.value)}
                    >
                      <option value="">Elegir compañero</option>
                      {members
                        .filter((m) => m.profileId !== detail.assignedTo)
                        .map((m) => (
                          <option key={m.profileId} value={m.profileId}>
                            {m.displayName}
                          </option>
                        ))}
                    </select>
                  </label>
                  {detail.assignedTo === actorId ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy || !handoverTo}
                      onClick={() => void handoverOrder()}
                    >
                      Relevar
                    </Button>
                  ) : null}
                  {canSupervise ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy || !handoverTo}
                      onClick={() => void reassignOrder()}
                    >
                      Reasignar
                    </Button>
                  ) : null}
                </div>
              ) : null}
              {assignmentEvents.length > 0 ? (
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {assignmentEvents.map((event) => (
                    <li key={event.id}>
                      {event.action === 'claim'
                        ? `${event.toName ?? event.actorName} se encargó`
                        : event.action === 'handover'
                          ? `${event.fromName ?? 'Responsable'} relevó a ${event.toName ?? 'un compañero'}`
                          : `${event.actorName} reasignó a ${event.toName ?? 'un compañero'}`}
                      {event.createdAt
                        ? ` · ${new Date(event.createdAt).toLocaleString('es-ES')}`
                        : ''}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            {detail.source === 'public_qr' &&
            (detail.customerName || detail.customerPhone) ? (
              <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
                {detail.customerName ? (
                  <p className="text-sm font-medium text-foreground">
                    {detail.customerName}
                  </p>
                ) : null}
                {detail.customerPhone ? (
                  <p className="mt-0.5 text-sm tabular-nums text-foreground">
                    {detail.customerPhone}
                  </p>
                ) : null}
                {detail.customerNote ? (
                  <p className="mt-2 text-sm text-foreground">
                    <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Nota:{' '}
                    </span>
                    {detail.customerNote}
                  </p>
                ) : null}
              </div>
            ) : null}

            {detail.source === 'public_qr' && quoteStatus && quoteStatus !== 'not_applicable' ? (
              <div className="space-y-2 rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-foreground">
                    Valoración del pedido:
                  </span>
                  <Badge variant="outline" className="text-xs">
                    {QUOTE_BUDGET_STATUS_LABELS[quoteStatus]}
                  </Badge>
                  {detail.quoteVersion > 0 ? (
                    <span className="text-muted-foreground">
                      Versión {detail.quoteVersion}
                    </span>
                  ) : null}
                </div>
                {(detail.customerAcceptedAt || detail.customerRejectedAt) &&
                detail.quoteExpiresAt ? (
                  <p className="text-muted-foreground">
                    Caducidad del presupuesto expreso:{' '}
                    {new Date(detail.quoteExpiresAt).toLocaleString('es-ES')}
                  </p>
                ) : null}
                {detail.customerAcceptedAt ? (
                  <p className="text-emerald-800">
                    Aceptado:{' '}
                    {new Date(detail.customerAcceptedAt).toLocaleString('es-ES')}
                  </p>
                ) : null}
                {detail.customerRejectedAt ? (
                  <p className="text-rose-800">
                    Rechazado:{' '}
                    {new Date(detail.customerRejectedAt).toLocaleString('es-ES')}
                  </p>
                ) : null}
                {quoteStatus === 'valued_ready' ? (
                  <p className="text-emerald-900">
                    La valoración no implica cobro. Ya puedes pasar el pedido a
                    preparación. Comparte el seguimiento (/o); el presupuesto
                    expreso con aceptación es opcional.
                  </p>
                ) : null}
                {quoteEventsAvailable && quoteEvents.length > 0 ? (
                  <div className="mt-2 border-t border-border pt-2">
                    <p className="mb-1 font-medium text-foreground">
                      Historial de valoración / presupuesto
                    </p>
                    <ul className="max-h-40 space-y-1 overflow-y-auto text-[11px] text-muted-foreground">
                      {quoteEvents.map((ev) => (
                        <li key={ev.id} className="flex flex-wrap gap-x-2">
                          <span className="tabular-nums">
                            {new Date(ev.createdAt).toLocaleString('es-ES')}
                          </span>
                          <span>
                            {QUOTE_EVENT_TYPE_LABELS[ev.eventType] ??
                              ev.eventType}
                          </span>
                          <span>v{ev.quoteVersion}</span>
                          {ev.totalAmount != null ? (
                            <span className="tabular-nums">
                              {formatEuro(ev.totalAmount, detail.currency)}
                            </span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}

            {legacyTotalOnly ? (
              <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800">
                Pedido histórico: importe total confirmado (
                {formatEuro(detail.totalAmount, detail.currency)}) sin desglose
                por línea. No se modifica automáticamente.
              </p>
            ) : null}

            {detail.source === 'public_qr' &&
            detail.status === 'request_pending' &&
            amountPending &&
            !legacyTotalOnly ? (
              <p className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-xs text-violet-950">
                Indica disponibilidad y precio unitario de cada producto. El
                total se calcula automáticamente. El 0 € técnico no es un precio.
              </p>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">Estado operativo</p>
                <p className="mt-1 font-semibold">
                  {ORDER_STATUS_LABELS[detail.status]}
                </p>
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">Estado de pago</p>
                <p className="mt-1 font-semibold">
                  {PAYMENT_STATUS_LABELS[detail.paymentStatus]}
                </p>
              </div>
            </div>

            {showLineValuation ? (
              <div className="space-y-3">
                <p className="text-sm font-medium">Valoración por producto</p>
                <div className="overflow-x-auto rounded-lg border border-border">
                  <table className="min-w-full text-left text-sm">
                    <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">Producto</th>
                        <th className="px-3 py-2 font-medium">Cant.</th>
                        <th className="px-3 py-2 font-medium">Disponibilidad</th>
                        <th className="px-3 py-2 font-medium">P. unitario</th>
                        <th className="px-3 py-2 font-medium">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {detail.items.map((item) => {
                        const draft = lineDrafts[item.id] ?? {
                          availability: 'pending' as const,
                          unitPrice: '',
                          staffNote: '',
                        };
                        const unit = Number(
                          String(draft.unitPrice).trim().replace(',', '.')
                        );
                        const sub =
                          draft.availability === 'available' &&
                          Number.isFinite(unit) &&
                          unit > 0
                            ? Math.round(unit * item.quantity * 100) / 100
                            : null;
                        return (
                          <React.Fragment key={item.id}>
                            <tr>
                              <td className="px-3 py-2 align-top">
                                <p className="font-medium text-foreground">
                                  {item.productName}
                                </p>
                              </td>
                              <td className="px-3 py-2 align-top tabular-nums">
                                {item.quantity}
                              </td>
                              <td className="px-3 py-2 align-top">
                                <select
                                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                                  value={draft.availability}
                                  disabled={busy}
                                  onChange={(e) => {
                                    const availability = e.target
                                      .value as LineDraft['availability'];
                                    setLineDrafts((prev) => ({
                                      ...prev,
                                      [item.id]: {
                                        ...draft,
                                        availability,
                                        unitPrice:
                                          availability === 'unavailable'
                                            ? ''
                                            : draft.unitPrice,
                                      },
                                    }));
                                  }}
                                >
                                  <option value="pending">Pendiente</option>
                                  <option value="available">Disponible</option>
                                  <option value="unavailable">
                                    No disponible
                                  </option>
                                </select>
                              </td>
                              <td className="px-3 py-2 align-top">
                                <Input
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="0,00"
                                  disabled={
                                    busy || draft.availability !== 'available'
                                  }
                                  value={draft.unitPrice}
                                  onChange={(e) =>
                                    setLineDrafts((prev) => ({
                                      ...prev,
                                      [item.id]: {
                                        ...draft,
                                        unitPrice: e.target.value,
                                      },
                                    }))
                                  }
                                  className="h-8 w-[6.5rem] text-xs"
                                />
                              </td>
                              <td className="px-3 py-2 align-top tabular-nums text-xs font-medium">
                                {draft.availability === 'unavailable'
                                  ? '—'
                                  : sub != null
                                    ? formatEuro(sub, detail.currency)
                                    : '—'}
                              </td>
                            </tr>
                            <tr className="bg-muted/10">
                              <td colSpan={5} className="px-3 pb-3">
                                <label className="sr-only" htmlFor={`note-${item.id}`}>
                                  Observación {item.productName}
                                </label>
                                <Input
                                  id={`note-${item.id}`}
                                  type="text"
                                  maxLength={280}
                                  placeholder="Observación opcional"
                                  disabled={busy}
                                  value={draft.staffNote}
                                  onChange={(e) =>
                                    setLineDrafts((prev) => ({
                                      ...prev,
                                      [item.id]: {
                                        ...draft,
                                        staffNote: e.target.value,
                                      },
                                    }))
                                  }
                                  className="h-8 text-xs"
                                />
                              </td>
                            </tr>
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {valuationNeedsExplicitRevision({
                  source: detail.source,
                  customerAcceptedAt: detail.customerAcceptedAt,
                  status: detail.status,
                }) ? (
                  <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={confirmRevision}
                      disabled={busy}
                      onChange={(e) => setConfirmRevision(e.target.checked)}
                    />
                    <span>
                      Confirmar revisión: invalidará la aceptación del cliente y
                      creará una nueva versión del presupuesto (caducidad 72 h).
                    </span>
                  </label>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm font-semibold">
                    Total calculado:{' '}
                    {liveTotal != null
                      ? formatEuro(liveTotal, detail.currency)
                      : '—'}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy || liveTotal == null}
                    onClick={() => void confirmValuation()}
                  >
                    {detail.linesValuedAt
                      ? 'Actualizar valoración'
                      : 'Confirmar valoración'}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  El total lo calcula el servidor a partir de las líneas
                  disponibles. No se realiza ningún cobro al confirmar.
                </p>
              </div>
            ) : showKioskValuation && detail ? (
              <OrderKioskValuationSection
                pharmacyId={pharmacyId}
                detail={detail}
                onChanged={reloadDetail}
              />
            ) : (
              <div>
                <p className="mb-2 text-sm font-medium">Líneas</p>
                <ul className="space-y-2">
                  {detail.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-3 rounded-md bg-muted/40 px-3 py-2 text-sm"
                    >
                      <span className="min-w-0">
                        <span className="block break-words">
                          {item.quantity}× {item.productName}
                        </span>
                        {item.availabilityStatus === 'unavailable' ? (
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            (no disponible)
                          </span>
                        ) : null}
                        {(item.returnedQuantity ?? 0) > 0 ? (
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            ({item.returnedQuantity} de {item.quantity}{' '}
                            devuelta(s))
                          </span>
                        ) : null}
                        {detail.source !== 'public_qr' &&
                        isLineAwaitingValuation(item) ? (
                          <Badge
                            variant="outline"
                            className="mt-1 border-amber-200 bg-amber-50 text-[10px] text-amber-900"
                          >
                            Sin valorar
                          </Badge>
                        ) : null}
                        {item.quantity > 1 &&
                        !(
                          detail.source === 'public_qr' && amountPending
                        ) &&
                        !isLineAwaitingValuation(item) &&
                        !(
                          item.pricePending === false && item.unitPrice === 0
                        ) ? (
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            {formatEuro(item.unitPrice, detail.currency)} / ud.
                          </span>
                        ) : null}
                      </span>
                      <span className="shrink-0 font-medium">
                        {detail.source === 'public_qr' && amountPending
                          ? 'Pendiente'
                          : detail.source !== 'public_qr' &&
                              isLineAwaitingValuation(item)
                            ? formatOrderLinePriceLabel(item)
                            : detail.source !== 'public_qr' &&
                                item.pricePending === false &&
                                item.unitPrice === 0
                              ? formatOrderLinePriceLabel(item)
                              : formatEuro(item.lineTotal, detail.currency)}
                      </span>
                    </li>
                  ))}
                </ul>
                {legacyTotalOnly ? (
                  <p className="mt-3 text-sm font-semibold">
                    Total histórico:{' '}
                    {formatEuro(detail.totalAmount, detail.currency)}
                  </p>
                ) : detail.source !== 'public_qr' || detail.amountConfirmedAt ? (
                  <p className="mt-3 text-sm font-semibold">
                    Total:{' '}
                    {formatOrderAmount({
                      amount: detail.totalAmount,
                      currency: detail.currency,
                      source: detail.source,
                      paymentStatus: detail.paymentStatus,
                      orderStatus: detail.status,
                      amountConfirmedAt: detail.amountConfirmedAt,
                    })}
                  </p>
                ) : null}
              </div>
            )}

            {detail.source === 'public_qr' &&
            canMutate &&
            detail.status !== 'cancelled' ? (
              <div className="space-y-2">
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  disabled={busy}
                  onClick={() => void copyTrackingLink()}
                >
                  Copiar enlace de seguimiento
                </Button>
                <p className="text-xs text-muted-foreground">
                  Enlace /o para que el cliente consulte estado, importes y
                  recogida sin registro. No se envía automáticamente.
                </p>
                {trackingLinkUrl ? (
                  <p className="break-all rounded-md bg-muted/40 px-2 py-1 font-mono text-[11px] text-foreground">
                    {trackingLinkUrl}
                  </p>
                ) : null}
              </div>
            ) : null}

            {showQuoteLink ? (
              <div className="space-y-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => void copyQuoteLink()}
                >
                  Solicitar aceptación (presupuesto expreso)
                </Button>
                <p className="text-xs text-muted-foreground">
                  Solo si necesitas que el cliente acepte o rechace antes de
                  continuar. No es necesario en pedidos ordinarios de recogida.
                  No se envía automáticamente; regenerar no amplía la caducidad.
                </p>
                {quoteLinkUrl ? (
                  <p className="break-all rounded-md bg-muted/40 px-2 py-1 font-mono text-[11px] text-foreground">
                    {quoteLinkUrl}
                  </p>
                ) : null}
              </div>
            ) : null}

            {showWhatsApp ? (
              <div className="space-y-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={openWhatsApp}
                >
                  <MessageCircle className="mr-2 h-4 w-4" />
                  Avisar al cliente por WhatsApp
                </Button>
                <p className="text-xs text-muted-foreground">
                  Abre WhatsApp con un mensaje editable. No se envía solo ni se
                  marca como enviado.
                </p>
                {whatsappError ? (
                  <p className="text-sm text-red-700" role="alert">
                    {whatsappError}
                  </p>
                ) : null}
              </div>
            ) : null}

            {canMutate ? (
              <div className="space-y-4 border-t border-border pt-4">
                {showModify && detail ? (
                  <OrderModifySection
                    pharmacyId={pharmacyId}
                    detail={detail}
                    onChanged={reloadDetail}
                  />
                ) : null}
                <div>
                  <p className="mb-2 text-sm font-medium">
                    Cambiar estado operativo
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {statusOptions.map((next) => (
                      <Button
                        key={next}
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void changeStatus(next)}
                      >
                        {ORDER_STATUS_LABELS[next]}
                      </Button>
                    ))}
                    {statusOptions.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Sin transiciones disponibles.
                      </p>
                    ) : null}
                  </div>
                  {detail.source === 'public_qr' &&
                  detail.status === 'request_pending' &&
                  !statusOptions.includes('preparing') ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      {detail.customerRejectedAt
                        ? '«En preparación» está bloqueado: el cliente rechazó este presupuesto.'
                        : '«En preparación» está bloqueado hasta confirmar la valoración del pedido. Los pedidos ordinarios no requieren una segunda aceptación del cliente.'}
                    </p>
                  ) : null}
                </div>
                <div>
                  <p className="mb-2 text-sm font-medium">Cambiar estado de pago</p>
                  <div className="flex flex-wrap gap-2">
                    {nextPaymentStatusOptionsForOrder({
                      source: detail.source,
                      paymentStatus: detail.paymentStatus,
                      totalAmount: detail.totalAmount,
                      orderStatus: detail.status,
                      amountConfirmedAt: detail.amountConfirmedAt,
                    }).map((next) => (
                      <Button
                        key={next}
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => void changePayment(next)}
                      >
                        {PAYMENT_STATUS_LABELS[next]}
                      </Button>
                    ))}
                  </div>
                  {amountPending ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Confirma la valoración antes de poder marcar «Cobrado».
                    </p>
                  ) : null}
                  {pendingPriceCount > 0 ? (
                    <p className="mt-2 text-xs text-amber-900">
                      Hay {pendingPriceCount} línea(s) sin valorar: valóralas
                      antes de pasar a «Listo», «Entregado» o «Cobrado».
                    </p>
                  ) : null}
                </div>
                {detail &&
                (showReturn || (detail.returns?.length ?? 0) > 0) ? (
                  <OrderReturnSection
                    pharmacyId={pharmacyId}
                    detail={detail}
                    onChanged={reloadDetail}
                    onValuationRequired={(msg) =>
                      toast.error('Faltan precios por valorar', {
                        description: msg,
                        duration: 8000,
                      })
                    }
                  />
                ) : null}
              </div>
            ) : canManage && detail.assignedTo && detail.assignedTo !== actorId ? (
              <p className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                Este pedido está a cargo de {detail.assigneeName ?? 'otra persona'}.
                Solo el responsable o la supervisión pueden modificarlo.
              </p>
            ) : (
              <p className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                Tu rol puede ver pedidos, pero no cambiar estados
                (`orders.manage`).
              </p>
            )}

            {message ? (
              <p className="text-sm text-emerald-700">{message}</p>
            ) : null}
            {error ? <p className="text-sm text-red-700">{error}</p> : null}
          </div>
        )}
      </Card>
      )}
    </div>
  );
}
