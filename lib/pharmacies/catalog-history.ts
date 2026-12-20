/**
 * Presentación del historial de cambios del catálogo.
 * Sin UUID ni códigos internos en textos de usuario.
 */

import { formatCurrency, formatDateTime, formatNumber } from '../format.ts';

function pharmacyRoleLabel(roleKey: string): string {
  if (roleKey === 'PHARMACY_OWNER') return 'Propietario';
  if (roleKey === 'PHARMACY_ADMIN') return 'Administrador';
  if (roleKey === 'PHARMACIST') return 'Farmacéutico';
  if (roleKey === 'STAFF') return 'Empleado';
  return 'Usuario de farmacia';
}

export const CATALOG_HISTORY_UNAVAILABLE = 'Información no disponible';

export type CatalogHistoryTab = 'all' | 'individual' | 'imports';

export type CatalogHistoryOrigin = 'manual' | 'import' | 'revert' | 'system';

export type CatalogHistoryOperation =
  | 'create'
  | 'update'
  | 'archive'
  | 'restore'
  | 'import'
  | 'revert';

export type CatalogHistoryField = {
  fieldKey: string;
  oldValue: string | null;
  newValue: string | null;
};

export type CatalogHistoryListItem = {
  rowKind: 'product' | 'import' | 'revert';
  rowId: string;
  occurredAt: string;
  actorProfileId: string | null;
  actorRoleKey: string | null;
  actorDisplayName: string;
  productName: string;
  productSku: string | null;
  operationType: CatalogHistoryOperation | string;
  origin: CatalogHistoryOrigin | string;
  importJobId: string | null;
  importStatus: string | null;
  importSummary: Record<string, unknown>;
  sourceFilename: string | null;
  eventId: string | null;
  fieldCount: number;
  fields: CatalogHistoryField[];
};

export const CATALOG_HISTORY_FIELD_LABELS: Record<string, string> = {
  name: 'Nombre',
  description: 'Descripción',
  brand: 'Marca',
  category: 'Categoría',
  subcategory: 'Subcategoría',
  sku: 'SKU',
  ean: 'EAN',
  national_code: 'Código Nacional',
  laboratory: 'Laboratorio',
  source_family: 'Familia de origen',
  source_subfamily: 'Subfamilia de origen',
  price: 'Precio',
  stock: 'Stock',
  min_stock: 'Stock mínimo',
  availability_status: 'Disponibilidad',
  is_active: 'Estado',
  is_featured: 'Destacado',
  classification_status: 'Clasificación',
};

export const CATALOG_HISTORY_CHANGE_TYPES: Array<{
  value: string;
  label: string;
}> = [
  { value: 'create', label: 'Alta' },
  { value: 'update', label: 'Modificación' },
  { value: 'archive', label: 'Archivado' },
  { value: 'restore', label: 'Reactivación' },
  { value: 'import', label: 'Importación' },
  { value: 'revert', label: 'Reversión' },
];

export const CATALOG_HISTORY_ORIGINS: Array<{ value: string; label: string }> = [
  { value: 'manual', label: 'Manual' },
  { value: 'import', label: 'Importación' },
  { value: 'revert', label: 'Reversión' },
  { value: 'system', label: 'Sistema' },
];

const IMPORT_STATUS_LABELS: Record<string, string> = {
  running: 'En proceso',
  processing: 'En proceso',
  pending: 'Pendiente',
  completed: 'Completada',
  failed: 'Fallida',
  reverted: 'Revertida',
  partially_reverted: 'Revertida parcialmente',
};

const AVAILABILITY_LABELS: Record<string, string> = {
  available: 'En stock',
  on_request: 'Disponible bajo pedido',
  confirm_with_pharmacy: 'Consultar disponibilidad',
  unavailable: 'No disponible',
};

export function catalogHistoryFieldLabel(fieldKey: string): string {
  return CATALOG_HISTORY_FIELD_LABELS[fieldKey] ?? 'Campo';
}

export function catalogHistoryOperationLabel(
  operation: string,
  fieldCount = 1
): string {
  if (operation === 'create') return 'Alta';
  if (operation === 'archive') return 'Archivado';
  if (operation === 'restore') return 'Reactivación';
  if (operation === 'import') return 'Importación';
  if (operation === 'revert') return 'Reversión';
  if (operation === 'update' && fieldCount > 1) return 'Modificación';
  return 'Modificación';
}

export function catalogHistoryOriginLabel(origin: string): string {
  if (origin === 'manual') return 'Manual';
  if (origin === 'import') return 'Importación';
  if (origin === 'revert') return 'Reversión';
  if (origin === 'system') return 'Sistema';
  return CATALOG_HISTORY_UNAVAILABLE;
}

export function catalogHistoryImportStatusLabel(status: string | null): string {
  if (!status) return CATALOG_HISTORY_UNAVAILABLE;
  return IMPORT_STATUS_LABELS[status] ?? 'Estado actualizado';
}

