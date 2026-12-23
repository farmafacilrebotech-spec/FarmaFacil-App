'use client';

import type { PharmacyProduct } from '@/lib/pharmacies/products-types';
import type { PharmacyCatalogMode } from '@/lib/pharmacies/catalog-mode';
import { PharmacyCatalogView } from '@/components/pharmacy-catalog/pharmacy-catalog-view';
import { PrepareOwnCatalogButton } from '@/components/pharmacies/prepare-own-catalog-button';
import { SeedDemoCatalogButton } from '@/components/pharmacies/seed-demo-catalog-button';
import { PharmacyMaestroEnrich } from '@/components/catalogo/master/pharmacy-maestro-enrich';

/**
 * Pestaña Catálogo en ficha SuperAdmin.
 * Reutiliza la misma UI/acciones que /f/[pharmacyId]/catalogo.
 */
export function CatalogoTab({
  pharmacyId,
  pharmacyName,
  products,
  categories,
  total = products.length,
  page = 1,
  pageSize = 50,
  loadError,
  catalogMode = 'generic',
  hasMasterProjection = false,
}: {
  pharmacyId: string;
  pharmacyName: string;
  products: PharmacyProduct[];
  categories: string[];
  total?: number;
  page?: number;
  pageSize?: number;
  loadError?: string | null;
  catalogMode?: PharmacyCatalogMode;
  hasMasterProjection?: boolean;
}) {
  return (
    <PharmacyCatalogView
      pharmacyId={pharmacyId}
      pharmacyName={pharmacyName}
      products={products}
      categories={categories}
      total={total}
      page={page}
      pageSize={pageSize}
      loadError={loadError}
      catalogMode={catalogMode}
      variant="embedded"
      toolbarExtra={
        <div className="flex flex-wrap items-center gap-2">
          <PrepareOwnCatalogButton
            pharmacyId={pharmacyId}
            catalogMode={catalogMode}
          />
          <SeedDemoCatalogButton
            pharmacyId={pharmacyId}
            deprecated={hasMasterProjection || catalogMode === 'generic'}
          />
          <PharmacyMaestroEnrich pharmacyId={pharmacyId} />
        </div>
      }
    />
  );
}
