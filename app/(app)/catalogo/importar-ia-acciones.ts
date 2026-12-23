'use server';

import { revalidatePath } from 'next/cache';

import { requireIsolatedSuperAdmin } from '@/lib/catalog/isolated-access';
import { confirmDocumentaryImport, revertDocumentaryImport } from '@/lib/catalog/doc-import/confirm';
import { auditCatalogAiActivation } from '@/lib/catalog/ai-activation';
import { catalogAiGate, estimateDocumentaryCost } from '@/lib/catalog/doc-import/cost';
import { detectCatalogFile } from '@/lib/catalog/doc-import/detect-catalog';
import {
  applyReuseAuthorization,
  authorizeCatalogAiProcessing,
  bulkUpdateDocumentaryRows,
  createDocumentaryImport,
  createReuseAuthorization,
  enrichDocumentaryImport,
  listDocumentaryImports,
  listReuseAuthorizations,
  loadDocumentaryBoard,
  processDocumentaryChunk,
  reviewDocumentaryImage,
  reviewDocumentaryRows,
  revokeReuseAuthorization,
  setDocumentaryJobStatus,
  updateDocumentaryRow,
} from '@/lib/catalog/doc-import/store';
import { approvalMessage, confirmPreview, type ReviewImage, type ReviewImportMeta, type ReviewRow } from '@/lib/catalog/doc-import/review-board';
import { validateUpload } from '@/lib/catalog/doc-import/untrusted';
import type { SpreadsheetLayoutOverride } from '@/lib/catalog/doc-import/xlsx-layout';
import type { EnrichmentMode } from '@/lib/catalog/doc-import/enrich-fields';
import { UNIVERSAL_PROVIDER_TYPES, UNIVERSAL_REUSE_RIGHTS, catalogTreatmentAllowed } from '@/lib/catalog/universal-import';
import { CATALOG_AI_DISCLOSURE } from '@/lib/catalog/doc-import/ai-disclosure';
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

