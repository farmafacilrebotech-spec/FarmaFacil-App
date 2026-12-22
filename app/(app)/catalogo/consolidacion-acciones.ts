'use server';

import { revalidatePath } from 'next/cache';

import { requireIsolatedSuperAdmin } from '@/lib/catalog/isolated-access';
import {
  grantCatalogUsage,
  registerPresentationMedia,
  revokeCatalogUsage,
  updateRefEnrichment,
  upsertCatalogBrand,
  upsertCatalogProvider,
  upsertCatalogRange,
  upsertCatalogSubcategory,
} from '@/lib/catalog/enrichment-admin';
import {
  linkRefsToPharmacy,
  type PharmacyAvailability,
  PHARMACY_AVAILABILITY,
} from '@/lib/catalog/pharmacy-link';

async function actor() {
  const access = await requireIsolatedSuperAdmin();
  if (access.status !== 'authorized') {
    throw new Error('Solo el SuperAdmin Total puede gestionar el Maestro.');
  }
  return { profileId: access.staff.profile_id, name: access.staff.full_name };
}

export async function createProviderAction(formData: FormData): Promise<void> {
  const access = await actor();
  await upsertCatalogProvider(access.profileId, {
    name: String(formData.get('name') ?? ''),
    kind: String(formData.get('kind') ?? 'distributor'),
    sourceCode: String(formData.get('sourceCode') ?? '') || undefined,
    notes: String(formData.get('notes') ?? '') || undefined,
  });
  revalidatePath('/catalogo');
}

export async function createBrandAction(formData: FormData): Promise<void> {
  const access = await actor();
  const brandId = await upsertCatalogBrand(access.profileId, {
    name: String(formData.get('name') ?? ''),
    providerId: String(formData.get('providerId') ?? '') || null,
  });
  const range = String(formData.get('range') ?? '').trim();
  if (range) {
    await upsertCatalogRange(access.profileId, { brandId, name: range });
  }
  revalidatePath('/catalogo');
}

export async function createSubcategoryAction(formData: FormData): Promise<void> {
  const access = await actor();
  await upsertCatalogSubcategory(access.profileId, {
    categoryId: String(formData.get('categoryId') ?? ''),
    slug: String(formData.get('slug') ?? ''),
    name: String(formData.get('name') ?? ''),
  });
  revalidatePath('/catalogo');
}

export async function updateReferenceEnrichmentAction(formData: FormData): Promise<void> {
  const access = await actor();
  const refId = String(formData.get('refId') ?? '');
  const synonyms = String(formData.get('synonyms') ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const tags = String(formData.get('searchTags') ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  await updateRefEnrichment(access.profileId, {
    refId,
    description: String(formData.get('description') ?? ''),
    synonyms,
    searchTags: tags,
    originSupplier: String(formData.get('originSupplier') ?? '') || null,
    sourceCode: 'other',
  });
  const photo = String(formData.get('photoUrl') ?? '').trim();
  if (photo) {
    await registerPresentationMedia(access.profileId, {
      refId,
      url: photo,
      provenance: 'Alta manual SuperAdmin. Derechos pendientes.',
    });
  }
  revalidatePath(`/catalogo/referencias/${refId}`);
}

export async function grantUsageAction(formData: FormData): Promise<void> {
  const access = await actor();
  const refId = String(formData.get('refId') ?? '');
  await grantCatalogUsage(access.profileId, {
    refId,
    resourceKind: String(formData.get('resourceKind') ?? 'text') === 'image' ? 'image' : 'text',
    rights: String(formData.get('rights') ?? 'unreviewed'),
    grantedBy: access.name,
    validFrom: String(formData.get('validFrom') ?? '') || undefined,
    validUntil: String(formData.get('validUntil') ?? '') || null,
    provenance: String(formData.get('provenance') ?? '') || undefined,
  });
  revalidatePath(`/catalogo/referencias/${refId}`);
  revalidatePath('/catalogo');
}

export async function revokeUsageAction(formData: FormData): Promise<void> {
  const access = await actor();
  await revokeCatalogUsage(
    access.profileId,
    String(formData.get('authorizationId') ?? ''),
    String(formData.get('reason') ?? '') || undefined
  );
  revalidatePath('/catalogo');
}

export async function linkPharmacyRefsAction(formData: FormData): Promise<void> {
  const access = await actor();
  const availability = String(formData.get('availability') ?? '') as PharmacyAvailability;
  if (!PHARMACY_AVAILABILITY.some((item) => item.value === availability)) {
    throw new Error('Indica la disponibilidad de la farmacia.');
  }
  const refIds = formData.getAll('refId').map((value) => String(value)).filter(Boolean);
  if (refIds.length === 0) {
    throw new Error('Selecciona al menos una referencia. No se habilita el catálogo completo.');
  }
  await linkRefsToPharmacy(access.profileId, {
    pharmacyId: String(formData.get('pharmacyId') ?? ''),
    refIds,
    availability,
  });
  revalidatePath('/catalogo');
}
