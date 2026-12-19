import { headerLooksLikeCostPrice } from './import-column-profile.ts';
import { proposeImportCategory } from './import-category-proposal.ts';
import type { CategoryEquivalence } from './import-equivalences.ts';
import { resolveCategoryLabel } from '../catalog/taxonomy.ts';
import {
  CLIENT_AVAILABILITY_COPY,
  resolveAvailabilityFromStock,
  type ProductAvailabilityStatus,
} from '../catalog/stock-policy.ts';
import {
  IMPORT_MAX_ROWS,
  autoMapColumns,
  cellAt,
  parseNumberLoose,
  type ColumnMapping,
  type ColumnMappingHint,
  type ParsedSpreadsheet,
} from '../import/spreadsheet.ts';
import type { PharmacyProduct } from './products-types.ts';
import {
  isBlankCell,
  isBlankProductDraft,
  isInvalidProductName,
  isJunkStructuralRow,
  looksLikeEan13,
  looksLikeNationalCode,
  normalizeIdentifier,
} from './product-import-validate.ts';

export const PRODUCT_COLUMN_HINTS: ColumnMappingHint[] = [
  {
    field: 'name',
    label: 'Producto',
    required: true,
    aliases: [
      'producto',
      'articulo',
      'artículo',
      'nombre',
      'nombre articulo',
      'nombre del articulo',
      'nombre comercial',
      'descripcion',
      'descripcion articulo',
      'descripcion del articulo',
      'denominacion',
      'name',
      'product',
      'item',
    ],
  },
  {
    field: 'nationalCode',
    label: 'Código Nacional',
    aliases: [
      'codigo nacional',
      'código nacional',
      'cod nacional',
      'codigo nac',
      'cod nac',
      'cn',
      'national code',
    ],
  },
  {
    field: 'ean',
    label: 'EAN',
    aliases: [
      'ean',
      'ean13',
      'ean 13',
      'codigo de barras',
      'código de barras',
      'codigo barras',
      'cod barras',
      'codigo ean',
      'barcode',
      'gtin',
    ],
  },
  {
    field: 'sku',
    label: 'Código interno / SKU',
    aliases: [
      'sku',
      'codigo interno',
      'código interno',
      'codigo articulo',
      'cod articulo',
      'id articulo',
      'referencia interna',
      'referencia',
      'ref',
      'ref interna',
      'codigo origen',
      'código origen',
      'codigo',
    ],
  },
  {
    field: 'price',
    label: 'PVP',
    aliases: [
      'pvp',
      'p v p',
      'pvp iva',
      'pvp con iva',
      'precio pvp',
      'precio publico',
      'precio venta publico',
      'precio venta',
      'precio de venta',
      'precio con iva',
      'precio',
      'price',
      'importe',
    ],
  },
  {
    field: 'stock',
    label: 'Stock (opcional)',
    aliases: [
      'stock actual',
      'stock disponible',
      'existencias actuales',
      'unidades stock',
      'stock',
      'existencias',
      'unidades',
      'uds',
      'cantidad',
      'inventory',
      'qty',
    ],
  },
  {
    field: 'minStock',
    label: 'Stock mínimo (opcional)',
    aliases: [
      'stock minimo',
      'stock mínimo',
      'min stock',
      'stock min',
      'existencia minima',
    ],
  },
  {
    field: 'sourceFamily',
    label: 'Familia / grupo de origen',
    aliases: [
      'familia comercial',
      'familia',
      'familia original',
      'family',
      'seccion',
      'grupo comercial',
      'grupo',
      'grupo origen',
      'categoria origen',
      'categoría origen',
      'categoria',
      'categoría',
    ],
  },
  {
    field: 'sourceSubfamily',
    label: 'Subfamilia original',
    aliases: [
      'subfamilia',
      'subfamilia original',
      'subgrupo',
      'subseccion',
      'subfamily',
    ],
  },
  {
    field: 'category',
    label: 'Categoría FarmaFácil',
    aliases: [
      'categoria farmafacil',
      'categoría farmafacil',
      'categoria ff',
      'categoría ff',
      'taxonomia',
      'taxonomía',
    ],
  },
  {
    field: 'brand',
    label: 'Marca',
    // No mapear «laboratorio» aquí: es un campo distinto.
    aliases: ['marca comercial', 'marca', 'brand', 'nombre marca'],
  },
  {
    field: 'laboratory',
    label: 'Laboratorio',
    aliases: [
      'laboratorio fabricante',
      'laboratorio',
      'lab',
      'fabricante',
      'laboratory',
    ],
  },
  {
    field: 'description',
    label: 'Descripción',
    aliases: [
      'descripcion larga',
      'detalle',
      'notas',
      'description',
    ],
  },
];

