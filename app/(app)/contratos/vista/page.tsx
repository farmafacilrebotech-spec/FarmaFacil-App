import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, FileText } from 'lucide-react';

import { PageHeader } from '@/components/shared/page-header';
import { ContractPreviewView } from '@/components/contracts/contract-preview-view';
import { getContractEmailSendReadiness } from '@/app/(app)/contratos/actions';
import { canManageCommercialContracts } from '@/lib/contracts/queries';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ContratoVistaPage({
  searchParams,
}: {
  searchParams?: { quoteId?: string };
}) {
  const quoteId = String(searchParams?.quoteId ?? '').trim();
  if (!UUID_RE.test(quoteId)) notFound();

  const canManage = await canManageCommercialContracts();
  const emailReadiness = await getContractEmailSendReadiness();

  const backLink = (
    <Link
      href="/contratos"
      className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
    >
      <ArrowLeft className="h-3.5 w-3.5" /> Contratos
    </Link>
  );

  if (!canManage) {
    return (
      <div className="mx-auto w-full max-w-5xl min-w-0 space-y-6">
        {backLink}
        <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
          <FileText className="mt-0.5 h-5 w-5 shrink-0" />
          <p>Necesitas permiso de contratos comerciales para ver esta ficha.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl min-w-0 space-y-6">
      {backLink}
      <PageHeader
        title="Vista previa del contrato"
        description="Documento corporativo completo. Borrador: sin firma, sin cobros y sin activación automática."
      />
      <ContractPreviewView
        quoteId={quoteId}
        canManage={canManage}
        emailReady={emailReadiness.ready}
        emailMissing={emailReadiness.missing}
      />
    </div>
  );
}
