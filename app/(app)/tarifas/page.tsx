import { Calculator } from 'lucide-react';

import { PageHeader } from '@/components/shared/page-header';
import { TarifasWorkspace } from '@/components/tarifas/tarifas-workspace';
import { Badge } from '@/components/ui/badge';

/** PDF HTML→Chromium en Vercel (cold start + render). */
export const maxDuration = 120;
export const runtime = 'nodejs';
import { hasPlatformPermission } from '@/lib/auth/platform';
import {
  listCommercialPilots,
  loadAvailableCommercialSkuKeys,
} from '@/lib/commercial/pilots-queries';
import { canWriteMasterCatalog } from '@/lib/commercial/master-catalog-queries';
import { loadTariffConfigForSession } from '@/lib/commercial/tariff-queries';
import {
  canManageCommercialQuotes,
  getCommercialQuoteById,
  listCommercialQuotes,
  listQuotePharmacyOptions,
} from '@/lib/commercial/quote-queries';
import type { CommercialQuoteListItem } from '@/lib/commercial/quote-types';
import { getCommercialEmailSendReadiness } from '@/app/(app)/tarifas/quote-actions';

type TarifasSearchParams = {
  tab?: string;
  pharmacyId?: string;
  editQuoteId?: string;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function TarifasPage({
  searchParams,
}: {
  searchParams?: TarifasSearchParams;
}) {
  const tabParam = (searchParams?.tab ?? '').trim();
  const pharmacyIdParam = (searchParams?.pharmacyId ?? '').trim();
  const editQuoteIdParam = (searchParams?.editQuoteId ?? '').trim();
  const initialPharmacyId = UUID_RE.test(pharmacyIdParam)
    ? pharmacyIdParam
    : null;

  const [
    trialsPerm,
    canWriteMaster,
    canManageQuotes,
    tariffLoad,
    pilotsResult,
    quotesResult,
    quotePharmacies,
    emailReadiness,
    availableSkuKeys,
  ] = await Promise.all([
    hasPlatformPermission('platform.commercial_trials.manage'),
    canWriteMasterCatalog(),
    canManageCommercialQuotes(),
    loadTariffConfigForSession(),
    listCommercialPilots(),
    listCommercialQuotes(),
    listQuotePharmacyOptions(),
    getCommercialEmailSendReadiness(),
    loadAvailableCommercialSkuKeys(),
  ]);

  // Presupuesto a editar (borrador) o revisar (enviado): lectura con permiso.
  let editQuote: CommercialQuoteListItem | null = null;
  if (UUID_RE.test(editQuoteIdParam) && canManageQuotes) {
    const fromList = quotesResult.ok
      ? quotesResult.quotes.find((q) => q.id === editQuoteIdParam)
      : null;
    if (fromList) {
      editQuote = fromList;
    } else {
      const one = await getCommercialQuoteById(editQuoteIdParam);
      editQuote = one.ok ? one.quote : null;
    }
  }

  const pilots = pilotsResult.ok
    ? {
        rows: pilotsResult.rows,
        kpis: pilotsResult.kpis,
        error: null as string | null,
      }
    : {
        rows: [],
        kpis: { active: 0, expiringSoon: 0, ended: 0, extended: 0 },
        error: pilotsResult.error,
      };

  const quotes = quotesResult.ok
    ? {
        rows: quotesResult.quotes,
        error: null as string | null,
      }
    : {
        rows: [],
        error: quotesResult.error,
      };

  return (
    <div className="mx-auto w-full max-w-7xl min-w-0 space-y-6">
      <PageHeader
        title="Tarifas y simulador"
        description="Planes comerciales, presupuestos, pilotos y preparación de contratación. Sin cobros automáticos ni activación implícita de piloto."
        actions={
          <Badge variant="outline" className="font-normal">
            <Calculator className="mr-1.5 h-3.5 w-3.5" />
            Catálogo comercial
          </Badge>
        }
      />
      <TarifasWorkspace
        canManageTrials={trialsPerm.ok}
        canWriteMaster={canWriteMaster}
        canManageQuotes={canManageQuotes}
        canViewInternalCosts={tariffLoad.canViewInternalCosts}
        initialConfig={tariffLoad.config}
        pilots={pilots}
        quotes={quotes}
        quotePharmacies={quotePharmacies}
        emailReady={emailReadiness.canSend}
        emailMissing={emailReadiness.missing}
        emailDryRun={emailReadiness.dryRun}
        availableSkuKeys={availableSkuKeys}
        initialTab={tabParam || undefined}
        initialPharmacyId={initialPharmacyId}
        editQuote={editQuote}
      />
    </div>
  );
}
