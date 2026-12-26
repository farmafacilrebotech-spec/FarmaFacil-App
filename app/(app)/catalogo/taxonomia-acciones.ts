'use server';

import { revalidatePath } from 'next/cache';

import { requireIsolatedSuperAdmin } from '@/lib/catalog/isolated-access';
import {
  decideTaxonomyProposal,
  editTaxonomyProposal,
  proposeTaxonomyNode,
  revertTaxonomyProposal,
} from '@/lib/catalog/taxonomy-admin';

async function actor() {
  const access = await requireIsolatedSuperAdmin();
  if (access.status !== 'authorized') {
    return { ok: false as const, error: 'Solo el SuperAdmin Total puede gestionar la taxonomía.' };
  }
  return { ok: true as const, profileId: access.staff.profile_id };
}

export async function proposeTaxonomyAction(input: {
  kind: string;
  parentSlug: string;
  name: string;
  evidence: string;
  fictitious: boolean;
}) {
  const current = await actor();
  if (!current.ok) return current;
  try {
    const result = await proposeTaxonomyNode(current.profileId, input);
    revalidatePath('/catalogo/taxonomia');
    revalidatePath('/catalogo');
    return { ok: true as const, result };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'No se pudo registrar la propuesta.' };
  }
}

export async function editTaxonomyAction(input: { id: string; name: string; parentSlug: string; evidence: string }) {
  const current = await actor();
  if (!current.ok) return current;
  try {
    const result = await editTaxonomyProposal(current.profileId, input);
    revalidatePath('/catalogo/taxonomia');
    return { ok: true as const, result };
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    const known: Record<string, string> = {
      taxonomy_name: 'El nombre debe tener al menos 3 letras.',
      taxonomy_without_change: 'No has cambiado nada.',
      taxonomy_proposal_not_pending: 'Solo se pueden editar propuestas pendientes.',
    };
    return { ok: false as const, error: known[code] ?? 'No se pudo editar la propuesta.' };
  }
}

export async function decideTaxonomyAction(input: {
  id: string;
  decision: 'accepted' | 'rejected';
  reason: string;
  materialize: boolean;
}) {
  const current = await actor();
  if (!current.ok) return current;
  try {
    const result = await decideTaxonomyProposal(current.profileId, input);
    revalidatePath('/catalogo/taxonomia');
    revalidatePath('/catalogo');
    return { ok: true as const, result };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'No se pudo decidir la propuesta.' };
  }
}

export async function revertTaxonomyAction(id: string) {
  const current = await actor();
  if (!current.ok) return current;
  try {
    const result = await revertTaxonomyProposal(current.profileId, id);
    revalidatePath('/catalogo/taxonomia');
    revalidatePath('/catalogo');
    return { ok: true as const, result };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'No se pudo revertir la propuesta.' };
  }
}
