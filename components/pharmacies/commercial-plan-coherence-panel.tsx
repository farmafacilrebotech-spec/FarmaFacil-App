import * as React from 'react';
import Link from 'next/link';

import { commercialPlanLabel } from '@/lib/commercial/commercial-plan-labels';
import { COMMERCIAL_QUOTE_STATUS_LABELS } from '@/lib/commercial/quote-types';
import type { CommercialQuoteListItem } from '@/lib/commercial/quote-types';
import type { LaunchSeatDetail } from '@/lib/pharmacies/launch-seats';

function quotePlanLabel(q: CommercialQuoteListItem): string {
  return q.snapshot?.planName || commercialPlanLabel(q.commercialSkuKey);
}

/**
 * Coherencia comercial: cuatro conceptos distintos que NO se mezclan.
 * Solo lectura. No reserva plaza ni cambia el plan.
 */
export function CommercialPlanCoherencePanel({
  pharmacyId,
  pharmacyName,
  activePlanLabel,
  quotes,
  quotesAvailable,
  launchSeat,
}: {
  pharmacyId: string;
  pharmacyName: string;
  /** Plan activo de la farmacia (pharmacy.plan). */
  activePlanLabel: string;
  quotes: CommercialQuoteListItem[];
  /** false = sin permiso o error al cargar presupuestos. */
  quotesAvailable: boolean;
  launchSeat: LaunchSeatDetail | null;
}) {
  const latestQuote =
    quotes.find((q) => q.pharmacyId === pharmacyId && q.status !== 'cancelled') ??
    null;

  const hasActiveSeat = launchSeat?.rawStatus === 'active';
  const quoteIsLaunch = latestQuote?.snapshot?.cohortPricing === 'launch_2027';
  const suggestedForSeat =
    !hasActiveSeat && latestQuote && quoteIsLaunch
      ? quotePlanLabel(latestQuote)
      : null;

  const quotesHref = `/presupuestos?q=${encodeURIComponent(pharmacyName)}`;

  const items: Array<{ key: string; label: string; value: React.ReactNode; hint?: string }> = [
    {
      key: 'active',
      label: 'Plan activo',
      value: activePlanLabel || 'Ninguno',
      hint: 'El plan que tiene hoy la farmacia.',
    },
    {
      key: 'quoted',
      label: 'Plan presupuestado',
      value: !quotesAvailable ? (
        <span className="text-muted-foreground">
          Sin acceso a presupuestos.{' '}
          <Link href={quotesHref} className="text-primary hover:underline">
            Ver presupuestos
          </Link>
        </span>
      ) : latestQuote ? (
        <>
          {quotePlanLabel(latestQuote)}{' '}
          <span className="text-xs font-normal text-muted-foreground">
            · {latestQuote.referenceCode ?? latestQuote.id.slice(0, 8)} ·{' '}
            {COMMERCIAL_QUOTE_STATUS_LABELS[latestQuote.status]}
          </span>
        </>
      ) : (
        <span className="text-muted-foreground">
          Sin presupuesto vigente.{' '}
          <Link href={quotesHref} className="text-primary hover:underline">
            Ver presupuestos
          </Link>
        </span>
      ),
      hint: 'Último presupuesto no anulado de esta farmacia.',
    },
    {
      key: 'reserved',
      label: 'Plan promocional reservado',
      value: hasActiveSeat ? (
        launchSeat?.planLabel || '—'
      ) : (
        <span className="text-muted-foreground">Sin plaza reservada</span>
      ),
      hint: 'Plaza de lanzamiento 2027 realmente reservada.',
    },
    {
      key: 'suggested',
      label: 'Plan sugerido para reservar',
      value: hasActiveSeat ? (
        <span className="text-muted-foreground">Ya reservado</span>
      ) : suggestedForSeat ? (
        suggestedForSeat
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
      hint: 'Deducido del presupuesto «Lanzamiento 2027». Es solo una sugerencia: no reserva nada.',
    },
  ];

  return (
    <div
      className="rounded-xl border border-border bg-card p-5 shadow-soft"
      data-testid="commercial-plan-coherence"
    >
      <p className="text-sm font-medium text-foreground">
        Coherencia comercial
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        Cuatro conceptos distintos. Presupuestar o sugerir no activa el plan
        ni reserva plaza promocional.
      </p>
      <dl className="mt-3 grid gap-3 sm:grid-cols-2">
        {items.map((it) => (
          <div
            key={it.key}
            className="rounded-lg border border-border/70 bg-muted/20 px-3 py-2"
          >
            <dt className="text-xs font-medium text-muted-foreground">
              {it.label}
            </dt>
            <dd className="mt-0.5 text-sm font-medium text-foreground">
              {it.value}
            </dd>
            {it.hint ? (
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {it.hint}
              </p>
            ) : null}
          </div>
        ))}
      </dl>
    </div>
  );
}
