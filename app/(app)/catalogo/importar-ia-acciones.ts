'use server';

import { revalidatePath } from 'next/cache';

import { requireIsolatedSuperAdmin } from '@/lib/catalog/isolated-access';
import { confirmDocumentaryImport, revertDocumentaryImport } from '@/lib/catalog/doc-import/confirm';
import { catalogAiGate, estimateDocumentaryCost } from '@/lib/catalog/doc-import/cost';
import {
  createDocumentaryImport,
  listDocumentaryImports,
  loadDocumentaryBoard,
  processDocumentaryChunk,
  reviewDocumentaryImage,
  reviewDocumentaryRows,
  setDocumentaryJobStatus,
} from '@/lib/catalog/doc-import/store';
import { validateUpload } from '@/lib/catalog/doc-import/untrusted';
import { UNIVERSAL_PROVIDER_TYPES, UNIVERSAL_REUSE_RIGHTS } from '@/lib/catalog/universal-import';
import { buildXlsx } from '@/lib/import/xlsx-sheet';

async function actor() {
  const access = await requireIsolatedSuperAdmin();
  if (access.status !== 'authorized') {
    return { ok: false as const, error: 'Solo el SuperAdmin Total puede importar catálogos.' };
  }
  return { ok: true as const, profileId: access.staff.profile_id, name: access.staff.full_name };
}

function asFile(value: FormDataEntryValue | null): File | null {
  return value instanceof File && value.size > 0 ? value : null;
}

export async function estimateDocumentaryImportAction(formData: FormData) {
  const auth = await actor();
  if (!auth.ok) return auth;
  const file = asFile(formData.get('catalog'));
  if (!file) return { ok: false as const, error: 'Selecciona un catálogo.' };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const valid = validateUpload({ name: file.name, bytes, role: 'catalog' });
  if (!valid.ok) return valid;
  const pages = file.name.toLowerCase().endsWith('.pdf') ? 8 : 1;
  const estimate = estimateDocumentaryCost({
    pages,
    presentations: 20,
    scanned: false,
    allowAi: formData.get('usarIa') === '1',
  });
  const gate = catalogAiGate({
    fictitious: String(formData.get('sourceName') ?? '').toLowerCase().includes('ficticio')
      || String(formData.get('sourceName') ?? '').toLowerCase().includes('prueba'),
    rightsReviewed: String(formData.get('rights') ?? '') !== 'unreviewed',
    estimateAccepted: true,
    maxEur: Number(formData.get('maxEur') || 0) || null,
    estimatedEur: estimate.estimatedEur,
  });
  return { ok: true as const, estimate, gate, format: valid.format, sha256: valid.sha256 };
}

export async function startDocumentaryImportAction(formData: FormData) {
  const auth = await actor();
  if (!auth.ok) return auth;
  const file = asFile(formData.get('catalog'));
  if (!file) return { ok: false as const, error: 'Selecciona un catálogo.' };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const valid = validateUpload({ name: file.name, bytes, role: 'catalog' });
  if (!valid.ok) return valid;
  const providerType = String(formData.get('providerType') ?? '');
  const rights = String(formData.get('rights') ?? '');
  const imageRights = String(formData.get('imageRights') ?? '');
  if (!UNIVERSAL_PROVIDER_TYPES.includes(providerType as (typeof UNIVERSAL_PROVIDER_TYPES)[number])) {
    return { ok: false as const, error: 'Selecciona el tipo de proveedor.' };
  }
  if (!UNIVERSAL_REUSE_RIGHTS.includes(rights as (typeof UNIVERSAL_REUSE_RIGHTS)[number])) {
    return { ok: false as const, error: 'Indica los derechos de reutilización de textos.' };
  }
  const authFile = asFile(formData.get('authorization'));
  const zipFile = asFile(formData.get('photos'));
  let authBytes: Uint8Array | undefined;
  if (authFile) {
    authBytes = new Uint8Array(await authFile.arrayBuffer());
    const authValid = validateUpload({ name: authFile.name, bytes: authBytes, role: 'authorization' });
    if (!authValid.ok && !authFile.name.toLowerCase().match(/\.(pdf|png|jpg|jpeg)$/)) {
      return { ok: false as const, error: 'El documento acreditativo debe ser PDF o imagen.' };
    }
  }
  let zipBytes: Uint8Array | undefined;
  if (zipFile) {
    zipBytes = new Uint8Array(await zipFile.arrayBuffer());
    const zipValid = validateUpload({ name: zipFile.name, bytes: zipBytes, role: 'photo_zip' });
    if (!zipValid.ok) return zipValid;
  }
  try {
    const created = await createDocumentaryImport(auth.profileId, {
      sourceName: String(formData.get('sourceName') ?? '').trim() || file.name,
      providerType,
      laboratory: String(formData.get('laboratory') ?? '').trim(),
      brand: String(formData.get('brand') ?? '').trim(),
      catalogOn: String(formData.get('catalogOn') ?? '').trim(),
      edition: String(formData.get('edition') ?? '').trim(),
      documentType: String(formData.get('documentType') ?? 'catalog').trim(),
      rights,
      imageRights: UNIVERSAL_REUSE_RIGHTS.includes(imageRights as (typeof UNIVERSAL_REUSE_RIGHTS)[number]) ? imageRights : 'unreviewed',
      scope: String(formData.get('scope') ?? '').trim(),
      expiresOn: String(formData.get('expiresOn') ?? '').trim(),
      fileName: file.name,
      fileBytes: bytes,
      mimeType: file.type || 'application/octet-stream',
      authName: authFile?.name,
      authBytes,
      authMime: authFile?.type,
      zipName: zipFile?.name,
      zipBytes,
      actorName: auth.name,
      maxEur: Number(formData.get('maxEur') || 0) || null,
    });
    revalidatePath('/catalogo');
    return { ok: true as const, id: created.id, reused: created.reused };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'No se ha podido guardar el catálogo.' };
  }
}

