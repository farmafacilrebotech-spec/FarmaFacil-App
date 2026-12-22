'use server';

import { requireIsolatedSuperAdmin } from '@/lib/catalog/isolated-access';
import { inspectSpreadsheetBytes } from '@/lib/import/parse-file';
import {
  IMPORT_GROUPS,
  UNIVERSAL_PROVIDER_TYPES,
  UNIVERSAL_REUSE_RIGHTS,
  suggestUniversalMapping,
  type ColumnMapping,
  type UniversalProviderType,
  type UniversalReuseRights,
} from '@/lib/catalog/universal-import';
import { parseCatalogDate } from '@/lib/catalog/import-session';
import {
  appendImportActivity,
  cancelStoredImport,
  confirmStoredImport,
  finishStoredAnalysis,
  importReportCsv,
  listImportMappings,
  purgeStoredReview,
  saveImportMapping,
  validateAndStoreImport,
} from '@/lib/catalog/universal-import-store';

type Failure = { ok: false; error: string };

async function actor(): Promise<
  { ok: true; profileId: string; name: string } | Failure
> {
  const access = await requireIsolatedSuperAdmin();
  if (access.status !== 'authorized') {
    return { ok: false, error: 'Solo el SuperAdmin Total puede importar catálogos.' };
  }
  return { ok: true, profileId: access.staff.profile_id, name: access.staff.full_name };
}

function asProvider(value: string): UniversalProviderType | null {
  return UNIVERSAL_PROVIDER_TYPES.includes(value as UniversalProviderType)
    ? (value as UniversalProviderType)
    : null;
}

function asRights(value: string): UniversalReuseRights | null {
  return UNIVERSAL_REUSE_RIGHTS.includes(value as UniversalReuseRights)
    ? (value as UniversalReuseRights)
    : null;
}

export async function inspectCatalogFileAction(formData: FormData) {
  const who = await actor();
  if (!who.ok) return who;
  const file = formData.get('archivo');
  if (!(file instanceof File)) return { ok: false as const, error: 'Selecciona un archivo .xlsx o .csv.' };
  const inspected = await inspectSpreadsheetBytes({
    name: file.name,
    bytes: new Uint8Array(await file.arrayBuffer()),
    type: file.type,
  });
  if (!inspected.ok) return inspected;
  const mappings = await listImportMappings(who.profileId);
  return {
    ok: true as const,
    fileName: file.name,
    sheets: inspected.sheets.map((sheet) => ({
      name: sheet.name,
      headers: sheet.headers,
      rowCount: sheet.rows.length,
      samples: sheet.rows.slice(0, 5),
      mapping: suggestUniversalMapping(sheet.headers),
    })),
    mappings,
    groups: IMPORT_GROUPS,
  };
}

export async function saveCatalogMappingAction(input: {
  providerName: string;
  providerType: string;
  mapping: ColumnMapping;
}) {
  const who = await actor();
  if (!who.ok) return who;
  const providerType = asProvider(input.providerType);
  const providerName = input.providerName.trim();
  if (!providerType || !providerName) {
    return { ok: false as const, error: 'Indica el nombre y el tipo de proveedor antes de guardar el mapeo.' };
  }
  await saveImportMapping({
    profileId: who.profileId,
    providerName,
    providerType,
    mapping: input.mapping,
  });
  return { ok: true as const };
}

