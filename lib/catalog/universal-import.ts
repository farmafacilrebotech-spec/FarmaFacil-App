/**
 * Importador universal del maestro. Reutiliza el lector y la normalización
 * existentes. No fusiona por similitud de nombre ni clasifica parafarmacia.
 * Precio, stock y URL de fotografía no forman parte de la referencia compartida.
 */

import type { RegulatoryClass } from './commercial-identity.ts';
import { compareIdentity } from './identity-contrast.ts';
import {
  isBlankCell,
  isInvalidProductName,
  isJunkStructuralRow,
  looksLikeNationalCode,
  normalizeIdentifier,
} from '../pharmacies/product-import-validate.ts';
import {
  autoMapColumnsPrecise,
  cellAt,
  type ColumnMapping,
  type ColumnMappingHint,
  type ParsedSpreadsheet,
} from '../import/spreadsheet.ts';

export type { ColumnMapping };

export const UNIVERSAL_PROVIDER_TYPES = [
  'pharmacy',
  'laboratory',
  'manufacturer',
  'distributor',
  'information_provider',
  'pharmacy_software',
] as const;

export type UniversalProviderType = (typeof UNIVERSAL_PROVIDER_TYPES)[number];

export const UNIVERSAL_REUSE_RIGHTS = [
  'unreviewed',
  'tenant_owned',
  'tenant_supplied',
  'internal_only_attribution_required',
  'commercial_cleared',
  'denied',
] as const;

/** Opciones visibles. Conservan los estados internos y sus restricciones. */
export const REUSE_RIGHTS_UI_OPTIONS = [
  'unreviewed',
  'internal_only_attribution_required',
  'tenant_supplied',
  'commercial_cleared',
  'denied',
] as const;

export type UniversalReuseRights = (typeof UNIVERSAL_REUSE_RIGHTS)[number];

export const UNIVERSAL_COLUMN_HINTS: ColumnMappingHint[] = [
  { field: 'sourceCode', label: 'Código original', match: 'exact', aliases: ['codigo original', 'codigo de origen'] },
  { field: 'nationalCode', label: 'Código Nacional', match: 'exact', aliases: ['codigo nacional', 'cod nacional', 'cn', 'national code'] },
  { field: 'ean', label: 'EAN/GTIN', match: 'exact', aliases: ['ean', 'gtin', 'ean13', 'ean gtin', 'codigo de barras', 'codigo barras', 'cod barras', 'barcode'] },
  { field: 'name', label: 'Nombre comercial', required: true, aliases: ['nombre comercial', 'producto', 'articulo', 'nombre', 'descripcion articulo', 'name', 'product'] },
  { field: 'brand', label: 'Marca', match: 'exact', aliases: ['marca', 'brand', 'marca comercial'] },
  { field: 'manufacturer', label: 'Fabricante', match: 'exact', aliases: ['fabricante', 'manufacturer'] },
  { field: 'laboratory', label: 'Laboratorio', match: 'exact', aliases: ['laboratorio', 'laboratory', 'lab'] },
  { field: 'format', label: 'Formato', match: 'exact', aliases: ['formato', 'presentacion', 'format'] },
  { field: 'subfamily', label: 'Subfamilia', match: 'exact', aliases: ['subfamilia', 'subfamily'] },
  { field: 'family', label: 'Familia', match: 'exact', aliases: ['familia', 'family'] },
  { field: 'description', label: 'Descripción', aliases: ['descripcion', 'descripcion larga', 'detalle', 'description'] },
  { field: 'photoUrl', label: 'URL de fotografía', match: 'exact', aliases: ['url fotografia', 'url de fotografia', 'foto', 'imagen url', 'photo'] },
  { field: 'supplierRef', label: 'Referencia del proveedor', match: 'exact', aliases: ['referencia proveedor', 'ref proveedor', 'referencia', 'sku', 'ref interna', 'codigo interno'] },
  { field: 'price', label: 'Precio', match: 'exact', aliases: ['precio', 'pvp', 'precio venta', 'precio de venta', 'price'] },
  { field: 'stock', label: 'Stock', match: 'exact', aliases: ['stock', 'existencias', 'unidades'] },
  { field: 'declaredClass', label: 'Clasificación de la fuente', match: 'exact', aliases: ['clasificacion', 'tipo producto', 'clase'] },
];

