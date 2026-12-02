'use client';

import { BrandLogo } from '@/components/brand';
import { ScannableQr } from '@/components/kiosk/scannable-qr';
import {
  PRICE_COPY,
  formatLinePriceLabel,
  isPricePending,
} from '@/lib/catalog/price-display';
import { orderLineUnitHint } from '@/lib/orders/order-line-amount-display';
import { formatEuro } from '@/lib/orders/labels';

export type KioskTicketData = {
  displayNumber: string;
  pharmacyName: string;
  totalAmount: number;
  currency: string;
  paymentStatus: string;
  items: Array<{
    productName: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
  /** URL opaca /o/{token} para el QR. */
  accessUrl?: string | null;
  createdLabel?: string;
};

/**
 * Vista de ticket (pantalla + CSS @media print).
 * Alineada con el ticket térmico: logo → FARMAFÁCIL → farmacia → Pedido →
 * líneas → TOTAL / SUBTOTAL / PENDIENTE DE VALORACIÓN → pago → QR → gracias.
 */
export function KioskOrderTicket({ ticket }: { ticket: KioskTicketData }) {
  const pendingFlags = ticket.items.map((item) =>
    isPricePending(item.unitPrice)
  );
  const hasPending = pendingFlags.some(Boolean);
  const allPending =
    ticket.items.length > 0 && pendingFlags.every(Boolean);
  const valuedSubtotal = ticket.items
    .filter((item) => !isPricePending(item.unitPrice))
    .reduce((sum, item) => sum + item.lineTotal, 0);
  const unpaid = ticket.paymentStatus === 'unpaid' || !ticket.paymentStatus;
  const money = (n: number) => formatEuro(n, ticket.currency);

  return (
    <div
      id="kiosk-order-ticket"
      className="rounded-3xl bg-white px-7 py-6 text-[#0B0B0B] shadow-lg print:rounded-none print:px-6 print:shadow-none"
    >
      <div className="border-b border-dashed border-slate-300 pb-4 text-center">
        <div className="flex justify-center">
          <BrandLogo size={72} />
        </div>
        <p className="mt-2 text-sm font-bold tracking-wide text-[#0B0B0B]">
          FARMAFÁCIL
        </p>
        <p className="mt-1 text-base font-normal text-slate-700">
          {ticket.pharmacyName}
        </p>
        <p className="mt-3 text-3xl font-bold tracking-tight">
          Pedido {ticket.displayNumber}
        </p>
      </div>

      <ul className="mt-4 space-y-3 border-b border-dashed border-slate-300 pb-4">
        {ticket.items.map((item, idx) => {
          const pending = isPricePending(item.unitPrice);
          const unitHint = !pending
            ? orderLineUnitHint(item, money)
            : null;
          return (
            <li key={`${item.productName}-${idx}`} className="text-base">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0 flex-1 break-words font-medium">
                  {item.quantity}× {item.productName}
                </span>
                <span className="shrink-0 font-semibold">
                  {pending
                    ? formatLinePriceLabel(item.unitPrice)
                    : money(item.lineTotal)}
                </span>
              </div>
              {unitHint ? (
                <p className="mt-0.5 text-sm text-slate-500">{unitHint}</p>
              ) : null}
            </li>
          );
        })}
      </ul>

      <div className="mt-4 space-y-2">
        {allPending ? (
          <p className="text-center text-xl font-bold uppercase tracking-wide">
            Pendiente de valoración
          </p>
        ) : hasPending ? (
          <>
            <div className="flex items-center justify-between text-lg font-bold">
              <span>SUBTOTAL</span>
              <span>{money(valuedSubtotal)}</span>
            </div>
            <p className="text-center text-sm font-medium text-amber-800">
              {PRICE_COPY.definitivePending}
            </p>
          </>
        ) : (
          <div className="flex items-center justify-between text-xl font-bold">
            <span>TOTAL</span>
            <span>{money(ticket.totalAmount)}</span>
          </div>
        )}
      </div>

      {unpaid ? (
        <div className="mt-5 rounded-2xl bg-amber-50 px-4 py-4 text-center">
          <p className="text-lg font-bold text-amber-900">
            Pago pendiente en mostrador
          </p>
        </div>
      ) : null}

      {ticket.accessUrl ? (
        <div className="mt-6 flex flex-col items-center gap-3">
          <ScannableQr value={ticket.accessUrl} size={200} />
          <p className="text-center text-base font-medium text-slate-700">
            Escanea para consultar el estado de tu pedido
          </p>
        </div>
      ) : (
        <p className="mt-6 text-center text-sm text-amber-800">
          El enlace seguro de seguimiento no está disponible en este momento.
          El ticket se imprimirá sin QR.
        </p>
      )}

      <p className="mt-5 text-center text-sm text-slate-600">
        Gracias por confiar en tu farmacia
      </p>

      {ticket.createdLabel ? (
        <p className="mt-4 text-center text-xs text-slate-400">
          {ticket.createdLabel}
        </p>
      ) : null}
    </div>
  );
}
