import { resolvePharmacyCatalogCapability } from '@/lib/auth/access';
import { loadPharmacyTenantContext } from '@/lib/pharmacies/tenant';
import { listPharmacyProducts } from '@/lib/pharmacies/products';
import { getPharmacyCatalogMode } from '@/lib/pharmacies/catalog-mode';
import { PharmacyCatalogView } from '@/components/pharmacy-catalog/pharmacy-catalog-view';

export const dynamic = 'force-dynamic';

export default async function PharmacyCatalogPage({
  params,
  searchParams,
}: {
  params: { pharmacyId: string };
  searchParams?: {
    q?: string;
    category?: string;
    status?: string;
    page?: string;
  };
}) {
  const ctx = await loadPharmacyTenantContext(params.pharmacyId);
  if (!ctx.ok) {
    return null;
  }

  const statusParam = searchParams?.status;
  const status =
    statusParam === 'active' ||
    statusParam === 'inactive' ||
    statusParam === 'pending' ||
    statusParam === 'uncategorized'
      ? statusParam
      : 'all';

  const page = Math.max(Number(searchParams?.page ?? 1) || 1, 1);
  const pageSize = 50;

  const [list, catalogMode, capabilityGate] = await Promise.all([
    listPharmacyProducts(params.pharmacyId, {
      q: searchParams?.q,
      category: searchParams?.category,
      status,
      page,
      pageSize,
    }),
    getPharmacyCatalogMode(params.pharmacyId),
    resolvePharmacyCatalogCapability(params.pharmacyId),
  ]);

  const writeCapability = capabilityGate.ok
    ? capabilityGate.capability
    : 'read';

  return (
    <PharmacyCatalogView
      pharmacyId={params.pharmacyId}
      pharmacyName={ctx.context.pharmacy.name}
      products={list.ok ? list.products : []}
      categories={list.ok ? list.categories : []}
      total={list.ok ? list.total : 0}
      page={list.ok ? list.page : 1}
      pageSize={pageSize}
      loadError={list.ok ? null : list.error}
      catalogMode={catalogMode}
      writeCapability={writeCapability}
      initialQuery={searchParams?.q ?? ''}
      initialCategory={searchParams?.category ?? 'all'}
      initialStatus={status}
    />
  );
}