export function catalogHistoryRoleLabel(roleKey: string | null): string {
  if (!roleKey) return CATALOG_HISTORY_UNAVAILABLE;
  if (roleKey === 'PLATFORM') return 'Superadministrador';
  return pharmacyRoleLabel(roleKey);
}

export function catalogHistoryActorLine(
  name: string | null | undefined,
  roleKey: string | null | undefined
): string {
  const display = name?.trim() || CATALOG_HISTORY_UNAVAILABLE;
  if (!roleKey) return display;
  return `${display} · ${catalogHistoryRoleLabel(roleKey)}`;
}

export function formatCatalogHistoryDateTime(iso: string | null): string {
  if (!iso) return CATALOG_HISTORY_UNAVAILABLE;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return CATALOG_HISTORY_UNAVAILABLE;
  return formatDateTime(iso).replace(', ', ' ');
}

export function formatCatalogHistoryFieldValue(
  fieldKey: string,
  value: string | null
): string {
  if (value == null || value === '') return '—';
  if (fieldKey === 'price') {
    const n = Number(value);
    if (!Number.isFinite(n)) return CATALOG_HISTORY_UNAVAILABLE;
    return formatCurrency(n);
  }
  if (fieldKey === 'stock' || fieldKey === 'min_stock') {
    const n = Number(value);
    if (!Number.isFinite(n)) return value;
    return formatNumber(n);
  }
  if (fieldKey === 'availability_status') {
    return AVAILABILITY_LABELS[value] ?? value;
  }
  if (fieldKey === 'is_active') {
    if (value === 'true') return 'Activo';
    if (value === 'false') return 'Archivado';
  }
  if (fieldKey === 'is_featured') {
    if (value === 'true') return 'Sí';
    if (value === 'false') return 'No';
  }
  return value;
}

export function catalogHistoryPrimaryChange(item: CatalogHistoryListItem): {
  typeLabel: string;
  before: string;
  after: string;
} {
  if (item.rowKind === 'import') {
    return {
      typeLabel: 'Importación',
      before: '—',
      after: item.sourceFilename || item.productName,
    };
  }
  if (item.rowKind === 'revert') {
    return {
      typeLabel: 'Reversión',
      before: '—',
      after: item.sourceFilename || item.productName,
    };
  }
  if (item.fields.length === 1) {
    const field = item.fields[0]!;
    return {
      typeLabel:
        item.operationType === 'update'
          ? catalogHistoryFieldLabel(field.fieldKey)
          : catalogHistoryOperationLabel(item.operationType, 1),
      before: formatCatalogHistoryFieldValue(field.fieldKey, field.oldValue),
      after: formatCatalogHistoryFieldValue(field.fieldKey, field.newValue),
    };
  }
  if (item.fields.length > 1) {
    return {
      typeLabel: catalogHistoryOperationLabel(
        item.operationType,
        item.fields.length
      ),
      before: '—',
      after: `${item.fields.length} campos`,
    };
  }
  return {
    typeLabel: catalogHistoryOperationLabel(item.operationType, item.fieldCount),
    before: CATALOG_HISTORY_UNAVAILABLE,
    after: CATALOG_HISTORY_UNAVAILABLE,
  };
}

export function catalogHistoryProductCodes(input: {
  sku?: string | null;
  ean?: string | null;
  nationalCode?: string | null;
}): string {
  const parts = [input.sku, input.nationalCode, input.ean]
    .map((value) => value?.trim())
    .filter((value): value is string => Boolean(value));
  return parts.length > 0 ? parts.join(' · ') : '—';
}

export function catalogHistoryImportActionLabel(action: string): string {
  if (action === 'create') return 'Alta';
  if (action === 'update') return 'Modificación';
  if (action === 'unchanged') return 'Sin cambios';
  if (action === 'skip') return 'Omisión';
  if (action === 'error') return 'Error';
  if (action === 'revert') return 'Reversión';
  if (action === 'archive') return 'Archivado';
  if (action === 'restore') return 'Reactivación';
  return catalogHistoryOperationLabel(action);
}

export function catalogHistoryImportResultLabel(
  resultKey: string,
  skipReason?: string | null
): string {
  if (resultKey === 'applied') return 'Aplicada';
  if (resultKey === 'unchanged') return 'Sin cambios en los campos';
  if (resultKey === 'reverted') return 'Revertida';
  if (resultKey === 'error') return 'No aplicada';
  if (resultKey === 'skipped') {
    if (skipReason === 'nombre_invalido') return 'Omitida: nombre no válido';
    if (skipReason?.startsWith('producto_no_editable_')) {
      return 'Omitida: producto no editable';
    }
    return 'Omitida';
  }
  return CATALOG_HISTORY_UNAVAILABLE;
}

export const CATALOG_HISTORY_LEGACY_IMPORT_COUNTERS =
  'En esta importación, Actualizados corresponde al registro anterior: cuenta las coincidencias guardadas aunque no hubiera cambios de campos. Sin cambios no formaba parte de ese contador. El detalle indica las filas sin cambios.';

