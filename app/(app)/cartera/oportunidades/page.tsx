import Link from 'next/link';

import { PortfolioOpportunitiesTable } from '@/components/cartera/portfolio-opportunities-table';
import { PageHeader } from '@/components/shared/page-header';
import {
  canManagePortfolio,
  listPendingOpportunities,
  listPortfolioAccountOptions,
} from '@/lib/cartera/queries';

export const dynamic = 'force-dynamic';

export default async function CarteraOpportunitiesPage() {
  if (!(await canManagePortfolio())) {
    return (
      <p className="text-sm text-muted-foreground">
        No tienes permiso para ver la cartera comercial.
      </p>
    );
  }

  const [opportunities, accounts] = await Promise.all([
    listPendingOpportunities(),
    listPortfolioAccountOptions(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Oportunidades pendientes"
        description="Solicitudes todavía no vinculadas a una farmacia de cartera. Vincular no crea una farmacia operativa."
        actions={
          <Link href="/cartera" className="text-sm underline-offset-2 hover:underline">
            Volver a la cartera
          </Link>
        }
      />
      <PortfolioOpportunitiesTable
        opportunities={opportunities}
        accounts={accounts}
      />
    </div>
  );
}
