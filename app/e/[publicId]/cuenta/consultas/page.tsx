import Link from 'next/link';

import { CustomerShell } from '@/components/customer/customer-shell';
import { Button } from '@/components/ui/button';
import { listCustomerPharmacistConsults } from '@/lib/kiosk/assistant/consults/customer-portal';
import type { PharmacistConsultStatus } from '@/lib/kiosk/assistant/consults/types';
import { resolvePublicEntrypoint } from '@/lib/kiosk/resolve-public-entrypoint';

export const dynamic = 'force-dynamic';

function statusLabel(status: PharmacistConsultStatus): string {
  switch (status) {
    case 'pending':
      return 'Pendiente';
    case 'answered':
      return 'Respondida';
    case 'resolved':
      return 'Resuelta';
    case 'expired':
      return 'Caducada';
    default:
      return status;
  }
}

function formatWhen(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-ES', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'Europe/Madrid',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default async function CustomerConsultasPage({
  params,
}: {
  params: { publicId: string };
}) {
  const publicId = params.publicId;
  const entry = await resolvePublicEntrypoint(publicId);
  const listed = await listCustomerPharmacistConsults(publicId);

  return (
    <CustomerShell
      publicId={publicId}
      pharmacyLabel={entry.ok ? entry.pharmacyName : null}
      pharmacyLogoUrl={entry.ok ? entry.logoUrl : null}
      title="Mis consultas"
    >
      {!listed.ok ? (
        <div className="space-y-4 rounded-2xl border border-border bg-card p-5">
          <p className="text-sm text-muted-foreground">{listed.message}</p>
          {listed.requiresAccount ? (
            <Button asChild>
              <Link
                href={`/e/${publicId}/cuenta/entrar?next=${encodeURIComponent(`/e/${publicId}/cuenta/consultas`)}`}
              >
                Iniciar sesión
              </Link>
            </Button>
          ) : null}
        </div>
      ) : listed.consults.length === 0 ? (
        <div className="space-y-3 rounded-2xl border border-border bg-card p-5">
          <p className="text-sm text-muted-foreground">
            Aún no has enviado consultas a esta farmacia.
          </p>
          <Button asChild variant="outline">
            <Link href={`/e/${publicId}/catalogo`}>Ir al catálogo / asistente</Link>
          </Button>
        </div>
      ) : (
        <ul className="space-y-3">
          {listed.consults.map((c) => (
            <li
              key={c.id}
              className="rounded-2xl border border-border bg-card p-4 shadow-soft"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-foreground">{c.displayCode}</p>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                  {statusLabel(c.status)}
                  {c.status === 'answered' ? ' · nueva respuesta' : ''}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {formatWhen(c.createdAt)}
              </p>
              <p className="mt-2 text-sm text-foreground">{c.clientMessage}</p>
              {c.pharmacistReply ? (
                <div className="mt-3 rounded-xl bg-teal-50 px-3 py-2">
                  <p className="text-xs font-medium text-teal-800">
                    Respuesta
                    {c.answeredAt ? ` · ${formatWhen(c.answeredAt)}` : ''}
                  </p>
                  <p className="mt-1 text-sm text-teal-950">{c.pharmacistReply}</p>
                </div>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">
                  Pendiente de respuesta del equipo de la farmacia.
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4">
        <Button asChild variant="ghost" className="px-0">
          <Link href={`/e/${publicId}/cuenta`}>← Volver a Mi cuenta</Link>
        </Button>
      </div>
    </CustomerShell>
  );
}
