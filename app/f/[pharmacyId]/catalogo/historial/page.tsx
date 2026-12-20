import { resolvePharmacyCatalogCapability } from '@/lib/auth/access';
import { PharmacySectionAccessDenied } from '@/components/pharmacy-tenant/pharmacy-section-access-denied';
import { CatalogHistoryView } from '@/components/pharmacy-catalog/catalog-history-view';
import type { CatalogHistoryTab } from '@/lib/pharmacies/catalog-history';

export const dynamic = 'force-dynamic';

export default async function PharmacyCatalogHistoryPage({
  params,
  searchParams,
}: {
  params: { pharmacyId: string };
  searchParams?: {
    tab?: string;
    ret?: string;
    job?: string;
  };
}) {
  const capability = await resolvePharmacyCatalogCapability(params.pharmacyId);
  if (!capability.ok || capability.capability !== 'manage') {
    return (
      <PharmacySectionAccessDenied
        pharmacyId={params.pharmacyId}
        title="Historial no disponible"
      />
    );
  }

  const tab: CatalogHistoryTab =
    searchParams?.tab === 'imports' || searchParams?.tab === 'individual'
      ? searchParams.tab
      : 'all';

  return (
    <CatalogHistoryView
      pharmacyId={params.pharmacyId}
      initialTab={tab}
      returnQuery={searchParams?.ret ?? ''}
      initialJobId={searchParams?.job}
    />
  );
}
