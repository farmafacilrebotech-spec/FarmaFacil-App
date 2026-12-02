'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { requireIsolatedSuperAdmin } from '@/lib/catalog/isolated-access';
import {
  cancelIntelligenceJob,
  createSyntheticJob,
  executeImportIntelligence,
  listProductProposals,
  previewImportIntelligence,
  reviewProposals,
  runIntelligenceJob,
  setIntelligenceAuto,
} from '@/lib/catalog/intelligence/store';
import { eurosToBudgetCents } from '@/lib/catalog/intelligence/presentation';

type Failure = { ok: false; error: string };

async function actor(): Promise<{ ok: true; profileId: string; name: string } | Failure> {
  const access = await requireIsolatedSuperAdmin();
  if (access.status !== 'authorized') {
    return { ok: false, error: 'Solo el SuperAdmin Total puede usar el motor de catálogo.' };
  }
  return { ok: true, profileId: access.staff.profile_id, name: access.staff.full_name };
}

function messageOf(error: unknown): string {
  const code = error instanceof Error ? error.message : '';
  if (code === 'hefame_enrichment_blocked' || code === 'intelligence_import_blocked') {
    return 'Hefame permanece fuera del motor.';
  }
  if (code === 'intelligence_budget_required') return 'Indica un presupuesto máximo en céntimos.';
  if (code === 'intelligence_concurrency_limit') return 'Ya hay un trabajo en curso.';
  return 'El motor no ha completado el paso. La importación sigue disponible.';
}

export async function previewCatalogIntelligenceAction(importId: string) {
  const who = await actor();
  if (!who.ok) return { ok: false as const, error: who.error };
  try {
    const summary = await previewImportIntelligence(who.profileId, importId);
    return { ok: true as const, summary };
  } catch {
    return { ok: false as const, error: 'No se ha podido preparar la clasificación. La importación sigue disponible.' };
  }
}

export async function runImportIntelligenceAction(importId: string, budgetCents: number) {
  const who = await actor();
  if (!who.ok) return { ok: false as const, error: who.error };
  try {
    const jobId = await executeImportIntelligence({
      profileId: who.profileId,
      actorName: who.name,
      importId,
      budgetCents,
    });
    await runIntelligenceJob(who.profileId, jobId);
    revalidatePath('/catalogo');
    return { ok: true as const, jobId, importId };
  } catch (error) {
    return { ok: false as const, error: messageOf(error), importId };
  }
}

export async function runSyntheticIntelligenceAction(formData: FormData) {
  const who = await actor();
  if (!who.ok) redirect('/catalogo?seccion=enriquecimiento&aviso=sesion');
  const budget = eurosToBudgetCents(Number(formData.get('presupuestoEuros')));
  if (budget == null) redirect('/catalogo?seccion=enriquecimiento&apartado=trabajos&aviso=presupuesto');
  try {
    const jobId = await createSyntheticJob(who.profileId, who.name, budget);
    await runIntelligenceJob(who.profileId, jobId);
    revalidatePath('/catalogo');
  } catch (error) {
    redirect(`/catalogo?seccion=enriquecimiento&aviso=${encodeURIComponent(messageOf(error))}`);
  }
  redirect('/catalogo?seccion=enriquecimiento&apartado=trabajos&aviso=sintetica');
}

function enrichmentReturn(formData: FormData, notice?: string): string {
  const requested = String(formData.get('apartado') ?? 'resumen');
  const apartado = ['resumen', 'trabajos', 'revision', 'diccionarios', 'evaluacion'].includes(requested)
    ? requested
    : 'resumen';
  const params = new URLSearchParams({ seccion: 'enriquecimiento', apartado });
  const detalle = String(formData.get('detalle') ?? '');
  if (/^[0-9a-f]+$/i.test(detalle)) params.set('detalle', detalle);
  if (notice) params.set('aviso', notice);
  return `/catalogo?${params.toString()}`;
}

export async function loadReviewDetailAction(input: {
  fingerprint: string;
  jobId: string;
  rowIndex: number;
}) {
  const who = await actor();
  if (!who.ok) return { ok: false as const, error: who.error, rows: [] };
  const rows = await listProductProposals({ profileId: who.profileId, ...input });
  return { ok: true as const, rows };
}

export async function reviewIntelligenceAction(formData: FormData): Promise<string | void> {
  const inline = formData.get('presentacion') === 'ficha';
  const who = await actor();
  if (!who.ok) {
    if (inline) return 'sesion';
    redirect('/catalogo?seccion=enriquecimiento&aviso=sesion');
  }
  if (!formData.getAll('confirmar').map(String).includes('si')) {
    if (inline) return 'confirmacion';
    redirect(enrichmentReturn(formData, 'confirmacion'));
  }
  const decision = formData.get('decision') === 'rejected' ? 'rejected' : 'accepted';
  const ids = formData.getAll('ids').map(String);
  await reviewProposals({ profileId: who.profileId, ids, decision });
  revalidatePath('/catalogo');
  const notice = decision === 'accepted' ? 'aceptadas' : 'rechazadas';
  if (inline) return notice;
  redirect(enrichmentReturn(formData, notice));
}

export async function cancelIntelligenceAction(formData: FormData) {
  const who = await actor();
  if (!who.ok) return;
  await cancelIntelligenceJob(who.profileId, String(formData.get('job') ?? ''));
  revalidatePath('/catalogo');
  redirect('/catalogo?seccion=enriquecimiento&apartado=trabajos');
}

export async function setIntelligenceAutoAction(formData: FormData) {
  const who = await actor();
  if (!who.ok) return;
  await setIntelligenceAuto(who.profileId, formData.get('auto') === '1');
  revalidatePath('/catalogo');
  redirect('/catalogo?seccion=enriquecimiento');
}
