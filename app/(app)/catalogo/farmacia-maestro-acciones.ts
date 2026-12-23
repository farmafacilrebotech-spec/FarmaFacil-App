'use server';

import { revalidatePath } from 'next/cache';

import { requireIsolatedSuperAdmin } from '@/lib/catalog/isolated-access';
import { withSuperAdmin } from '@/lib/catalog/isolated-db';

export async function previewPharmacyMaestroEnrichAction(pharmacyId: string) {
  const access = await requireIsolatedSuperAdmin();
  if (access.status !== 'authorized') {
    return { ok: false as const, error: 'Solo el SuperAdmin Total puede completar el catálogo desde el Maestro.' };
  }
  const result = await withSuperAdmin(access.staff.profile_id, async (client) => {
    const rows = await client.query<{ result: Record<string, unknown> }>(
      `select public.ff_catalog_pharmacy_enrich_preview($1::uuid) as result`,
      [pharmacyId]
    );
    return rows.rows[0]?.result ?? { rows: [] };
  });
  return { ok: true as const, preview: result };
}

export async function applyPharmacyMaestroEnrichAction(pharmacyId: string, productIds: string[], fields: string[]) {
  const access = await requireIsolatedSuperAdmin();
  if (access.status !== 'authorized') {
    return { ok: false as const, error: 'Solo el SuperAdmin Total puede completar el catálogo desde el Maestro.' };
  }
  const allowed = fields.filter((field) => ['name', 'brand', 'category', 'description', 'synonyms', 'tags', 'photo'].includes(field));
  const result = await withSuperAdmin(access.staff.profile_id, async (client) => {
    const rows = await client.query<{ result: Record<string, unknown> }>(
      `select public.ff_catalog_pharmacy_enrich_apply($1::uuid, $2::uuid[], $3::text[]) as result`,
      [pharmacyId, productIds, allowed]
    );
    return rows.rows[0]?.result ?? {};
  });
  revalidatePath(`/farmacias/${pharmacyId}`);
  return { ok: true as const, result };
}
