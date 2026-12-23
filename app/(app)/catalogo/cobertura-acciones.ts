'use server';

import { revalidatePath } from 'next/cache';

import { requireIsolatedSuperAdmin } from '@/lib/catalog/isolated-access';
import { loadCoverageBoard, runCoverageAction } from '@/lib/catalog/coverage-admin';
import { auditCatalogAiActivation } from '@/lib/catalog/ai-activation';

async function actor() {
  const access = await requireIsolatedSuperAdmin();
  if (access.status !== 'authorized') {
    return { ok: false as const, error: 'Solo el SuperAdmin Total puede enriquecer el Maestro.' };
  }
  return { ok: true as const, profileId: access.staff.profile_id };
}

export async function loadCoverageBoardAction() {
  const auth = await actor();
  if (!auth.ok) return auth;
  return {
    ok: true as const,
    board: await loadCoverageBoard(auth.profileId),
    ai: auditCatalogAiActivation(),
  };
}

export async function runCoverageActionForm(action: 'images' | 'descriptions' | 'complete' | 'classify' | 'synonyms' | 'review' | 'approve', refIds: string[]) {
  const auth = await actor();
  if (!auth.ok) return auth;
  const result = await runCoverageAction(auth.profileId, action, refIds);
  revalidatePath('/catalogo');
  return result;
}