export async function validateCatalogFileAction(formData: FormData) {
  const who = await actor();
  if (!who.ok) return who;
  const file = formData.get('archivo');
  if (!(file instanceof File)) return { ok: false as const, error: 'Vuelve a seleccionar el archivo.' };
  const providerType = asProvider(String(formData.get('tipo') ?? ''));
  const rights = asRights(String(formData.get('derechos') ?? ''));
  const sourceName = String(formData.get('fuente') ?? '').trim();
  const sheetName = String(formData.get('hoja') ?? '');
  if (!providerType || !rights || !sourceName) {
    return { ok: false as const, error: 'Completa la fuente, el tipo de proveedor y los derechos.' };
  }
  let mapping: ColumnMapping;
  try {
    mapping = JSON.parse(String(formData.get('mapeo') ?? '{}')) as ColumnMapping;
  } catch {
    return { ok: false as const, error: 'El mapeo de columnas no es válido.' };
  }
  const inspected = await inspectSpreadsheetBytes({
    name: file.name,
    bytes: new Uint8Array(await file.arrayBuffer()),
    type: file.type,
  });
  if (!inspected.ok) return inspected;
  const sheet = inspected.sheets.find((item) => item.name === sheetName) ?? inspected.sheets[0];
  if (!sheet) return { ok: false as const, error: 'No se ha encontrado la hoja seleccionada.' };
  const parsedDate = parseCatalogDate(String(formData.get('fecha') ?? ''));
  if ('error' in parsedDate) return { ok: false as const, error: parsedDate.error };
  const stored = await validateAndStoreImport({
    profileId: who.profileId,
    actorName: who.name,
    fileName: file.name,
    sheet,
    sheetName: sheet.name,
    mapping,
    sourceName,
    providerType,
    catalogOn: parsedDate.catalogOn,
    catalogPrecision: parsedDate.precision,
    origin: String(formData.get('procedencia') ?? '').trim(),
    reuseRights: rights,
    restrictions: String(formData.get('restricciones') ?? '').trim(),
  });
  return { ok: true as const, ...stored, rights };
}

export async function confirmCatalogImportAction(input: {
  importId: string;
  groups: string[];
  approvedRows: number[];
  rejectedRows: number[];
}) {
  const who = await actor();
  if (!who.ok) return who;
  if (!/^[0-9a-f-]{36}$/i.test(input.importId)) {
    return { ok: false as const, error: 'La importación no es válida.' };
  }
  try {
    const result = await confirmStoredImport({
      profileId: who.profileId,
      importId: input.importId,
      groups: input.groups,
      approvedRows: input.approvedRows.filter((row) => Number.isInteger(row)),
      rejectedRows: input.rejectedRows.filter((row) => Number.isInteger(row)),
    });
    return { ok: true as const, result };
  } catch (error) {
    const detail = error instanceof Error ? error.message : '';
    if (detail.includes('catalog_import_rights_not_cleared')) {
      return {
        ok: false as const,
        error: 'Los derechos de reutilización no están acreditados. El análisis puede finalizarse sin incorporar referencias al maestro.',
      };
    }
    return { ok: false as const, error: 'No se ha podido confirmar la importación.' };
  }
}

export async function cancelCatalogImportAction(importId: string) {
  const who = await actor();
  if (!who.ok) return who;
  if (!/^[0-9a-f-]{36}$/i.test(importId)) {
    return { ok: false as const, error: 'La importación no es válida.' };
  }
  try {
    await cancelStoredImport(who.profileId, importId);
  } catch {
    return { ok: false as const, error: 'Esta importación no se puede cancelar.' };
  }
  await appendImportActivity({
    profileId: who.profileId,
    importId,
    action: 'cancelled',
    actorName: who.name,
  });
  return { ok: true as const };
}

export async function finishCatalogAnalysisAction(importId: string) {
  const who = await actor();
  if (!who.ok) return who;
  if (!/^[0-9a-f-]{36}$/i.test(importId)) {
    return { ok: false as const, error: 'La importación no es válida.' };
  }
  try {
    await finishStoredAnalysis(who.profileId, importId, who.name);
  } catch {
    return { ok: false as const, error: 'El análisis ya no está pendiente de cierre.' };
  }
  return { ok: true as const };
}

export async function purgeCatalogReviewAction(importId: string) {
  const who = await actor();
  if (!who.ok) return who;
  if (!/^[0-9a-f-]{36}$/i.test(importId)) {
    return { ok: false as const, error: 'La importación no es válida.' };
  }
  try {
    await purgeStoredReview(who.profileId, importId, who.name);
  } catch {
    return { ok: false as const, error: 'Los datos de revisión de esta sesión se conservan.' };
  }
  return { ok: true as const };
}

export async function downloadCatalogReportAction(importId: string) {
  const who = await actor();
  if (!who.ok) return who;
  if (!/^[0-9a-f-]{36}$/i.test(importId)) {
    return { ok: false as const, error: 'La importación no es válida.' };
  }
  const csv = await importReportCsv(who.profileId, importId);
  return { ok: true as const, csv };
}
