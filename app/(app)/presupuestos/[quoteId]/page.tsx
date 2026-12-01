import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, FileStack } from 'lucide-react';

import { PageHeader } from '@/components/shared/page-header';
import { QuoteDetailView } from '@/components/tarifas/quote-detail-view';
import {
  canManageCommercialQuotes,
  getCommercialQuoteById,
} from '@/lib/commercial/quote-queries';
import { getCommercialEmailSendReadiness } from '@/app/(app)/tarifas/quote-actions';

/** PDF HTML→Chromium en Vercel (cold start + render). */
export const maxDuration = 120;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PresupuestoDetailPage({
  params,
  searchParams,
}: {
  params: { quoteId: string };
  searchParams?: { q?: string; status?: string; page?: string };
}) {
  const sp = new URLSearchParams();
  if (searchParams?.q) sp.set('q', searchParams.q);
  if (searchParams?.status) sp.set('status', searchParams.status);
  if (searchParams?.page) sp.set('page', searchParams.page);
  const qs = sp.toString();
  const backHref = qs ? `/presupuestos?${qs}` : '/presupuestos';

  const backLink = (
    <Link
      href={backHref}
      className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
    >
      <ArrowLeft className="h-3.5 w-3.5" /> Presupuestos
    </Link>
  );

  if (!UUID_RE.test(params.quoteId)) notFound();

  const canManage = await canManageCommercialQuotes();
  if (!canManage) {
    return (
      <div className="mx-auto w-full max-w-5xl min-w-0 space-y-6">
        {backLink}
        <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
          <FileStack className="mt-0.5 h-5 w-5 shrink-0" />
          <p>
            Necesitas permiso de presupuestos comerciales para ver esta ficha.
          </p>
        </div>
      </div>
    );
  }

  const [quoteResult, emailReadiness] = await Promise.all([
    getCommercialQuoteById(params.quoteId),
    getCommercialEmailSendReadiness(),
  ]);

  if (!quoteResult.ok) {
    if (quoteResult.notFound) notFound();
    return (
      <div className="mx-auto w-full max-w-5xl min-w-0 space-y-6">
        {backLink}
        <p className="text-sm text-destructive">{quoteResult.error}</p>
      </div>
    );
  }

  const quote = quoteResult.quote;
  const title = `Presupuesto ${quote.referenceCode ?? quote.id.slice(0, 8)}`;

  return (
    <div className="mx-auto w-full max-w-5xl min-w-0 space-y-6">
      {backLink}
      <PageHeader
        title={title}
        description="Ficha del presupuesto: documento corporativo, importes, historial y envíos."
      />
      <QuoteDetailView
        quote={quote}
        canManage={canManage}
        emailReady={emailReadiness.canSend}
        emailMissing={emailReadiness.missing}
        emailDryRun={emailReadiness.dryRun}
      />
    </div>
  );
}
