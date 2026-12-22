import Link from 'next/link';

import { CarteraIntegrationStatus } from '@/components/cartera/cartera-integration-status';
import { PortfolioIndicatorsBar } from '@/components/cartera/portfolio-indicators';
import { PortfolioPharmacyTable } from '@/components/cartera/portfolio-pharmacy-table';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import {
  canManagePortfolio,
  getPortfolioIndicators,
  listPortfolioAccounts,
} from '@/lib/cartera/queries';

export const dynamic = 'force-dynamic';

export default async function CarteraPage() {
  const allowed = await canManagePortfolio();
  if (!allowed) {
    return (
      <div className="space-y-3">
        <PageHeader
          title="Cartera"
          description="Seguimiento comercial de farmacias, separado de las farmacias operativas."
        />
        <p className="text-sm text-muted-foreground">
          No tienes permiso para ver la cartera comercial.
        </p>
      </div>
    );
  }

  const [accounts, indicators] = await Promise.all([
    listPortfolioAccounts(),
    getPortfolioIndicators(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cartera"
        description="Tabla comercial de farmacias. Una ficha de cartera no crea una farmacia operativa."
        actions={
          <Button asChild variant="outline">
            <Link href="/cartera/oportunidades">Oportunidades pendientes</Link>
          </Button>
        }
      />

      <PortfolioIndicatorsBar indicators={indicators} />
      <PortfolioPharmacyTable rows={accounts} />
      <CarteraIntegrationStatus />
    </div>
  );
}
