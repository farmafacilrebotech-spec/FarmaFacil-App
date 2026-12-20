import Link from 'next/link';

import { PortfolioIntakeForm } from '@/components/cartera/portfolio-intake-form';
import { CarteraSheetWorkbook } from '@/components/cartera/sheet-workbook';
import { PageHeader } from '@/components/shared/page-header';
import { Badge } from '@/components/ui/badge';
import { canManagePortfolio, listPortfolioAccounts } from '@/lib/cartera/queries';
import {
  PORTFOLIO_STAGES,
  PORTFOLIO_STAGE_LABELS,
  type PortfolioStage,
} from '@/lib/cartera/types';

export const dynamic = 'force-dynamic';

export default async function CarteraPage({
  searchParams,
}: {
  searchParams?: { q?: string; status?: string };
}) {
  const allowed = await canManagePortfolio();
  if (!allowed) {
    return (
      <div className="space-y-3">
        <PageHeader
          title="Cartera"
          description="Oportunidades comerciales, separadas de las farmacias operativas."
        />
        <p className="text-sm text-muted-foreground">
          No tienes permiso para ver la cartera comercial.
        </p>
      </div>
    );
  }

  const q = (searchParams?.q ?? '').trim();
  const stage = PORTFOLIO_STAGES.includes(searchParams?.status as PortfolioStage)
    ? (searchParams?.status as PortfolioStage)
    : '';
  const accounts = await listPortfolioAccounts({ q, stage });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cartera"
        description="Seguimiento comercial. Una solicitud no crea una farmacia operativa."
      />

      <form className="flex flex-col gap-3 sm:flex-row">
        <input
          name="q"
          defaultValue={q}
          placeholder="Buscar farmacia o nombre"
          className="h-10 flex-1 rounded-md border border-input bg-background px-3 text-sm"
        />
        <select
          name="status"
          defaultValue={stage}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">Todos los estados</option>
          {PORTFOLIO_STAGES.map((value) => (
            <option key={value} value={value}>
              {PORTFOLIO_STAGE_LABELS[value]}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="h-10 rounded-md bg-primary px-4 text-sm text-primary-foreground"
        >
          Filtrar
        </button>
      </form>

      <div className="overflow-hidden rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="px-3 py-2 font-medium">Oportunidad</th>
              <th className="px-3 py-2 font-medium">Contacto</th>
              <th className="px-3 py-2 font-medium">Estado</th>
              <th className="px-3 py-2 font-medium">Origen</th>
            </tr>
          </thead>
          <tbody>
            {accounts.length === 0 ? (
              <tr>
                <td className="px-3 py-6 text-muted-foreground" colSpan={4}>
                  Todavía no hay oportunidades.
                </td>
              </tr>
            ) : (
              accounts.map((account) => (
                <tr key={account.id} className="border-t">
                  <td className="px-3 py-2">
                    <Link className="font-medium underline-offset-2 hover:underline" href={`/cartera/${account.id}`}>
                      {account.displayName}
                    </Link>
                    {account.taxId ? (
                      <div className="text-xs text-muted-foreground">{account.taxId}</div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    <div>{account.primaryName ?? '—'}</div>
                    <div className="text-xs text-muted-foreground">{account.primaryEmail ?? ''}</div>
                  </td>
                  <td className="px-3 py-2">
                    <Badge variant="secondary">{PORTFOLIO_STAGE_LABELS[account.stage]}</Badge>
                  </td>
                  <td className="px-3 py-2">{account.source}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <CarteraSheetWorkbook />

      <section className="space-y-3 rounded-lg border p-4">
        <h2 className="text-base font-semibold">Registrar una solicitud de prueba</h2>
        <p className="text-sm text-muted-foreground">
          Usa el mismo contrato que el formulario público. No envía correo y no da de alta una farmacia.
        </p>
        <PortfolioIntakeForm />
      </section>
    </div>
  );
}
