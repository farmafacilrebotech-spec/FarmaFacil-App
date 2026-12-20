import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ShieldOff } from 'lucide-react';

import { requirePharmacyCatalogAccess } from '@/lib/auth/access';
import { getPharmacyById } from '@/lib/pharmacies/queries';
import { CatalogHistoryView } from '@/components/pharmacy-catalog/catalog-history-view';
import type { CatalogHistoryTab } from '@/lib/pharmacies/catalog-history';
import { EmptyState } from '@/components/shared/empty-state';
import { Button } from '@/components/ui/button';

export const dynamic = 'force-dynamic';

export default async function PlatformPharmacyCatalogHistoryPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams?: {
    tab?: string;
    ret?: string;
    job?: string;
  };
}) {
  const pharmacy = await getPharmacyById(params.id);
  if (!pharmacy) notFound();

  const access = await requirePharmacyCatalogAccess(params.id, 'manage');
  if (!access.ok && access.reason === 'unauthenticated') {
    redirect('/login');
  }

  // Solo gestión de plataforma. Un miembro de farmacia usa /f/{id}/catalogo/historial.
  if (
    !access.ok ||
    access.via !== 'platform' ||
    access.capability !== 'manage'
  ) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 py-4">
        <EmptyState
          icon={ShieldOff}
          title="Historial no disponible"
          description="Tu usuario no tiene permiso para consultar el historial de este catálogo."
          action={
            <Button asChild>
              <Link href={`/farmacias/${params.id}?tab=catalogo`}>
                Volver al catálogo
              </Link>
            </Button>
          }
        />
      </div>
    );
  }

  const tab: CatalogHistoryTab =
    searchParams?.tab === 'imports' || searchParams?.tab === 'individual'
      ? searchParams.tab
      : 'all';

  return (
    <CatalogHistoryView
      pharmacyId={params.id}
      surface="platform"
      initialTab={tab}
      returnQuery={searchParams?.ret ?? ''}
      initialJobId={searchParams?.job}
    />
  );
}