export type ProductImportDraft = {
  rowIndex: number;
  sku: string | null;
  ean: string | null;
  /** Código Nacional (CN). */
  nationalCode: string | null;
  name: string;
  brand: string | null;
  laboratory: string | null;
  category: string | null;
  sourceFamily: string | null;
  sourceSubfamily: string | null;
  description: string | null;
  price: number | null;
  stock: number | null;
  minStock: number | null;
  priceProvided: boolean;
  stockProvided: boolean;
  minStockProvided: boolean;
};

export type ProductImportIssue = {
  rowIndex: number;
  level: 'error' | 'warning';
  message: string;
};

/** Cambio detectado en preview (valor ya almacenado → valor del fichero). */
export type ProductImportFieldChange = {
  field: string;
  label: string;
  before: string;
  after: string;
};

export type ProductImportAction =
  | 'create'
  | 'update'
  | 'unchanged'
  | 'skip'
  | 'pending_classification'
  | 'review';

/** Precisión de `pharmacy_products.price` (numeric(12,2), mig. 020). */
export const PERSISTED_PRICE_DECIMALS = 2;

/** Normaliza PVP a la precisión real de persistencia (2 decimales). */
export function normalizePersistedPrice(value: number | string): number {
  const n = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(n)) return Number.NaN;
  const f = 10 ** PERSISTED_PRICE_DECIMALS;
  return Math.round(n * f) / f;
}

export function pricesEqualForImport(
  a: number | string,
  b: number | string
): boolean {
  const na = normalizePersistedPrice(a);
  const nb = normalizePersistedPrice(b);
  if (!Number.isFinite(na) || !Number.isFinite(nb)) return false;
  return na === nb;
}

function formatChangeValue(value: string | number | null | undefined): string {
  if (value == null) return '—';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '—';
    return String(value);
  }
  const t = value.trim();
  return t.length > 0 ? t : '—';
}

function availabilityChangeLabel(
  status:
    | ProductAvailabilityStatus
    | PharmacyProduct['availabilityStatus']
    | null
    | undefined
): string {
  if (status === 'available') return CLIENT_AVAILABILITY_COPY.inStock;
  if (status === 'on_request') return CLIENT_AVAILABILITY_COPY.onRequest;
  if (status === 'confirm_with_pharmacy') {
    return CLIENT_AVAILABILITY_COPY.askAvailability;
  }
  if (status === 'unavailable') return CLIENT_AVAILABILITY_COPY.unavailable;
  return '—';
}

export type ProductImportPreviewRow = {
  draft: ProductImportDraft;
  action: ProductImportAction;
  matchedProductId: string | null;
  issues: ProductImportIssue[];
  /** Campos que cambiarían respecto al producto emparejado (solo update). */
  changes: ProductImportFieldChange[];
};

export type ProductImportSummary = {
  /** Filas leídas del archivo (tras parseo). */
  rowsRead: number;
  /** Tope de filas de la app (IMPORT_MAX_ROWS). No hay truncado silencioso a 2.000. */
  rowLimit: number;
  /** true si el fichero alcanzó el tope de la app. */
  rowLimitReached: boolean;
  /** Filas vacías / placeholder descartadas. */
  emptyDiscarded: number;
  /**
   * Filas con datos inválidos (PVP/stock/nombre/estructural).
   * No incluye duplicados en fichero ni coincidencias ambiguas (van aparte).
   */
  invalidRows: number;
  /** Coincidencias ambiguas (identificadores cruzados o solo nombre). No se importan solas. */
  reviewRows: number;
  total: number;
  valid: number;
  warnings: number;
  errors: number;
  creates: number;
  updates: number;
  unchanged: number;
  skips: number;
  pendingClassification: number;
  /** Identificadores repetidos dentro del propio fichero (EAN/SKU/CN). */
  duplicatesInFile: number;
  unmatchedExisting: number;
};

