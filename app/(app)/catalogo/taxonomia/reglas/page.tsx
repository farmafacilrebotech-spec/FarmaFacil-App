import Link from 'next/link';
import { redirect } from 'next/navigation';

import { CorrectionRulesPanel } from '@/components/catalogo/correction-rules-panel';
import { PageHeader } from '@/components/shared/page-header';
import { resolvePlatformAccess } from '@/lib/auth/platform';
import { loadCorrectionSnapshot } from '@/lib/catalog/correction-store';

export const dynamic = 'force-dynamic';

export default async function ReglasClasificacionPage() {
  const access = await resolvePlatformAccess();
  if (access.status === 'unauthenticated') redirect('/login');
  if (access.status !== 'authorized' || access.platformScope !== 'superadmin') redirect('/catalogo');
  const snapshot = await loadCorrectionSnapshot(access.profile.id);

  return (
    <div className="mx-auto w-full max-w-7xl min-w-0 space-y-6">
      <PageHeader
        title="Correcciones y reglas de clasificación"
        description="Cada corrección se guarda como ejemplo. Solo las reglas que apruebes se usan en importaciones posteriores."
      />
      <p className="text-sm"><Link className="underline" href="/catalogo/taxonomia">Volver a la taxonomía</Link></p>
      {snapshot ? <CorrectionRulesPanel snapshot={snapshot} /> : (
        <p className="text-sm">Las reglas todavía no están activadas en este entorno. La migración 194 está pendiente de autorización.</p>
      )}
    </div>
  );
}