function parseLayout(formData: FormData): SpreadsheetLayoutOverride | null {
  const raw = String(formData.get('layout') ?? '').trim();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as SpreadsheetLayoutOverride;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export async function catalogAiStatusAction() {
  const auth = await actor();
  if (!auth.ok) return auth;
  const audit = auditCatalogAiActivation();
  return {
    ok: true as const,
    configured: audit.keyPresent && audit.callsAuthorized && audit.budgetEur != null && audit.budgetEur <= 2,
    audit,
  };
}

export async function inspectDocumentarySpreadsheetAction(formData: FormData) {
  const auth = await actor();
  if (!auth.ok) return auth;
  const file = asFile(formData.get('catalog'));
  if (!file) return { ok: false as const, error: 'Selecciona un catálogo.' };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const valid = validateUpload({ name: file.name, bytes, role: 'catalog' });
  if (!valid.ok) return valid;
  const detected = await detectCatalogFile({ name: file.name, bytes, layout: parseLayout(formData) });
  const estimate = estimateDocumentaryCost({
    pages: valid.format === 'pdf' ? Math.max(1, detected.estimatedPresentations) : 1,
    presentations: detected.estimatedPresentations,
    scanned: false,
    allowAi: true,
  });
  const audit = auditCatalogAiActivation();
  return {
    ok: true as const,
    sheets: detected.sheets,
    detected,
    estimate,
    aiConfigured: audit.keyPresent && audit.callsAuthorized && audit.budgetEur != null && audit.budgetEur <= 2,
    aiPending: audit.pending,
  };
}

export async function estimateDocumentaryImportAction(formData: FormData) {
  const auth = await actor();
  if (!auth.ok) return auth;
  const file = asFile(formData.get('catalog'));
  if (!file) return { ok: false as const, error: 'Selecciona un catálogo.' };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const valid = validateUpload({ name: file.name, bytes, role: 'catalog' });
  if (!valid.ok) return valid;
  const detected = await detectCatalogFile({ name: file.name, bytes });
  const mode = String(formData.get('modo') ?? 'conventional');
  const pages = file.name.toLowerCase().endsWith('.pdf') ? Math.max(1, detected.estimatedPresentations) : 1;
  const estimate = estimateDocumentaryCost({
    pages,
    presentations: detected.estimatedPresentations,
    scanned: false,
    allowAi: mode === 'ai' || mode === 'incomplete',
  });
  const rights = String(formData.get('rights') ?? '') || 'unreviewed';
  const imageRights = String(formData.get('imageRights') ?? '') || 'unreviewed';
  const gate = catalogAiGate({
    fictitious: `${formData.get('sourceName') ?? ''} ${file.name}`.toLowerCase().includes('ficticio')
      || `${formData.get('sourceName') ?? ''} ${file.name}`.toLowerCase().includes('prueba'),
    rightsReviewed: rights !== 'unreviewed',
    aiAuthorized: formData.get('autorizarIaOpenAI') === '1',
    treatmentAllowed: catalogTreatmentAllowed(rights) && catalogTreatmentAllowed(imageRights),
    estimateAccepted: true,
    maxEur: Number(formData.get('maxEur') || 0) || null,
    estimatedEur: estimate.estimatedEur,
  });
  return { ok: true as const, estimate, gate, format: valid.format, sha256: valid.sha256, disclosure: CATALOG_AI_DISCLOSURE };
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
  const rights = String(formData.get('rights') ?? '') || 'unreviewed';
  const imageRights = String(formData.get('imageRights') ?? '') || 'unreviewed';
  if (!UNIVERSAL_PROVIDER_TYPES.includes(providerType as (typeof UNIVERSAL_PROVIDER_TYPES)[number])) {
    return { ok: false as const, error: 'Selecciona el tipo de proveedor.' };
  }
  if (!UNIVERSAL_REUSE_RIGHTS.includes(rights as (typeof UNIVERSAL_REUSE_RIGHTS)[number])) {
    return { ok: false as const, error: 'Indica los derechos de reutilización de textos.' };
  }
  if (formData.get('autorizarIaOpenAI') === '1' && (!catalogTreatmentAllowed(rights) || !catalogTreatmentAllowed(imageRights))) {
    return { ok: false as const, error: 'El tratamiento de este catálogo está denegado. No se autoriza el envío a OpenAI.' };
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
      laboratory: String(formData.get('laboratory') ?? '').trim() || 'Pendiente de identificación',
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
      aiAuthorized: formData.get('autorizarIaOpenAI') === '1',
      layout: {
        ...(parseLayout(formData) ?? {}),
        mode: (['conventional', 'ai', 'incomplete'].includes(String(formData.get('modo') ?? ''))
          ? String(formData.get('modo'))
          : 'conventional') as SpreadsheetLayoutOverride['mode'],
        maxEur: Number(formData.get('maxEur') || 0) || null,
        acceptEstimate: formData.get('aceptarEstimacion') === '1',
      },
    });
    revalidatePath('/catalogo');
    return { ok: true as const, id: created.id, reused: created.reused };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'No se ha podido guardar el catálogo.' };
  }
}

export async function authorizeCatalogAiProcessingAction(importId: string, authorized: boolean) {
  const auth = await actor();
  if (!auth.ok) return auth;
  try {
    const result = await authorizeCatalogAiProcessing(auth.profileId, importId, auth.name, authorized);
    revalidatePath('/catalogo');
    revalidatePath(`/catalogo/revision/${importId}`);
    return { ok: true as const, result };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'No se ha podido registrar la autorización de IA.' };
  }
}

export async function enrichDocumentaryImportAction(importId: string, mode: EnrichmentMode) {
  const auth = await actor();
  if (!auth.ok) return auth;
  try {
    const result = await enrichDocumentaryImport(auth.profileId, importId, mode, auth.name);
    revalidatePath('/catalogo');
    revalidatePath(`/catalogo/revision/${importId}`);
    return { ok: true as const, result };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'No se ha podido enriquecer el catálogo.' };
  }
}

export async function processDocumentaryImportAction(importId: string) {
  const auth = await actor();
  if (!auth.ok) return auth;
  try {
    const result = await processDocumentaryChunk(auth.profileId, importId, auth.name);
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
  try {
    const result = await reviewDocumentaryRows(auth.profileId, importId, action, rowIds);
    revalidatePath('/catalogo');
    revalidatePath(`/catalogo/revision/${importId}`);
    return { ok: true as const, updated: result.updated, message: approvalMessage(action, result.updated) };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'No se ha podido actualizar la revisión.' };
  }
}

