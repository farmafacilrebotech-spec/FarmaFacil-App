import * as React from 'react';
import Link from 'next/link';
import { FileStack } from 'lucide-react';

import type { CommercialQuoteListItem } from '@/lib/commercial/quote-types';
import { COMMERCIAL_QUOTE_STATUS_LABELS } from '@/lib/commercial/quote-types';
import { formatCentsEur } from '@/lib/tarifas';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

/**
 * Listado de presupuestos. El detalle y las acciones viven en
 * `/presupuestos/[quoteId]` (QuoteDetailView).
 */
export function QuotesPanel({
  quotes,
  loadError,
  emailReady = true,
  emailMissing = [],
  detailQuery = '',
  showIntro = true,
}: {
  quotes: CommercialQuoteListItem[];
  loadError?: string | null;
  emailReady?: boolean;
  emailMissing?: string[];
  /** Query string (sin «?») que se añade al enlace de ficha para volver al listado filtrado. */
  detailQuery?: string;
  showIntro?: boolean;
}) {
  const suffix = detailQuery ? `?${detailQuery}` : '';

  return (
    <div className="space-y-6">
      {showIntro ? (
        <Card className="flex flex-col items-start gap-3 p-5 shadow-soft sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-foreground">
              Presupuestos guardados
            </h3>
            <p className="max-w-2xl text-sm text-muted-foreground">
              Borradores, enviados, aceptados y rechazados con snapshot de
              importes. La aceptación no firma ni activa servicios. Abre la
              ficha para descargar, enviar o aceptar.
            </p>
            {!emailReady ? (
              <p className="text-xs text-amber-800 dark:text-amber-200">
                Envío por email no disponible. Falta configurar:{' '}
                {(emailMissing.length
                  ? emailMissing
                  : ['RESEND_API_KEY', 'EMAIL_FROM']
                ).join(', ')}
                . No se enviará ningún correo hasta entonces; la descarga del
                presupuesto sí está disponible.
              </p>
            ) : null}
          </div>
          <Button
            asChild
            size="sm"
            className="shrink-0 bg-teal-600 text-white hover:bg-teal-700"
          >
            <Link href="/tarifas?tab=simulador">+ Nuevo presupuesto</Link>
          </Button>
        </Card>
      ) : null}

      <Card className="overflow-hidden shadow-soft">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="px-4 py-3 font-medium text-muted-foreground">
                  Cliente / farmacia
                </th>
                <th className="px-4 py-3 font-medium text-muted-foreground">
                  Plan
                </th>
                <th className="px-4 py-3 font-medium text-muted-foreground">
                  Modalidad
                </th>
                <th className="px-4 py-3 font-medium text-muted-foreground">
                  Total año 1
                </th>
                <th className="px-4 py-3 font-medium text-muted-foreground">
                  Estado
                </th>
                <th className="px-4 py-3 font-medium text-muted-foreground">
                  Actualizado
                </th>
                <th className="px-4 py-3 text-right font-medium text-muted-foreground">
                  Ficha
                </th>
              </tr>
            </thead>
            <tbody>
              {loadError ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-10 text-center text-sm text-destructive"
                  >
                    {loadError}
                  </td>
                </tr>
              ) : quotes.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-16">
                    <div className="flex flex-col items-center justify-center gap-3 text-center">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
                        <FileStack className="h-5 w-5 text-muted-foreground" />
                      </div>
                      <div className="space-y-1">
                        <p className="text-sm font-medium text-foreground">
                          Sin presupuestos almacenados
                        </p>
                        <p className="max-w-md text-sm text-muted-foreground">
                          Guarda una propuesta desde el simulador asociando
                          farmacia y persona de contacto.
                        </p>
                      </div>
                    </div>
                  </td>
                </tr>
              ) : (
                quotes.map((q) => (
                  <tr
                    key={q.id}
                    className="border-b border-border/70 last:border-0 hover:bg-muted/30"
                  >
                    <td className="px-4 py-2.5">
                      <Link
                        href={`/presupuestos/${q.id}${suffix}`}
                        className="font-medium text-foreground underline-offset-2 hover:text-primary hover:underline"
                      >
                        {q.pharmacyName || q.prospectName || '—'}
                      </Link>
                      <div className="text-xs text-muted-foreground">
                        {q.referenceCode ?? q.id.slice(0, 8)}
                        {q.snapshot?.internalTestSimulation
                          ? ' · Farmacia de pruebas internas'
                          : ''}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      {q.snapshot?.planName ||
                        q.commercialSkuKey.replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-2.5">
                      {q.billingInterval === 'monthly' ? 'Mensual' : 'Anual'}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {formatCentsEur(q.firstYearGrossCents)}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant="outline">
                        {COMMERCIAL_QUOTE_STATUS_LABELS[q.status]}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {formatDate(q.updatedAt)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Link
                        href={`/presupuestos/${q.id}${suffix}`}
                        className="text-sm font-medium text-primary hover:underline"
                      >
                        Abrir ficha
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function formatDate(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('es-ES');
}