export const IMPORT_GROUPS = [
  { key: 'nuevas', label: 'Referencias nuevas', effect: 'Alta sin publicar y pendiente de clasificación.' },
  { key: 'parafarmacia_declarada', label: 'Declaradas como parafarmacia por la fuente', effect: 'Alta sin publicar. No quedan clasificadas como parafarmacia.' },
  { key: 'medicamentos', label: 'Medicamentos ya presentes en CIMA', effect: 'Solo se vincula la fuente. Los datos oficiales no cambian.' },
  { key: 'accesorios', label: 'Efectos y accesorios con identidad validada', effect: 'Solo se vincula la fuente cuando la descripción es compatible. Los datos del nomenclátor no cambian.' },
  { key: 'coincidencias', label: 'Coincidencias con referencias no oficiales', effect: 'Completa campos vacíos. El UUID y la publicación no cambian.' },
] as const;

export type ImportGroupKey = (typeof IMPORT_GROUPS)[number]['key'] | 'revision_nombre' | 'revision_identidad' | 'conflicto_identidad' | 'conflictos' | 'rechazadas';

export function suggestUniversalMapping(headers: string[]): ColumnMapping {
  return autoMapColumnsPrecise(headers, UNIVERSAL_COLUMN_HINTS);
}

export function sharedMasterAllowed(rights: UniversalReuseRights): boolean {
  return rights === 'commercial_cleared' || rights === 'tenant_owned';
}

export function neutralizeCell(raw: string): { text: string; unsafe: boolean } {
  const text = raw.replace(/^\uFEFF/, '').trim();
  if (!text) return { text: '', unsafe: false };
  if (/^[=@]/.test(text) || text.includes('\u0000')) return { text: '', unsafe: true };
  if (/^[\t\r]/.test(raw)) return { text: '', unsafe: true };
  if (/cmd\s*\|/i.test(text) || /^=/.test(text)) return { text: '', unsafe: true };
  return { text, unsafe: false };
}