/** Clave de nombre para detectar posibles coincidencias sin identificador. */
export function normalizeImportNameKey(
  name: string | null | undefined
): string | null {
  if (!name) return null;
  const key = name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
  return key.length >= 2 ? key : null;
}

function draftHasIdentifier(draft: {
  sku: string | null;
  ean: string | null;
  nationalCode: string | null;
}): boolean {
  return Boolean(draft.sku || draft.ean || draft.nationalCode);
}

function isFileDuplicateIssue(message: string): boolean {
  return /duplicado en el archivo/i.test(message);
}

export type ProductImportPreview = {
  headers: string[];
  mapping: ColumnMapping;
  rows: ProductImportPreviewRow[];
  summary: ProductImportSummary;
};

export function suggestProductColumnMapping(headers: string[]): ColumnMapping {
  const mapping = autoMapColumns(headers, PRODUCT_COLUMN_HINTS);
  const priceIndex = mapping.price;
  if (
    priceIndex != null &&
    headerLooksLikeCostPrice(headers[priceIndex] ?? '')
  ) {
    mapping.price = null;
  }
  return mapping;
}

function emptyToNull(value: string): string | null {
  const t = value.trim();
  if (!t || isBlankCell(t)) return null;
  return t;
}

/** Nombre oficial de una categoría comercial. Null si no es taxonomía FarmaFácil. */
function officialCommercialCategory(raw: string | null): string | null {
  if (!raw) return null;
  const resolved = resolveCategoryLabel(raw);
  if (!resolved?.isCommercial) return null;
  return resolved.name;
}

export function buildProductDrafts(
  sheet: ParsedSpreadsheet,
  mapping: ColumnMapping
): ProductImportDraft[] {
  return sheet.rows.map((row, idx) => {
    const rowIndex = idx + 2;
    const nameRaw = cellAt(row, mapping.name);
    const sku = normalizeIdentifier(cellAt(row, mapping.sku));
    let ean = normalizeIdentifier(cellAt(row, mapping.ean));
    let nationalCode = normalizeIdentifier(cellAt(row, mapping.nationalCode));
    const brand = emptyToNull(cellAt(row, mapping.brand));
    const laboratory = emptyToNull(cellAt(row, mapping.laboratory));
    let category = emptyToNull(cellAt(row, mapping.category));
    const sourceFamily = emptyToNull(cellAt(row, mapping.sourceFamily));
    const recognized =
      officialCommercialCategory(category) ??
      (category ? null : officialCommercialCategory(sourceFamily));
    if (recognized) category = recognized;
    const sourceSubfamily = emptyToNull(cellAt(row, mapping.sourceSubfamily));
    const description = emptyToNull(cellAt(row, mapping.description));
    const priceRaw = cellAt(row, mapping.price);
    const stockRaw = cellAt(row, mapping.stock);
    const minStockRaw = cellAt(row, mapping.minStock);
    // Precio/stock: celda con "0" cuenta como valor cero real (provided).
    const priceProvided = priceRaw.trim().length > 0;
    const stockProvided = stockRaw.trim().length > 0;
    const minStockProvided = minStockRaw.trim().length > 0;

    // Si «EAN» trae un CN (6–7 dígitos) y no hay CN explícito, reclasificar.
    if (ean && !nationalCode && looksLikeNationalCode(ean) && !looksLikeEan13(ean)) {
      nationalCode = ean;
      ean = null;
    }

    return {
      rowIndex,
      sku,
      ean,
      nationalCode,
      name: nameRaw.trim(),
      brand,
      laboratory,
      category,
      sourceFamily,
      sourceSubfamily,
      description,
      price: priceProvided
        ? (() => {
            const n = parseNumberLoose(priceRaw);
            return n == null ? null : normalizePersistedPrice(n);
          })()
        : null,
      stock: stockProvided ? parseNumberLoose(stockRaw) : null,
      minStock: minStockProvided ? parseNumberLoose(minStockRaw) : null,
      priceProvided,
      stockProvided,
      minStockProvided,
    };
  });
}