export const CATALOG_HISTORY_LEGACY_IMPORT_LIST =
  'Las importaciones anteriores conservan el contador previo: Actualizados incluye las coincidencias guardadas aunque no hubiera cambios de campos, y Sin cambios se muestra como —. El detalle de esas importaciones indica las filas sin cambios.';

export function catalogHistoryImportUsesLegacyCounters(
  summary: Record<string, unknown> | null | undefined
): boolean {
  if (!summary) return false;
  const hasUpdated = summary.updated != null && summary.updated !== '';
  const hasUnchanged = summary.unchanged != null && summary.unchanged !== '';
  return hasUpdated && !hasUnchanged;
}

export function catalogHistoryImportCounterValue(
  summary: Record<string, unknown> | null | undefined,
  key: string
): string {
  if (!summary || summary[key] == null || summary[key] === '') return '—';
  const n = Number(summary[key]);
  if (!Number.isFinite(n)) return '—';
  return String(n);
}

export function catalogHistoryVisibleImportCounters(
  summary: Record<string, unknown> | null | undefined
): Array<{ key: string; label: string; value: number }> {
  if (!summary) return [];
  const mapping: Array<[string, string]> = [
    ['processed', 'Filas procesadas'],
    ['created', 'Productos nuevos'],
    ['updated', 'Productos actualizados'],
    ['unchanged', 'Sin cambios'],
    ['skipped', 'Omitidos'],
    ['duplicates', 'Duplicados'],
    ['errors', 'Inválidos'],
    ['pending_classification', 'Pendientes de clasificación'],
    ['pending_review', 'Pendientes de revisión'],
  ];
  const out: Array<{ key: string; label: string; value: number }> = [];
  for (const [key, label] of mapping) {
    if (summary[key] == null || summary[key] === '') continue;
    const n = Number(summary[key]);
    if (!Number.isFinite(n)) continue;
    out.push({ key, label, value: n });
  }
  return out;
}

export function canViewCatalogHistory(
  capability: 'read' | 'manage' | 'stock'
): boolean {
  return capability === 'manage';
}

function madridWallTimeToUtcIso(
  dateYmd: string,
  hour: number,
  minute: number,
  second: number,
  ms: number
): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateYmd)) return null;
  const [year, month, day] = dateYmd.split('-').map(Number);
  let utc = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  for (let i = 0; i < 3; i += 1) {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Madrid',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(utc));
    const read = (type: string) =>
      Number(parts.find((part) => part.type === type)?.value ?? 0);
    const displayed = Date.UTC(
      read('year'),
      read('month') - 1,
      read('day'),
      read('hour'),
      read('minute'),
      read('second'),
      ms
    );
    const desired = Date.UTC(year, month - 1, day, hour, minute, second, ms);
    utc += desired - displayed;
  }
  return new Date(utc).toISOString();
}

export function madridDayStartIso(dateYmd: string): string | null {
  return madridWallTimeToUtcIso(dateYmd, 0, 0, 0, 0);
}

export function madridDayEndIso(dateYmd: string): string | null {
  return madridWallTimeToUtcIso(dateYmd, 23, 59, 59, 999);
}

export function mapCatalogHistoryListItem(
  raw: Record<string, unknown>
): CatalogHistoryListItem {
  const fieldsRaw = Array.isArray(raw.fields) ? raw.fields : [];
  return {
    rowKind:
      raw.row_kind === 'import' || raw.row_kind === 'revert'
        ? raw.row_kind
        : 'product',
    rowId: String(raw.row_id ?? ''),
    occurredAt: String(raw.occurred_at ?? ''),
    actorProfileId: (raw.actor_profile_id as string | null) ?? null,
    actorRoleKey: (raw.actor_role_key as string | null) ?? null,
    actorDisplayName:
      String(raw.actor_display_name ?? '').trim() ||
      CATALOG_HISTORY_UNAVAILABLE,
    productName:
      String(raw.product_name ?? '').trim() || CATALOG_HISTORY_UNAVAILABLE,
    productSku: (raw.product_sku as string | null) ?? null,
    operationType: String(raw.operation_type ?? 'update'),
    origin: String(raw.origin ?? 'manual'),
    importJobId: (raw.import_job_id as string | null) ?? null,
    importStatus: (raw.import_status as string | null) ?? null,
    importSummary:
      raw.import_summary && typeof raw.import_summary === 'object'
        ? (raw.import_summary as Record<string, unknown>)
        : {},
    sourceFilename: (raw.source_filename as string | null) ?? null,
    eventId: (raw.event_id as string | null) ?? null,
    fieldCount: Number(raw.field_count ?? 0),
    fields: fieldsRaw.map((f) => {
      const row = f as Record<string, unknown>;
      return {
        fieldKey: String(row.field_key ?? ''),
        oldValue: (row.old_value as string | null) ?? null,
        newValue: (row.new_value as string | null) ?? null,
      };
    }),
  };
}