export function gtinCheckDigitOk(value: string): boolean {
  if (!/^\d{8}$|^\d{12}$|^\d{13}$|^\d{14}$/.test(value)) return false;
  const digits = value.split('').map(Number);
  const check = digits.pop();
  if (check == null) return false;
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    const fromRight = digits.length - 1 - index;
    sum += digits[fromRight] * (index % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10 === check;
}

export type KnownReference = {
  id: string;
  name: string;
  regulatoryClass: RegulatoryClass;
  cn?: string | null;
  ean?: string | null;
};

export type MasterIndex = {
  byCn: Map<string, KnownReference>;
  byEan: Map<string, KnownReference>;
  byName: Map<string, KnownReference[]>;
};

export function normalizeCommercialName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function indexKnown(rows: readonly KnownReference[]): MasterIndex {
  const index: MasterIndex = { byCn: new Map(), byEan: new Map(), byName: new Map() };
  for (const row of rows) {
    if (row.cn) index.byCn.set(row.cn, row);
    if (row.ean) index.byEan.set(row.ean, row);
    const name = normalizeCommercialName(row.name);
    if (!name) continue;
    const list = index.byName.get(name) ?? [];
    list.push(row);
    index.byName.set(name, list);
  }
  return index;
}

export function isOfficialReference(row: KnownReference): boolean {
  return row.regulatoryClass === 'OTC'
    || row.regulatoryClass === 'PRESCRIPTION'
    || row.regulatoryClass === 'SNS_ACCESSORY';
}

export type UniversalTerms = {
  priceText: string | null;
  stockText: string | null;
  photoUrl: string | null;
};

export type UniversalPayload = {
  sourceCode: string | null;
  cn: string | null;
  ean: string | null;
  supplierRef: string | null;
  name: string;
  brand: string | null;
  manufacturer: string | null;
  laboratory: string | null;
  format: string | null;
  family: string | null;
  subfamily: string | null;
  description: string | null;
  declaredClass: string | null;
  terms: UniversalTerms;
};

export type UniversalIssue = { level: 'error' | 'warning'; message: string };

export type UniversalDecisionName =
  | 'rejected'
  | 'duplicate'
  | 'conflict'
  | 'existing_cima'
  | 'existing_accessory'
  | 'identity_pending'
  | 'identity_conflict'
  | 'exact'
  | 'name_review'
  | 'declared_parapharmacy'
  | 'new';

export type UniversalDecision = {
  rowIndex: number;
  decision: UniversalDecisionName;
  group: ImportGroupKey;
  matchId: string | null;
  issues: UniversalIssue[];
  payload: UniversalPayload;
};

export type UniversalSummary = {
  rows: number;
  existing: number;
  newRefs: number;
  updateable: number;
  duplicates: number;
  conflicts: number;
  rejected: number;
  medicines: number;
  accessories: number;
  declaredParapharmacy: number;
  pendingClassification: number;
  nameReviews: number;
  identifierMatches: number;
  identityValidated: number;
  identityPending: number;
  identityConflicts: number;
  newCandidates: number;
};

function clean(value: string): { text: string | null; unsafe: boolean } {
  const neutralized = neutralizeCell(value);
  if (neutralized.unsafe) return { text: null, unsafe: true };
  if (isBlankCell(neutralized.text)) return { text: null, unsafe: false };
  return { text: neutralized.text, unsafe: false };
}

function declaredParapharmacy(value: string | null): boolean {
  if (!value) return false;
  return normalizeCommercialName(value).includes('parafarmacia');
}

export function readUniversalRows(
  sheet: ParsedSpreadsheet,
  mapping: ColumnMapping
): { rowIndex: number; payload: UniversalPayload; unsafe: boolean }[] {
  return sheet.rows.map((row, index) => {
    const read = (field: string) => clean(cellAt(row, mapping[field]));
    const fields = [
      'sourceCode', 'nationalCode', 'ean', 'supplierRef', 'name', 'brand', 'manufacturer',
      'laboratory', 'format', 'family', 'subfamily', 'description', 'declaredClass',
      'price', 'stock', 'photoUrl',
    ] as const;
    const values = Object.fromEntries(fields.map((field) => [field, read(field)])) as Record<
      (typeof fields)[number],
      { text: string | null; unsafe: boolean }
    >;
    const sourceCode = values.sourceCode.text;
    const explicitCn = normalizeIdentifier(values.nationalCode.text);
    const sourceDigits = normalizeIdentifier(sourceCode);
    const cn = explicitCn || (/^\d{6,7}$/.test(sourceDigits ?? '') ? sourceDigits : null);
    const ean = normalizeIdentifier(values.ean.text);
    return {
      rowIndex: index + 2,
      unsafe: fields.some((field) => values[field].unsafe),
      payload: {
        sourceCode,
        cn,
        ean,
        supplierRef: values.supplierRef.text,
        name: values.name.text ?? '',
        brand: values.brand.text,
        manufacturer: values.manufacturer.text,
        laboratory: values.laboratory.text,
        format: values.format.text,
        family: values.family.text,
        subfamily: values.subfamily.text,
        description: values.description.text,
        declaredClass: values.declaredClass.text,
        terms: {
          priceText: values.price.text,
          stockText: values.stock.text,
          photoUrl: values.photoUrl.text,
        },
      },
    };
  });
}

export function masterProjection(payload: UniversalPayload): Record<string, string | null> {
  return {
    name: payload.name,
    brand: payload.brand,
    laboratory: payload.laboratory,
    format: payload.format,
    sourceCode: payload.sourceCode,
    cn: payload.cn,
    ean: payload.ean,
    regulatoryClass: 'UNKNOWN',
    publicationStatus: 'internal',
  };
}

export function validateUniversalSheet(
  sheet: ParsedSpreadsheet,
  mapping: ColumnMapping,
  known: MasterIndex
): { decisions: UniversalDecision[]; summary: UniversalSummary } {
  const drafts = readUniversalRows(sheet, mapping);
  const seenCn = new Map<string, number>();
  const seenEan = new Map<string, number>();
  const decisions = drafts.map((draft) => decideRow(draft, known, seenCn, seenEan));
  return { decisions, summary: summarizeDecisions(decisions) };
}

function decideRow(
  draft: { rowIndex: number; payload: UniversalPayload; unsafe: boolean },
  known: MasterIndex,
  seenCn: Map<string, number>,
  seenEan: Map<string, number>
): UniversalDecision {
  const payload = draft.payload;
  const issues: UniversalIssue[] = [];
  const blank = isBlankCell(payload.name)
    && !payload.cn
    && !payload.ean
    && !payload.supplierRef
    && !payload.brand
    && !payload.laboratory;
  if (blank || isJunkStructuralRow({
    name: payload.name,
    sku: payload.supplierRef,
    ean: payload.ean,
    nationalCode: payload.cn,
    brand: payload.brand,
    laboratory: payload.laboratory,
    category: payload.family,
    description: payload.description,
    priceProvided: false,
    stockProvided: false,
    minStockProvided: false,
  })) {
    return decision(draft.rowIndex, 'rejected', 'rechazadas', null, payload, [
      { level: 'warning', message: 'Fila vacía o estructural: se rechaza.' },
    ]);
  }
  if (draft.unsafe) {
    issues.push({ level: 'error', message: 'La fila contiene una fórmula o contenido inseguro y se rechaza.' });
  }
  if (payload.cn) {
    if (!looksLikeNationalCode(payload.cn)) {
      issues.push({ level: 'error', message: 'Código Nacional inválido. No se corrige ni se inventa.' });
    } else if (seenCn.has(payload.cn)) {
      issues.push({ level: 'error', message: `Código Nacional repetido en el archivo (fila ${seenCn.get(payload.cn)}).` });
    } else {
      seenCn.set(payload.cn, draft.rowIndex);
    }
  }
  if (payload.ean) {
    if (!gtinCheckDigitOk(payload.ean)) {
      issues.push({ level: 'error', message: 'EAN/GTIN inválido. Se conservan los ceros iniciales y no se inventa otro código.' });
    } else if (seenEan.has(payload.ean)) {
      issues.push({ level: 'error', message: `EAN repetido en el archivo (fila ${seenEan.get(payload.ean)}).` });
    } else {
      seenEan.set(payload.ean, draft.rowIndex);
    }
  }
  if (!payload.cn && !payload.ean && !payload.supplierRef) {
    issues.push({ level: 'error', message: 'Falta un identificador. No se crea una referencia solo con el nombre.' });
  }

  const cnHit = payload.cn && looksLikeNationalCode(payload.cn) ? known.byCn.get(payload.cn) ?? null : null;
  const eanHit = payload.ean && gtinCheckDigitOk(payload.ean) ? known.byEan.get(payload.ean) ?? null : null;
  if (isInvalidProductName(payload.name) && !cnHit && !eanHit) {
    issues.push({ level: 'error', message: 'Falta el nombre comercial.' });
  }
  if (cnHit && eanHit && cnHit.id !== eanHit.id) {
    issues.push({ level: 'error', message: 'El Código Nacional y el EAN apuntan a referencias distintas.' });
    return decision(draft.rowIndex, 'conflict', 'conflictos', null, payload, issues);
  }

  const hasError = issues.some((issue) => issue.level === 'error');
  if (hasError && (issues.some((issue) => issue.message.startsWith('Código Nacional repetido') || issue.message.startsWith('EAN repetido')))) {
    return decision(draft.rowIndex, 'duplicate', 'rechazadas', cnHit?.id ?? eanHit?.id ?? null, payload, issues);
  }
  if (hasError) return decision(draft.rowIndex, 'rejected', 'rechazadas', null, payload, issues);

  const hit = cnHit ?? eanHit;
  if (hit && isOfficialReference(hit)) {
    const identity = compareIdentity(payload.name, hit.name);
    if (identity === 'conflict') {
      issues.push({ level: 'warning', message: 'Coincidencia de identificador con conflicto de identidad. No se vincula ni se sobrescribe el dato oficial.' });
      return decision(draft.rowIndex, 'identity_conflict', 'conflicto_identidad', hit.id, payload, issues);
    }
    if (identity === 'pending') {
      issues.push({ level: 'warning', message: 'Coincidencia de identificador. La identidad queda pendiente de verificar y no se vincula.' });
      return decision(draft.rowIndex, 'identity_pending', 'revision_identidad', hit.id, payload, issues);
    }
    if (hit.regulatoryClass === 'OTC' || hit.regulatoryClass === 'PRESCRIPTION') {
      if (declaredParapharmacy(payload.declaredClass)) {
        issues.push({ level: 'warning', message: 'La fuente lo llama parafarmacia, pero el código ya es un medicamento. No se reclasifica.' });
      }
      issues.push({ level: 'warning', message: 'Identidad validada con un medicamento CIMA. Los datos oficiales no se sobrescriben.' });
      return decision(draft.rowIndex, 'existing_cima', 'medicamentos', hit.id, payload, issues);
    }
    issues.push({ level: 'warning', message: 'Identidad validada con un efecto o accesorio. Los datos del nomenclátor no se sobrescriben.' });
    return decision(draft.rowIndex, 'existing_accessory', 'accesorios', hit.id, payload, issues);
  }
  if (hit) {
    issues.push({ level: 'warning', message: 'Coincidencia exacta por identificador. El UUID se conserva.' });
    return decision(draft.rowIndex, 'exact', 'coincidencias', hit.id, payload, issues);
  }

  const sameName = payload.name ? known.byName.get(normalizeCommercialName(payload.name)) ?? [] : [];
  if (!payload.cn && !payload.ean && sameName.length === 1) {
    issues.push({ level: 'warning', message: 'El nombre coincide exactamente con una referencia existente. No se fusiona ni se da de alta.' });
    return decision(draft.rowIndex, 'name_review', 'revision_nombre', null, payload, issues);
  }
  if (declaredParapharmacy(payload.declaredClass)) {
    issues.push({ level: 'warning', message: 'La fuente declara parafarmacia. Queda pendiente de clasificación y sin publicar.' });
    return decision(draft.rowIndex, 'declared_parapharmacy', 'parafarmacia_declarada', null, payload, issues);
  }
  issues.push({ level: 'warning', message: 'Referencia nueva candidata, pendiente de clasificación y sin publicar. La ausencia en CIMA no la clasifica como parafarmacia.' });
  return decision(draft.rowIndex, 'new', 'nuevas', null, payload, issues);
}

function decision(
  rowIndex: number,
  name: UniversalDecisionName,
  group: ImportGroupKey,
  matchId: string | null,
  payload: UniversalPayload,
  issues: UniversalIssue[]
): UniversalDecision {
  return { rowIndex, decision: name, group, matchId, issues, payload };
}

export function summarizeDecisions(decisions: readonly UniversalDecision[]): UniversalSummary {
  const count = (name: UniversalDecisionName) => decisions.filter((row) => row.decision === name).length;
  const existing = count('existing_cima') + count('existing_accessory') + count('exact');
  return {
    rows: decisions.length,
    existing,
    newRefs: count('new') + count('declared_parapharmacy'),
    updateable: count('exact'),
    duplicates: count('duplicate'),
    conflicts: count('conflict') + count('name_review'),
    rejected: count('rejected') + count('duplicate'),
    medicines: count('existing_cima'),
    accessories: count('existing_accessory'),
    declaredParapharmacy: count('declared_parapharmacy'),
    pendingClassification: count('new') + count('declared_parapharmacy') + count('name_review'),
    nameReviews: count('name_review'),
    identifierMatches: count('existing_cima') + count('existing_accessory') + count('identity_pending') + count('identity_conflict'),
    identityValidated: count('existing_cima') + count('existing_accessory'),
    identityPending: count('identity_pending'),
    identityConflicts: count('identity_conflict'),
    newCandidates: count('new'),
  };
}

export type ConfirmationPlan = {
  creates: UniversalDecision[];
  links: UniversalDecision[];
  updates: UniversalDecision[];
  held: UniversalDecision[];
  untouched: UniversalDecision[];
};

export function planConfirmation(input: {
  rights: UniversalReuseRights;
  decisions: readonly UniversalDecision[];
  approvedGroups: readonly string[];
  approvedRows?: readonly number[];
  rejectedRows?: readonly number[];
}): ConfirmationPlan {
  const approvedRows = new Set(input.approvedRows ?? []);
  const rejectedRows = new Set(input.rejectedRows ?? []);
  const groups = new Set(input.approvedGroups);
  const plan: ConfirmationPlan = { creates: [], links: [], updates: [], held: [], untouched: [] };
  const allowed = sharedMasterAllowed(input.rights);
  for (const row of input.decisions) {
    const blocked = row.decision === 'rejected' || row.decision === 'duplicate' || row.decision === 'conflict' || row.decision === 'identity_conflict' || row.decision === 'identity_pending' || row.decision === 'name_review';
    const approved = !rejectedRows.has(row.rowIndex) && (approvedRows.has(row.rowIndex) || groups.has(row.group));
    if (blocked || !approved) {
      plan.untouched.push(row);
      continue;
    }
    if (!allowed) {
      plan.held.push(row);
      continue;
    }
    if (row.decision === 'new' || row.decision === 'declared_parapharmacy') plan.creates.push(row);
    else if (row.decision === 'exact') plan.updates.push(row);
    else plan.links.push(row);
  }
  return plan;
}

export function validationReportCsv(decisions: readonly UniversalDecision[]): string {
  const lines = ['fila;decision;grupo;cn;ean;nombre;detalle'];
  for (const row of decisions) {
    const cells = [
      String(row.rowIndex),
      row.decision,
      row.group,
      row.payload.cn ?? '',
      row.payload.ean ?? '',
      row.payload.name,
      row.issues.map((issue) => issue.message).join(' '),
    ];
    lines.push(cells.map(csvCell).join(';'));
  }
  return `${lines.join('\n')}\n`;
}

function csvCell(value: string): string {
  if (/[;"\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function providerLabel(type: UniversalProviderType): string {
  const labels: Record<UniversalProviderType, string> = {
    pharmacy: 'Farmacia',
    laboratory: 'Laboratorio',
    manufacturer: 'Fabricante',
    distributor: 'Distribuidor',
    information_provider: 'Proveedor de información comercial',
    pharmacy_software: 'Programa de gestión farmacéutica',
  };
  return labels[type];
}

export function reuseLabel(rights: UniversalReuseRights | string): string {
  const labels: Record<UniversalReuseRights, string> = {
    unreviewed: 'Sin revisar',
    tenant_owned: 'Autorizado para uso interno',
    tenant_supplied: 'Autorizado para una farmacia concreta',
    internal_only_attribution_required: 'Autorizado para uso interno',
    commercial_cleared: 'Autorizado para todas las farmacias de FarmaFácil',
    denied: 'Uso denegado',
  };
  return labels[rights as UniversalReuseRights] ?? (rights || 'Sin revisar');
}

export function catalogTreatmentAllowed(rights: string | null | undefined): boolean {
  return rights !== 'denied';
}