/**
 * Matching:
 * 1) EAN
 * 2) Código Nacional (`national_code`, también sku/ean legacy)
 * 3) SKU / código interno
 * Si EAN/CN/SKU apuntan a productos distintos → review (ambiguo).
 * Sin identificador: no se hace alta/actualización automática por nombre.
 * Si el nombre coincide con 1+ productos existentes → review (nunca create).
 */
export function buildProductImportPreview(
  sheet: ParsedSpreadsheet,
  mapping: ColumnMapping,
  existing: PharmacyProduct[],
  equivalences: readonly CategoryEquivalence[] = []
): ProductImportPreview {
  const drafts = buildProductDrafts(sheet, mapping).map((draft) => {
    const proposed = proposeImportCategory({
      category: draft.category,
      sourceFamily: draft.sourceFamily,
      sourceSubfamily: draft.sourceSubfamily,
      name: draft.name,
      equivalences,
    });
    if (!proposed || proposed === draft.category) return draft;
    return { ...draft, category: proposed };
  });
  const byEan = new Map<string, PharmacyProduct[]>();
  const bySku = new Map<string, PharmacyProduct[]>();
  const byCn = new Map<string, PharmacyProduct[]>();
  const byName = new Map<string, PharmacyProduct[]>();
  function pushMap(
    map: Map<string, PharmacyProduct[]>,
    key: string | null | undefined,
    product: PharmacyProduct
  ) {
    const k = (key ?? '').trim().toLowerCase();
    if (!k) return;
    const list = map.get(k) ?? [];
    list.push(product);
    map.set(k, list);
  }
  for (const p of existing) {
    pushMap(byEan, p.ean, p);
    pushMap(bySku, p.sku, p);
    pushMap(byCn, p.nationalCode, p);
    const nameKey = normalizeImportNameKey(p.name);
    if (nameKey) {
      const list = byName.get(nameKey) ?? [];
      list.push(p);
      byName.set(nameKey, list);
    }
    // Legacy: CN a veces quedó solo en sku.
    if (p.nationalCode && p.sku && p.nationalCode === p.sku) {
      /* already in bySku */
    } else if (!p.nationalCode && p.sku && /^\d{4,7}$/.test(p.sku.trim())) {
      pushMap(byCn, p.sku, p);
    }
  }

  const seenEan = new Map<string, number>();
  const seenSku = new Map<string, number>();
  const seenCn = new Map<string, number>();

  let emptyDiscarded = 0;
  let invalidRows = 0;
  let duplicatesInFile = 0;

  const rows: ProductImportPreviewRow[] = drafts.map((draft) => {
    const issues: ProductImportIssue[] = [];

    // Solo omitir filas realmente vacías / relleno Excel (ceros sin producto).
    // Stock 0 o stock no informado NO vacían un producto con nombre/identificador.
    if (isBlankProductDraft(draft)) {
      emptyDiscarded += 1;
      return {
        draft,
        action: 'skip' as const,
        matchedProductId: null,
        changes: [],
        issues: [
          {
            rowIndex: draft.rowIndex,
            level: 'warning' as const,
            message:
              'Fila vacía o relleno (sin nombre ni identificadores): se omitirá.',
          },
        ],
      };
    }

    if (isJunkStructuralRow(draft)) {
      invalidRows += 1;
      return {
        draft,
        action: 'skip' as const,
        matchedProductId: null,
        changes: [],
        issues: [
          {
            rowIndex: draft.rowIndex,
            level: 'warning' as const,
            message:
              'Fila estructural (cabecera repetida, subtotal u observación): se omitirá.',
          },
        ],
      };
    }

    if (isInvalidProductName(draft.name)) {
      issues.push({
        rowIndex: draft.rowIndex,
        level: 'error',
        message: 'Nombre de producto no válido.',
      });
    }
    if (draft.priceProvided && (draft.price == null || draft.price < 0)) {
      issues.push({
        rowIndex: draft.rowIndex,
        level: 'error',
        message: 'PVP inválido.',
      });
    }
    if (
      draft.stockProvided &&
      (draft.stock == null ||
        draft.stock < 0 ||
        !Number.isInteger(draft.stock))
    ) {
      issues.push({
        rowIndex: draft.rowIndex,
        level: 'error',
        message: 'Stock inválido (entero ≥ 0).',
      });
    }
    if (
      draft.minStockProvided &&
      (draft.minStock == null ||
        draft.minStock < 0 ||
        !Number.isInteger(draft.minStock))
    ) {
      issues.push({
        rowIndex: draft.rowIndex,
        level: 'error',
        message: 'Stock mínimo inválido.',
      });
    }

    if (draft.ean) {
      const key = draft.ean.toLowerCase();
      if (seenEan.has(key)) {
        duplicatesInFile += 1;
        issues.push({
          rowIndex: draft.rowIndex,
          level: 'error',
          message: `EAN duplicado en el archivo (fila ${seenEan.get(key)}).`,
        });
      } else {
        seenEan.set(key, draft.rowIndex);
      }
    }
    if (draft.sku) {
      const key = draft.sku.toLowerCase();
      if (seenSku.has(key)) {
        duplicatesInFile += 1;
        issues.push({
          rowIndex: draft.rowIndex,
          level: 'error',
          message: `Código interno duplicado en el archivo (fila ${seenSku.get(key)}).`,
        });
      } else {
        seenSku.set(key, draft.rowIndex);
      }
    }
    if (draft.nationalCode) {
      const key = draft.nationalCode.toLowerCase();
      if (seenCn.has(key)) {
        duplicatesInFile += 1;
        issues.push({
          rowIndex: draft.rowIndex,
          level: 'error',
          message: `Código Nacional duplicado en el archivo (fila ${seenCn.get(key)}).`,
        });
      } else {
        seenCn.set(key, draft.rowIndex);
      }
      if (!looksLikeNationalCode(draft.nationalCode)) {
        issues.push({
          rowIndex: draft.rowIndex,
          level: 'warning',
          message: 'Código Nacional con formato poco habitual.',
        });
      }
    }

    const eanHits = draft.ean
      ? byEan.get(draft.ean.toLowerCase()) ?? []
      : [];
    const cnHits = draft.nationalCode
      ? [
          ...(byCn.get(draft.nationalCode.toLowerCase()) ?? []),
          ...(bySku.get(draft.nationalCode.toLowerCase()) ?? []),
          ...(byEan.get(draft.nationalCode.toLowerCase()) ?? []),
        ]
      : [];
    const skuHits = draft.sku ? bySku.get(draft.sku.toLowerCase()) ?? [] : [];

    const uniqueById = (list: PharmacyProduct[]) => {
      const m = new Map<string, PharmacyProduct>();
      for (const p of list) m.set(p.id, p);
      return Array.from(m.values());
    };
    const eanUnique = uniqueById(eanHits);
    const cnUnique = uniqueById(cnHits);
    const skuUnique = uniqueById(skuHits);

    let matched: PharmacyProduct | null = null;
    let ambiguous = false;
    let ambiguousReason:
      | 'identifiers'
      | 'name_multiple'
      | 'name_single'
      | null = null;

    if (eanUnique.length > 1 || cnUnique.length > 1 || skuUnique.length > 1) {
      ambiguous = true;
      ambiguousReason = 'identifiers';
    } else {
      const ids = new Set<string>();
      if (eanUnique[0]) ids.add(eanUnique[0].id);
      if (cnUnique[0]) ids.add(cnUnique[0].id);
      if (skuUnique[0]) ids.add(skuUnique[0].id);
      if (ids.size > 1) {
        ambiguous = true;
        ambiguousReason = 'identifiers';
      } else if (eanUnique[0]) {
        matched = eanUnique[0];
      } else if (cnUnique[0]) {
        matched = cnUnique[0];
      } else if (skuUnique[0]) {
        matched = skuUnique[0];
      }
    }

    // Sin EAN/CN/SKU: no alta automática si el nombre ya existe en catálogo.
    let nameCandidates: PharmacyProduct[] = [];
    if (!ambiguous && !matched && !draftHasIdentifier(draft)) {
      const nameKey = normalizeImportNameKey(draft.name);
      nameCandidates = nameKey
        ? uniqueById(byName.get(nameKey) ?? [])
        : [];
      if (nameCandidates.length > 1) {
        ambiguous = true;
        ambiguousReason = 'name_multiple';
      } else if (nameCandidates.length === 1) {
        ambiguous = true;
        ambiguousReason = 'name_single';
      }
    }

    const hasFfCategory = !isBlankCell(draft.category);
    const hasSourceFamily = !isBlankCell(draft.sourceFamily);

    const hasError = issues.some((i) => i.level === 'error');
    const hasDataError = issues.some(
      (i) => i.level === 'error' && !isFileDuplicateIssue(i.message)
    );
    const hasFileDuplicate = issues.some(
      (i) => i.level === 'error' && isFileDuplicateIssue(i.message)
    );
    let action: ProductImportAction = 'create';
    let changes: ProductImportFieldChange[] = [];
    if (hasError || isInvalidProductName(draft.name)) {
      action = 'skip';
      // Duplicados en fichero tienen contador propio; no sumarlos a «Inválidas».
      if (hasDataError || isInvalidProductName(draft.name)) {
        invalidRows += 1;
      } else if (!hasFileDuplicate) {
        invalidRows += 1;
      }
    } else if (ambiguous) {
      action = 'review';
      if (ambiguousReason === 'name_multiple') {
        const cnList = nameCandidates
          .map((p) => p.nationalCode || p.sku || p.id.slice(0, 8))
          .filter(Boolean)
          .slice(0, 4)
          .join(', ');
        issues.push({
          rowIndex: draft.rowIndex,
          level: 'error',
          message: `Sin identificador y ${nameCandidates.length} productos existentes con el mismo nombre (CN/SKU: ${cnList}). Requiere revisión; no se dará de alta ni se sobrescribirá.`,
        });
      } else if (ambiguousReason === 'name_single') {
        const only = nameCandidates[0]!;
        issues.push({
          rowIndex: draft.rowIndex,
          level: 'error',
          message: `Sin identificador: posible coincidencia por nombre con «${only.name}» (CN ${only.nationalCode || '—'}). Requiere revisión; no se importará automáticamente.`,
        });
      } else {
        issues.push({
          rowIndex: draft.rowIndex,
          level: 'error',
          message:
            'Coincidencia ambigua entre identificadores (EAN/CN/SKU). Requiere revisión; no se importará automáticamente.',
        });
      }
    } else if (matched) {
      changes = collectImportFieldChanges(draft, matched);
      if (changes.length === 0) {
        action = 'unchanged';
        issues.push({
          rowIndex: draft.rowIndex,
          level: 'warning',
          message: `Sin cambios respecto a «${matched.name}».`,
        });
      } else {
        action = 'update';
        const summary = changes
          .map((c) => `${c.label}: ${c.before} → ${c.after}`)
          .join('; ');
        issues.push({
          rowIndex: draft.rowIndex,
          level: 'warning',
          message: `Se actualizará «${matched.name}». ${summary}`,
        });
      }
    } else if (!hasFfCategory && hasSourceFamily) {
      action = 'pending_classification';
      issues.push({
        rowIndex: draft.rowIndex,
        level: 'warning',
        message:
          'Pendiente de clasificar: tiene familia de origen sin categoría FarmaFácil. La familia se conservará.',
      });
    }

    return {
      draft,
      action,
      matchedProductId: matched?.id ?? null,
      changes,
      issues,
    };
  });

  return {
    headers: sheet.headers,
    mapping,
    rows,
    summary: {
      rowsRead: drafts.length,
      rowLimit: IMPORT_MAX_ROWS,
      rowLimitReached: drafts.length >= IMPORT_MAX_ROWS,
      emptyDiscarded,
      invalidRows,
      reviewRows: rows.filter((r) => r.action === 'review').length,
      total: rows.length,
      valid: rows.filter(
        (r) => r.action === 'create' || r.action === 'update'
      ).length,
      warnings: rows.filter((r) =>
        r.issues.some((i) => i.level === 'warning')
      ).length,
      errors: rows.filter((r) => r.issues.some((i) => i.level === 'error'))
        .length,
      creates: rows.filter((r) => r.action === 'create').length,
      updates: rows.filter((r) => r.action === 'update').length,
      unchanged: rows.filter((r) => r.action === 'unchanged').length,
      skips: rows.filter((r) => r.action === 'skip').length,
      pendingClassification: rows.filter(
        (r) => r.action === 'pending_classification'
      ).length,
      duplicatesInFile,
      unmatchedExisting: 0,
    },
  };
}

