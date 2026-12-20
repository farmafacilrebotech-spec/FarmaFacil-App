import Link from 'next/link';
import { notFound } from 'next/navigation';

import { PortfolioFollowUpForm } from '@/components/cartera/portfolio-follow-up-form';
import { PageHeader } from '@/components/shared/page-header';
import { Badge } from '@/components/ui/badge';
import { canManagePortfolio, getPortfolioAccount } from '@/lib/cartera/queries';
import { PORTFOLIO_STAGE_LABELS } from '@/lib/cartera/types';

export const dynamic = 'force-dynamic';

function localInputValue(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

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
        description="Oportunidad comercial. La farmacia operativa solo se vincula con una conversión explícita."
        actions={
          <Link href="/cartera" className="text-sm underline-offset-2 hover:underline">
            Volver a la cartera
          </Link>
        }
      />

      <div className="flex flex-wrap gap-2">
        <Badge variant="secondary">{PORTFOLIO_STAGE_LABELS[account.stage]}</Badge>
        <Badge variant="outline">Origen: {account.source}</Badge>
        {account.pharmacyId ? (
          <Badge variant="outline">Vinculada a una farmacia operativa</Badge>
        ) : (
          <Badge variant="outline">Sin farmacia operativa</Badge>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-lg border p-4">
          <h2 className="mb-3 text-base font-semibold">Seguimiento</h2>
          <PortfolioFollowUpForm
            accountId={account.id}
            stage={account.stage}
            notes={account.notes ?? ''}
            nextActionAt={localInputValue(account.nextActionAt)}
          />
        </section>

        <section className="space-y-4 rounded-lg border p-4">
          <h2 className="text-base font-semibold">Contactos y consentimiento</h2>
          {account.contacts.map((contact) => (
            <div key={contact.id} className="rounded-md border p-3 text-sm">
              <div className="font-medium">{contact.fullName}</div>
              <div className="text-muted-foreground">{contact.email ?? 'Sin email'}</div>
              <div className="text-muted-foreground">{contact.phone ?? 'Sin teléfono'}</div>
            </div>
          ))}
          <ul className="space-y-2 text-sm">
            {account.consents.map((consent) => (
              <li key={consent.id}>
                {consent.channel === 'email' ? 'Promocional' : 'Privacidad'}:{' '}
                {consent.granted ? 'concedido' : 'no concedido'} · {consent.source}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="rounded-lg border p-4">
        <h2 className="mb-3 text-base font-semibold">Solicitudes</h2>
        <ul className="space-y-3 text-sm">
          {account.requests.map((request) => (
            <li key={request.id} className="rounded-md border p-3">
              <div className="font-medium">
                {request.formulario} · {request.source}
              </div>
              <div className="text-muted-foreground">
                {request.origin || 'sin campaña'} {request.campaign ? `· ${request.campaign}` : ''}
              </div>
              <p className="mt-2 whitespace-pre-wrap">{request.message}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-lg border p-4">
        <h2 className="mb-3 text-base font-semibold">Historial</h2>
        <ul className="space-y-2 text-sm">
          {account.events.map((event) => (
            <li key={event.id}>
              <span className="text-muted-foreground">
                {new Date(event.createdAt).toLocaleString('es-ES')}
              </span>{' '}
              {event.summary}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
