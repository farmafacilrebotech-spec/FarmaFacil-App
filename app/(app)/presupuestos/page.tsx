import Link from 'next/link';
import { FileStack } from 'lucide-react';

import { PageHeader } from '@/components/shared/page-header';
import { QuotesPanel } from '@/components/tarifas/quotes-panel';
import { Button } from '@/components/ui/button';
import {
  canManageCommercialQuotes,
  listCommercialQuotes,
} from '@/lib/commercial/quote-queries';
import {
  COMMERCIAL_QUOTE_STATUSES,
  COMMERCIAL_QUOTE_STATUS_LABELS,
  type CommercialQuoteStatus,
} from '@/lib/commercial/quote-types';
import { getCommercialEmailSendReadiness } from '@/app/(app)/tarifas/quote-actions';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 20;

type SearchParams = { q?: string; status?: string; page?: string };

function buildQuery(params: {
  q?: string;
  status?: string;
  page?: number;
}): string {
  const sp = new URLSearchParams();
  if (params.q) sp.set('q', params.q);
  if (params.status) sp.set('status', params.status);
  if (params.page && params.page > 1) sp.set('page', String(params.page));
  return sp.toString();
}

export default async function PresupuestosPage({
  searchParams,
}: {
  searchParams?: SearchParams;
}) {
  const canManage = await canManageCommercialQuotes();

  const q = (searchParams?.q ?? '').trim();
  const status = COMMERCIAL_QUOTE_STATUSES.includes(
    searchParams?.status as CommercialQuoteStatus
  )
    ? (searchParams?.status as CommercialQuoteStatus)
    : '';
  const requestedPage = Math.max(1, Number(searchParams?.page) || 1);

  if (!canManage) {
    return (
      <div className="mx-auto w-full max-w-7xl min-w-0 space-y-6">
        <PageHeader
          title="Presupuestos"
          description="Presupuestos comerciales guardados desde el simulador."
        />
        <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
          <FileStack className="mt-0.5 h-5 w-5 shrink-0" />
          <p>
            Necesitas permiso de presupuestos comerciales para ver este
            módulo.
          </p>
        </div>
      </div>
    );
  }

  const [quotesResult, emailReadiness] = await Promise.all([
    listCommercialQuotes(),
    getCommercialEmailSendReadiness(),
  ]);

  const all = quotesResult.ok ? quotesResult.quotes : [];
  const needle = q.toLowerCase();
  const filtered = all.filter((row) => {
    if (status && row.status !== status) return false;
    if (!needle) return true;
    return [
      row.referenceCode,
      row.pharmacyName,
      row.prospectName,
      row.contactName,
      row.contactEmail,
    ]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(needle));
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
  const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const detailQuery = buildQuery({ q, status, page });

  return (
    <div className="mx-auto w-full max-w-7xl min-w-0 space-y-6">
      <PageHeader
        title="Presupuestos"
        description="Presupuestos comerciales guardados. Abre la ficha para descargar, imprimir, enviar o aceptar. Aceptar no firma contrato ni activa servicios."
        actions={
          <Button
            asChild
            size="sm"
            className="bg-teal-600 text-white hover:bg-teal-700"
          >
            <Link href="/tarifas?tab=simulador">+ Nuevo presupuesto</Link>
          </Button>
        }
      />

      <form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4"
      >
        <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-xs text-muted-foreground">
          Buscar
          <input
            name="q"
            defaultValue={q}
            placeholder="Cliente, referencia o email"
            className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Estado
          <select
            name="status"
            defaultValue={status}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground"
          >
            <option value="">Todos</option>
            {COMMERCIAL_QUOTE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {COMMERCIAL_QUOTE_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" size="sm">
          Filtrar
        </Button>
        {q || status ? (
          <Button asChild type="button" variant="ghost" size="sm">
            <Link href="/presupuestos">Limpiar</Link>
          </Button>
        ) : null}
      </form>

      <QuotesPanel
        quotes={rows}
        loadError={quotesResult.ok ? null : quotesResult.error}
        emailReady={emailReadiness.canSend}
        emailMissing={emailReadiness.missing}
        detailQuery={detailQuery}
        showIntro={false}
      />

      {totalPages > 1 ? (
        <nav
          className="flex items-center justify-between text-sm text-muted-foreground"
          aria-label="Paginación"
        >
          <span>
            Página {page} de {totalPages} · {filtered.length} presupuestos
          </span>
          <div className="flex gap-2">
            {page > 1 ? (
              <Button asChild variant="outline" size="sm">
                <Link href={`/presupuestos?${buildQuery({ q, status, page: page - 1 })}`}>
                  Anterior
                </Link>
              </Button>
            ) : null}
            {page < totalPages ? (
              <Button asChild variant="outline" size="sm">
                <Link href={`/presupuestos?${buildQuery({ q, status, page: page + 1 })}`}>
                  Siguiente
                </Link>
              </Button>
            ) : null}
          </div>
        </nav>
      ) : null}
    </div>
  );
}