function normCmp(a: string | null | undefined, b: string | null | undefined): boolean {
  return (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
}

/**
 * Diff de campos que el import realmente escribiría (no vacíos).
 * PVP comparado con precisión numeric(12,2).
 */
export function collectImportFieldChanges(
  draft: ProductImportDraft,
  existing: PharmacyProduct
): ProductImportFieldChange[] {
  const changes: ProductImportFieldChange[] = [];
  const push = (
    field: string,
    label: string,
    before: string | number | null | undefined,
    after: string | number | null | undefined
  ) => {
    changes.push({
      field,
      label,
      before: formatChangeValue(before),
      after: formatChangeValue(after),
    });
  };

  if (!normCmp(draft.name, existing.name)) {
    push('name', 'Nombre', existing.name, draft.name);
  }
  if (draft.sku && !normCmp(draft.sku, existing.sku)) {
    push('sku', 'SKU', existing.sku, draft.sku);
  }
  if (draft.ean && !normCmp(draft.ean, existing.ean)) {
    push('ean', 'EAN', existing.ean, draft.ean);
  }
  if (
    draft.nationalCode &&
    !normCmp(draft.nationalCode, existing.nationalCode)
  ) {
    push('nationalCode', 'CN', existing.nationalCode, draft.nationalCode);
  }
  if (draft.brand && !normCmp(draft.brand, existing.brand)) {
    push('brand', 'Marca', existing.brand, draft.brand);
  }
  if (draft.category && !normCmp(draft.category, existing.category)) {
    push('category', 'Categoría FF', existing.category, draft.category);
  }
  if (
    draft.sourceFamily &&
    !normCmp(draft.sourceFamily, existing.sourceFamily)
  ) {
    push(
      'sourceFamily',
      'Familia origen',
      existing.sourceFamily,
      draft.sourceFamily
    );
  }
  if (draft.description && !normCmp(draft.description, existing.description)) {
    push(
      'description',
      'Descripción',
      existing.description,
      draft.description
    );
  }
  if (
    draft.priceProvided &&
    draft.price != null &&
    !pricesEqualForImport(draft.price, existing.price)
  ) {
    push(
      'price',
      'PVP',
      normalizePersistedPrice(existing.price),
      normalizePersistedPrice(draft.price)
    );
  }
  if (draft.stockProvided && draft.stock != null) {
    if (draft.stock !== existing.stock) {
      push('stock', 'Stock', existing.stock, draft.stock);
    }
    // Stock informado también alinea availability_status (mig. 140).
    // Caso Aurelia: stock 0 ya persistido pero status=available/confirm → on_request.
    const nextAvailability = resolveAvailabilityFromStock({
      stockProvided: true,
      stock: draft.stock,
      keepUnavailable: existing.availabilityStatus === 'unavailable',
    });
    if (nextAvailability !== (existing.availabilityStatus ?? null)) {
      push(
        'availabilityStatus',
        'Disponibilidad',
        availabilityChangeLabel(existing.availabilityStatus),
        availabilityChangeLabel(nextAvailability)
      );
    }
  }
  if (
    draft.minStockProvided &&
    draft.minStock != null &&
    draft.minStock !== existing.minStock
  ) {
    push('minStock', 'Stock mínimo', existing.minStock, draft.minStock);
  }
  return changes;
}

function importDraftUnchanged(
  draft: ProductImportDraft,
  existing: PharmacyProduct
): boolean {
  return collectImportFieldChanges(draft, existing).length === 0;
}

/** Reutilizable en confirm: no confiar solo en `action` del cliente. */
export function shouldPersistImportRow(row: {
  action: ProductImportAction;
  draft: ProductImportDraft;
}): boolean {
  if (
    row.action === 'skip' ||
    row.action === 'unchanged' ||
    row.action === 'review'
  ) {
    return false;
  }
  if (
    isBlankProductDraft(row.draft) ||
    isInvalidProductName(row.draft.name) ||
    isJunkStructuralRow(row.draft)
  ) {
    return false;
  }
  return (
    row.action === 'create' ||
    row.action === 'update' ||
    row.action === 'pending_classification'
  );
}

/** Informe de previsualización descargable (sin PII de clientes). */
export function buildProductImportReport(preview: ProductImportPreview): string {
  const lines: string[] = [
    'FarmaFacil — informe previsualización importación catálogo',
    `generatedAtUtc=${new Date().toISOString()}`,
    '--- summary ---',
    `rowsRead=${preview.summary.rowsRead}`,
    `rowLimit=${preview.summary.rowLimit}`,
    `rowLimitReached=${preview.summary.rowLimitReached}`,
    `emptyDiscarded=${preview.summary.emptyDiscarded}`,
    `invalidRows=${preview.summary.invalidRows}`,
    `duplicatesInFile=${preview.summary.duplicatesInFile}`,
    `reviewRows=${preview.summary.reviewRows ?? 0}`,
    `creates=${preview.summary.creates}`,
    `updates=${preview.summary.updates}`,
    `unchanged=${preview.summary.unchanged}`,
    `pendingClassification=${preview.summary.pendingClassification}`,
    `skips=${preview.summary.skips}`,
    '--- rows ---',
    'rowIndex\taction\tname\tsku\tean\tnationalCode\tbrand\tsourceFamily\tchanges\tissue',
  ];
  for (const r of preview.rows) {
    const issue = r.issues.map((i) => i.message).join(' | ').replace(/\t/g, ' ');
    const changes = (r.changes ?? [])
      .map((c) => `${c.label}: ${c.before} → ${c.after}`)
      .join('; ')
      .replace(/\t/g, ' ');
    lines.push(
      [
        r.draft.rowIndex,
        r.action,
        (r.draft.name || '').replace(/\t/g, ' '),
        r.draft.sku ?? '',
        r.draft.ean ?? '',
        r.draft.nationalCode ?? '',
        (r.draft.brand || '').replace(/\t/g, ' '),
        (r.draft.sourceFamily || '').replace(/\t/g, ' '),
        changes,
        issue,
      ].join('\t')
    );
  }
  return lines.join('\n') + '\n';
}

export const FARMAFACIL_PRODUCT_TEMPLATE_HEADERS = [
  'SKU',
  'EAN',
  'Producto',
  'Marca',
  'Categoría',
  'PVP',
  'Stock',
  'Stock mínimo',
] as const;

export function buildProductTemplateCsv(): string {
  const header = FARMAFACIL_PRODUCT_TEMPLATE_HEADERS.join(';');
  const example = [
    'REF-001',
    '8470001234567',
    'Paracetamol 1g 20 comprimidos',
    'Genérico',
    'Analgésicos',
    '4,95',
    '25',
    '5',
  ].join(';');
  return `${header}\n${example}\n`;
}
