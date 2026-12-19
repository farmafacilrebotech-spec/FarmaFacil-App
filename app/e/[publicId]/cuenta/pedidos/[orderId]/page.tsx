import Link from 'next/link';
import { notFound } from 'next/navigation';

import { CustomerShell } from '@/components/customer/customer-shell';
import { Button } from '@/components/ui/button';
import {
  customerOrderStatusLabel,
  customerPaymentStatusLabel,
  formatCustomerOrderAmount,
} from '@/lib/customer/order-display';
import { getCustomerOrderDetail } from '@/lib/customer/queries';
import { requireCustomerForPublicId } from '@/lib/customer/require-customer';
import {
  classifyOrderLinePrice,
  formatOrderLineAmountLabel,
} from '@/lib/catalog/price-display';
import { computePublicOrderMoneySummary } from '@/lib/orders/public-order-view';
import { resolvePublicEntrypoint } from '@/lib/kiosk/resolve-public-entrypoint';

export const dynamic = 'force-dynamic';

function formatDate(iso: string) {
  try {
    return new Intl.DateTimeFormat('es-ES', {
      dateStyle: 'medium',
      timeStyle: 'short',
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

export default async function CustomerOrderDetailPage({
  params,
}: {
  params: { publicId: string; orderId: string };
}) {
  const publicId = params.publicId;
  const orderId = params.orderId;
  const entry = await resolvePublicEntrypoint(publicId);
  await requireCustomerForPublicId(publicId);

  const result = await getCustomerOrderDetail(orderId);
  if (!result.ok) {
    if (result.code === 'not_found') notFound();
    return (
      <CustomerShell
        publicId={publicId}
        pharmacyLabel={entry.ok ? entry.pharmacyName : null}
        pharmacyLogoUrl={entry.ok ? entry.logoUrl : null}
        title="Pedido"
        showInstallHint={false}
      >
        <p className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {result.error}
        </p>
        <Button asChild variant="outline" className="mt-4">
          <Link href={`/e/${publicId}/cuenta/pedidos`}>Volver a Mis pedidos</Link>
        </Button>
      </CustomerShell>
    );
  }

  const order = result.order;
  // Aislamiento: no mostrar pedido de otra farmacia bajo este publicId.
  if (
    entry.ok &&
    entry.pharmacyId &&
    order.pharmacyId !== entry.pharmacyId
  ) {
    notFound();
  }
  const money = computePublicOrderMoneySummary({
    totalAmount: order.totalAmount,
    paymentStatus: order.paymentStatus,
    returns: {
      hasReturns: order.returns.hasReturns,
      returnedAmount: order.returns.returnedAmount,
      kind: order.returns.kind ?? undefined,
    },
  });
  const amountLabel = formatCustomerOrderAmount({
    amount: order.totalAmount,
    currency: order.currency,
    source: order.source,
    paymentStatus: order.paymentStatus,
    orderStatus: order.status,
    amountConfirmedAt: order.amountConfirmedAt,
  });

  return (
    <CustomerShell
      publicId={publicId}
      pharmacyLabel={entry.ok ? entry.pharmacyName : null}
      pharmacyLogoUrl={entry.ok ? entry.logoUrl : null}
      title={`Pedido #${order.displayNumber}`}
      showInstallHint={false}
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
          <div className="flex items-start gap-3">
            {order.pharmacyLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={order.pharmacyLogoUrl}
                alt=""
                width={48}
                height={48}
                className="h-12 w-12 shrink-0 rounded-xl bg-white object-contain ring-1 ring-slate-100"
              />
            ) : null}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-foreground">
                {order.pharmacyName || 'Farmacia'}
              </p>
              <p className="text-xs text-muted-foreground">
                {formatDate(order.createdAt)}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground">
                  {customerOrderStatusLabel(order.status)}
                </span>
                <span className="rounded-full bg-[#1ABBB3]/10 px-2.5 py-0.5 text-xs font-medium text-[#0B6F6A]">
                  {customerPaymentStatusLabel(order.paymentStatus)}
                </span>
              </div>
            </div>
          </div>

          <dl className="mt-4 grid gap-2 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Importe</dt>
              <dd className="font-medium text-foreground">{amountLabel}</dd>
            </div>
            {money.hasReturns ? (
              <>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Devuelto</dt>
                  <dd className="text-foreground">
                    {formatMoney(money.returnedAmount, order.currency)}
                    {money.returnKind === 'total'
                      ? ' · total'
                      : money.returnKind === 'partial'
                        ? ' · parcial'
                        : ''}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Neto</dt>
                  <dd className="font-medium text-foreground">
                    {formatMoney(money.netAmount, order.currency)}
                  </dd>
                </div>
              </>
            ) : null}
          </dl>
        </div>

        <section className="rounded-2xl border border-border bg-card p-5 shadow-soft">
          <h2 className="text-sm font-semibold text-foreground">Productos</h2>
          {order.items.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Este pedido no tiene líneas.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {order.items.map((item) => {
                const kind = classifyOrderLinePrice({
                  unitPrice: item.unitPrice,
                  pricePending: item.pricePending,
                });
                const priceLabel = formatOrderLineAmountLabel(
                  {
                    unitPrice: item.unitPrice,
                    lineTotal: item.lineTotal,
                    pricePending: item.pricePending,
                  },
                  (n) => formatMoney(n, order.currency)
                );
                const returned = item.returnedQuantity > 0;
                return (
                  <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-foreground">
                          {item.productName}
                        </p>
                        {item.brand ? (
                          <p className="text-xs text-muted-foreground">
                            {item.brand}
                          </p>
                        ) : null}
                        <p className="mt-1 text-xs text-muted-foreground">
                          {item.quantity}{' '}
                          {item.quantity === 1 ? 'unidad' : 'unidades'}
                          {returned
                            ? ` · ${item.returnedQuantity} devuelta${item.returnedQuantity === 1 ? '' : 's'}`
                            : ''}
                          {kind === 'estimated' ? ' · precio orientativo' : ''}
                        </p>
                      </div>
                      <p className="shrink-0 text-sm font-medium text-foreground">
                        {priceLabel}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <Button asChild variant="outline" className="w-full">
          <Link href={`/e/${publicId}/cuenta/pedidos`}>Volver a Mis pedidos</Link>
        </Button>
      </div>
    </CustomerShell>
  );
}