export async function processDocumentaryImportAction(importId: string) {
  const auth = await actor();
  if (!auth.ok) return auth;
  try {
    const result = await processDocumentaryChunk(auth.profileId, importId);
    revalidatePath('/catalogo');
    return { ok: true as const, result };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'El análisis no ha podido completarse.' };
  }
}

export async function loadDocumentaryImportAction(importId: string) {
  const auth = await actor();
  if (!auth.ok) return auth;
  const data = await loadDocumentaryBoard(auth.profileId, importId);
  return { ok: true as const, data };
}

export async function listDocumentaryImportsAction() {
  const auth = await actor();
  if (!auth.ok) return auth;
  return { ok: true as const, rows: await listDocumentaryImports(auth.profileId) };
}

export async function controlDocumentaryJobAction(importId: string, status: 'cancelled' | 'queued' | 'paused') {
  const auth = await actor();
  if (!auth.ok) return auth;
  await setDocumentaryJobStatus(auth.profileId, importId, status);
  if (status === 'queued') await processDocumentaryChunk(auth.profileId, importId);
  revalidatePath('/catalogo');
  return { ok: true as const };
}

export async function reviewDocumentaryImportAction(importId: string, action: string, rowIds: string[]) {
  const auth = await actor();
  if (!auth.ok) return auth;
  await reviewDocumentaryRows(auth.profileId, importId, action, rowIds);
  revalidatePath('/catalogo');
  return { ok: true as const };
}

export async function reviewDocumentaryImageAction(importId: string, imageId: string, action: 'select' | 'withdraw') {
  const auth = await actor();
  if (!auth.ok) return auth;
  await reviewDocumentaryImage(auth.profileId, importId, imageId, action);
  revalidatePath('/catalogo');
  return { ok: true as const };
}

export async function confirmDocumentaryImportAction(importId: string, mode: 'all' | 'empty' | 'photos' | 'descriptions') {
  const auth = await actor();
  if (!auth.ok) return auth;
  try {
    const result = await confirmDocumentaryImport(auth.profileId, importId, mode);
    revalidatePath('/catalogo');
    return { ok: true as const, result };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'No se ha podido confirmar.' };
  }
}

export async function revertDocumentaryImportAction(importId: string) {
  const auth = await actor();
  if (!auth.ok) return auth;
  try {
    const result = await revertDocumentaryImport(auth.profileId, importId);
    revalidatePath('/catalogo');
    return { ok: true as const, result };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'No se ha podido revertir.' };
  }
}

export async function downloadDocumentaryReportAction(importId: string) {
  const auth = await actor();
  if (!auth.ok) return auth;
  const data = await loadDocumentaryBoard(auth.profileId, importId);
  const rows: string[][] = [['Fila', 'Estado', 'CN', 'EAN', 'Nombre', 'Incidencias']];
  for (const row of data.rows as Array<Record<string, unknown>>) {
    const payload = (row.payload ?? {}) as Record<string, unknown>;
    rows.push([
      String(row.row_index ?? ''),
      String(row.status ?? ''),
      String(payload.cn ?? ''),
      String(payload.ean ?? ''),
      String(payload.name ?? ''),
      Array.isArray(row.issues) ? row.issues.join(' | ') : String(row.issues ?? ''),
    ]);
  }
  const xlsx = buildXlsx(rows);
  return { ok: true as const, base64: xlsx.toString('base64'), fileName: `informe-importacion-${importId.slice(0, 8)}.xlsx` };
}
