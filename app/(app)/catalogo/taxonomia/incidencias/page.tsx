import Link from 'next/link';
import { redirect } from 'next/navigation';

import { PageHeader } from '@/components/shared/page-header';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { resolvePlatformAccess } from '@/lib/auth/platform';
import {
  REGULATORY_CLASS_LABELS,
  REGULATORY_REASON_LABELS,
  loadRegulatoryIncidents,
  type RegulatoryIncident,
} from '@/lib/catalog/regulatory-incidents';

export const dynamic = 'force-dynamic';

function Incidents({ rows }: { rows: RegulatoryIncident[] }) {
  if (!rows.length) return <p className="text-sm">Sin productos en este apartado.</p>;
  return (
    <div className="overflow-hidden rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Farmacia</TableHead>
            <TableHead>Producto</TableHead>
            <TableHead>CN</TableHead>
            <TableHead>Clase</TableHead>
            <TableHead>Motivo</TableHead>
            <TableHead>Antes de este control</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.productId}>
              <TableCell>{row.pharmacyName}</TableCell>
              <TableCell>{row.name}</TableCell>
              <TableCell>{row.nationalCode ?? '—'}</TableCell>
              <TableCell>{REGULATORY_CLASS_LABELS[row.regulatoryClass]}</TableCell>
              <TableCell>{REGULATORY_REASON_LABELS[row.blockReason ?? row.incident ?? ''] ?? '—'}</TableCell>
              <TableCell>{row.previouslyVisible ? 'Visible' : 'Ya bloqueado'}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export default async function IncidenciasRegulatoriasPage() {
  const access = await resolvePlatformAccess();
  if (access.status === 'unauthenticated') redirect('/login');
  if (access.status !== 'authorized' || access.platformScope !== 'superadmin') redirect('/catalogo');
  const incidents = await loadRegulatoryIncidents(access.profile.id);

  return (
    <div className="mx-auto w-full max-w-7xl min-w-0 space-y-6">
      <PageHeader
        title="Incidencias regulatorias"
        description="Productos de las farmacias contrastados con CIMA/AEMPS por Código Nacional. El nombre no interviene."
      />
      <p className="text-sm"><Link className="underline" href="/catalogo/taxonomia">Volver a la taxonomía</Link></p>
      {incidents ? (
        <>
          <section className="space-y-3">
            <h2 className="text-base font-semibold">Bloqueados al público ({incidents.filter((row) => row.blockReason).length})</h2>
            <Incidents rows={incidents.filter((row) => row.blockReason)} />
          </section>
          <section className="space-y-3">
            <h2 className="text-base font-semibold">Clase sin confirmar ({incidents.filter((row) => !row.blockReason).length})</h2>
            <p className="text-sm">Su CN no es de la serie de medicamentos, pero tampoco está en el Maestro. Este control no cambia su visibilidad.</p>
            <Incidents rows={incidents.filter((row) => !row.blockReason)} />
          </section>
        </>
      ) : (
        <p className="text-sm">Este control todavía no está activado en este entorno.</p>
      )}
    </div>
  );
}
