import Link from 'next/link';
import { notFound } from 'next/navigation';

import { PortfolioAccountRecord } from '@/components/cartera/portfolio-account-record';
import { PageHeader } from '@/components/shared/page-header';
import { canManagePortfolio, getPortfolioAccount } from '@/lib/cartera/queries';

export const dynamic = 'force-dynamic';

export default async function CarteraDetailPage({
  params,
}: {
  params: { id: string };
}) {
  if (!(await canManagePortfolio())) {
    return (
      <p className="text-sm text-muted-foreground">
        No tienes permiso para ver la cartera comercial.
      </p>
    );
  }

  const account = await getPortfolioAccount(params.id);
  if (!account) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        title={account.displayName}
        description="Ficha comercial. La farmacia operativa permanece separada hasta una conversión explícita."
        actions={
          <Link href="/cartera" className="text-sm underline-offset-2 hover:underline">
            Volver a la cartera
          </Link>
        }
      />
      <PortfolioAccountRecord account={account} />
    </div>
  );
}