export async function updateDocumentaryRowAction(importId: string, rowId: string, patch: Record<string, string>) {
  const auth = await actor();
  if (!auth.ok) return auth;
  try {
    await updateDocumentaryRow(auth.profileId, importId, rowId, patch);
    revalidatePath('/catalogo');
    return { ok: true as const };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'No se ha podido guardar la ficha.' };
  }
}

export async function bulkUpdateDocumentaryRowsAction(importId: string, rowIds: string[], patch: Record<string, string>) {
  const auth = await actor();
  if (!auth.ok) return auth;
  await bulkUpdateDocumentaryRows(auth.profileId, importId, rowIds, patch);
  revalidatePath('/catalogo');
  return { ok: true as const };
}

export async function previewDocumentaryConfirmAction(importId: string) {
  const auth = await actor();
  if (!auth.ok) return auth;
  const data = await loadDocumentaryBoard(auth.profileId, importId);
  const board = (data.board ?? {}) as Record<string, unknown>;
  const meta: ReviewImportMeta = {
    rights: String(board.rights ?? 'unreviewed'),
    imageRights: String(board.imageRights ?? 'unreviewed'),
    laboratory: board.laboratory ? String(board.laboratory) : null,
    actorName: board.actorName ? String(board.actorName) : null,
    createdAt: board.createdAt ? String(board.createdAt) : null,
    confirmedAt: board.confirmedAt ? String(board.confirmedAt) : null,
    status: String(board.status ?? ''),
  };
  return { ok: true as const, preview: confirmPreview(data.rows as ReviewRow[], meta, data.images as ReviewImage[]) };
}

export async function listReuseAuthorizationsAction(importId: string) {
  const auth = await actor();
  if (!auth.ok) return auth;
  try {
    return { ok: true as const, rows: await listReuseAuthorizations(auth.profileId, importId) };
  } catch {
    return { ok: true as const, rows: [] };
  }
}

export async function createReuseAuthorizationAction(formData: FormData) {
  const auth = await actor();
  if (!auth.ok) return auth;
  try {
    const file = asFile(formData.get('document'));
    const bytes = file ? new Uint8Array(await file.arrayBuffer()) : null;
    const id = await createReuseAuthorization(auth.profileId, {
      scopeKind: String(formData.get('scopeKind') ?? ''),
      scopeValue: String(formData.get('scopeValue') ?? ''),
      importId: String(formData.get('importId') ?? '') || null,
      rowId: String(formData.get('rowId') ?? '') || null,
      textRights: String(formData.get('textRights') ?? 'unreviewed'),
      imageRights: String(formData.get('imageRights') ?? 'unreviewed'),
      publicationAllowed: formData.get('publicationAllowed') === '1',
      channels: String(formData.get('channels') ?? '').split(',').map((item) => item.trim()).filter(Boolean),
      evidenceEmail: String(formData.get('evidenceEmail') ?? '') || null,
      evidenceNote: String(formData.get('evidenceNote') ?? '') || null,
      documentFileName: file?.name ?? null,
      documentMime: file?.type ?? null,
      documentBytes: bytes,
      grantedOn: String(formData.get('grantedOn') ?? '') || null,
      expiresOn: String(formData.get('expiresOn') ?? '') || null,
      scopeText: String(formData.get('scopeText') ?? '') || null,
      applyFuture: formData.get('applyFuture') === '1',
      actorName: auth.name,
    });
    revalidatePath('/catalogo');
    return { ok: true as const, id };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'No se ha podido registrar la autorización.' };
  }
}

export async function revokeReuseAuthorizationAction(authorizationId: string) {
  const auth = await actor();
  if (!auth.ok) return auth;
  await revokeReuseAuthorization(auth.profileId, authorizationId);
  revalidatePath('/catalogo');
  return { ok: true as const };
}

export async function applyReuseAuthorizationAction(importId: string, authorizationId: string) {
  const auth = await actor();
  if (!auth.ok) return auth;
  try {
    await applyReuseAuthorization(auth.profileId, importId, authorizationId);
    revalidatePath('/catalogo');
    revalidatePath(`/catalogo/revision/${importId}`);
    return { ok: true as const };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'No se ha podido aplicar la autorización.' };
  }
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
