import { autoMapColumnsPrecise, normalizeHeader, type ColumnMapping, type ColumnMappingHint } from '../../import/spreadsheet.ts';
import { looksLikeImage } from './untrusted.ts';
import { identifierFromFileName, readZipEntries, type ZipEntry } from './zip.ts';
import type { ExtractedPhoto } from './types.ts';

export const CATALOG_COLUMN_HINTS: ColumnMappingHint[] = [
  { field: 'cn', label: 'CN', match: 'exact', aliases: ['codigo nacional', 'cn', 'cod nacional', 'codigo nacional cn'] },
  { field: 'ean', label: 'EAN', match: 'exact', aliases: ['ean', 'gtin', 'ean13', 'codigo de barras', 'codigo barras'] },
  { field: 'name', label: 'Nombre', aliases: ['nombre comercial', 'producto segun tarifa', 'producto', 'articulo', 'nombre', 'denominacion', 'nombre del producto'] },
  { field: 'laboratory', label: 'Laboratorio', aliases: ['laboratorio', 'laboratory'] },
  { field: 'brand', label: 'Marca', aliases: ['marca', 'brand'] },
  { field: 'range', label: 'Gama', aliases: ['gama', 'linea', 'range'] },
  { field: 'category', label: 'Categoría', aliases: ['categoria', 'familia', 'family'] },
  { field: 'subcategory', label: 'Subcategoría', aliases: ['subcategoria', 'subfamilia'] },
  { field: 'descriptionShort', label: 'Descripción corta', aliases: ['descripcion corta', 'resumen'] },
  { field: 'descriptionFull', label: 'Descripción', aliases: ['descripcion y uso orientativo', 'descripcion y uso', 'descripcion completa', 'descripcion larga', 'descripcion', 'uso orientativo'] },
  { field: 'format', label: 'Formato', aliases: ['formato', 'presentacion', 'presentacion comercial'] },
  { field: 'capacity', label: 'Capacidad', aliases: ['capacidad', 'contenido'] },
  { field: 'units', label: 'Unidades', aliases: ['unidades', 'uds'] },
  { field: 'variant', label: 'Variante', aliases: ['variante'] },
  { field: 'color', label: 'Color', aliases: ['color', 'tono'] },
  { field: 'keywords', label: 'Palabras clave', aliases: ['palabras clave', 'keywords'] },
  { field: 'synonyms', label: 'Sinónimos', aliases: ['sinonimos'] },
  { field: 'supplierRef', label: 'Referencia', aliases: ['codigo proveedor', 'codigo de proveedor', 'codigo del proveedor', 'ref proveedor', 'referencia proveedor', 'sku', 'referencia'] },
  { field: 'purposeHint', label: 'Para qué sirve', aliases: ['para que sirve', 'indicacion comercial', 'uso previsto'] },
  { field: 'usageHint', label: 'Cómo se utiliza', aliases: ['como se utiliza', 'modo de empleo', 'instrucciones'] },
  { field: 'recommendedPrice', label: 'PVPR', aliases: ['pvpr', 'pvp recomendado', 'precio recomendado', 'pvp fabricante', 'pvpr euros'] },
];

const PRODUCT_FIELDS = ['cn', 'ean', 'name', 'supplierRef', 'format', 'descriptionFull', 'brand', 'recommendedPrice'] as const;
const EXCLUDED_SHEET_NAME = /^(notas?|notes?|auxiliar|portada|indice|leyenda|aviso|disclaimer|readme|leeme)$|condicion|descuento|instruccion|documentacion|propuesta comercial|notas comerciales|rappel|pedido minimo|condiciones comerciales/i;

export type SheetKind = 'products' | 'excluded' | 'headerless';

export type InspectedSheet = {
  name: string;
  kind: SheetKind;
  reason: string | null;
  headerRow: number;
  headers: string[];
  mapping: ColumnMapping;
  matrix: string[][];
};

export type SpreadsheetLayoutOverride = {
  sheets?: Array<{
    name: string;
    include?: boolean;
    headerRow?: number;
    mapping?: ColumnMapping;
  }>;
  mode?: 'conventional' | 'ai' | 'incomplete';
  maxEur?: number | null;
  acceptEstimate?: boolean;
};

export function inspectCatalogWorkbook(sheets: Array<{ name: string; matrix: string[][] }>, override?: SpreadsheetLayoutOverride | null): InspectedSheet[] {
  return sheets.map((sheet) => inspectSheet(sheet.name, sheet.matrix, override));
}

export function inspectSheet(name: string, matrix: string[][], override?: SpreadsheetLayoutOverride | null): InspectedSheet {
  const chosen = override?.sheets?.find((item) => item.name === name);
  const detected = detectHeaderRow(matrix);
  const headerRow = chosen?.headerRow != null ? chosen.headerRow : detected.headerRow;
  const headers = headerRow > 0 ? (matrix[headerRow - 1] ?? []) : [];
  const mapping = chosen?.mapping ?? (headerRow > 0 ? autoMapColumnsPrecise(headers, CATALOG_COLUMN_HINTS) : emptyMapping());
  const headerless = headerRow <= 0;
  const excludedByName = EXCLUDED_SHEET_NAME.test(normalizeHeader(name));
  const productScore = scoreMapping(mapping);
  let kind: SheetKind = 'products';
  let reason: string | null = null;
  if (chosen?.include === false) {
    kind = 'excluded';
    reason = 'Hoja excluida manualmente.';
  } else if (chosen?.include === true) {
    kind = headerless ? 'headerless' : 'products';
  } else if (excludedByName) {
    kind = 'excluded';
    reason = 'Hoja de notas, condiciones, descuentos o documentación auxiliar.';
  } else if (headerless) {
    if (looksLikeProductMatrix(matrix)) {
      kind = 'headerless';
    } else {
      kind = 'excluded';
      reason = 'Hoja auxiliar sin columnas de producto.';
    }
  } else if (productScore < 2 || (mapping.name == null && mapping.supplierRef == null && mapping.cn == null && mapping.ean == null)) {
    kind = 'excluded';
    reason = 'La hoja no contiene columnas de producto.';
  }
  return { name, kind, reason, headerRow, headers, mapping, matrix };
}

export function detectHeaderRow(matrix: string[][]): { headerRow: number; score: number } {
  let best = { headerRow: 0, score: 0 };
  const limit = Math.min(matrix.length, 25);
  for (let index = 0; index < limit; index += 1) {
    const row = matrix[index] ?? [];
    const mapping = autoMapColumnsPrecise(row, CATALOG_COLUMN_HINTS);
    const score = scoreMapping(mapping);
    if (score > best.score) best = { headerRow: index + 1, score };
  }
  if (best.score < 2) return { headerRow: 0, score: best.score };
  return best;
}

export function scoreMapping(mapping: ColumnMapping): number {
  return PRODUCT_FIELDS.reduce((total, field) => total + (mapping[field] != null ? 1 : 0), 0);
}

export function emptyMapping(): ColumnMapping {
  const mapping: ColumnMapping = {};
  for (const hint of CATALOG_COLUMN_HINTS) mapping[hint.field] = null;
  return mapping;
}

export function sheetIncludedByDefault(kind: SheetKind): boolean {
  return kind === 'products' || kind === 'headerless';
}

function looksLikeProductMatrix(matrix: string[][]): boolean {
  const rows = matrix.filter((row) => row.some((cell) => String(cell ?? '').trim()));
  if (rows.length < 2) return false;
  const identifiers = rows.filter((row) => row.some((cell) => /^\d{6}$/.test(String(cell).trim()) || /^\d{8}$|^\d{12,14}$/.test(String(cell).trim())));
  if (identifiers.length >= 2) return true;
  const named = rows.filter((row) => row.some((cell) => /[a-záéíóúñ]{4,}/i.test(String(cell)) && String(cell).trim().length >= 6));
  return named.length >= 3 && rows.every((row) => row.filter((cell) => String(cell).trim()).length >= 2);
}

export function extractXlsxAnchoredImages(bytes: Uint8Array): ExtractedPhoto[] {
  let entries: ZipEntry[] = [];
  try {
    entries = readZipEntries(bytes);
  } catch {
    return [];
  }
  const byName = new Map(entries.map((entry) => [normalizeZipPath(entry.name), entry]));
  const photos: ExtractedPhoto[] = [];
  const used = new Set<string>();
  const workbook = xmlText(byName.get('xl/workbook.xml'));
  const workbookRels = parseRelationships(xmlText(byName.get('xl/_rels/workbook.xml.rels')));
  const sheets = parseWorkbookSheets(workbook);
  for (const sheet of sheets) {
    const target = workbookRels.get(sheet.relId)?.target;
    if (!target) continue;
    const sheetPath = resolveZipPath('xl/workbook.xml', target);
    const sheetRelsPath = relsPathFor(sheetPath);
    const sheetRels = parseRelationships(xmlText(byName.get(sheetRelsPath)));
    for (const rel of sheetRels.values()) {
      if (!/drawing/i.test(rel.type) && !/drawing/i.test(rel.target)) continue;
      const drawingPath = resolveZipPath(sheetPath, rel.target);
      const drawingXml = xmlText(byName.get(drawingPath));
      const drawingRels = parseRelationships(xmlText(byName.get(relsPathFor(drawingPath))), true);
      for (const anchor of parseDrawingAnchors(drawingXml)) {
        const mediaTarget = drawingRels.get(anchor.embed)?.target;
        if (!mediaTarget) continue;
        const mediaPath = resolveZipPath(drawingPath, mediaTarget);
        const media = byName.get(mediaPath);
        if (!media) continue;
        const mime = looksLikeImage(media.data);
        if (!mime) continue;
        const fileName = mediaPath.split('/').pop() ?? mediaPath;
        photos.push({
          fileName,
          mimeType: mime,
          bytes: media.data,
          kind: 'product',
          locator: `${sheet.name}!${anchor.row}`,
          identifier: identifierFromFileName(fileName),
          pageLabel: `${sheet.name}!${anchor.row}`,
          skipCrop: true,
        });
        used.add(mediaPath);
      }
    }
  }
  for (const entry of entries) {
    const path = normalizeZipPath(entry.name);
    if (!path.startsWith('xl/media/') || used.has(path)) continue;
    const mime = looksLikeImage(entry.data);
    if (!mime) continue;
    const fileName = path.split('/').pop() ?? path;
    photos.push({
      fileName,
      mimeType: mime,
      bytes: entry.data,
      kind: 'product',
      locator: path,
      identifier: identifierFromFileName(path),
    });
  }
  return photos;
}

function xmlText(entry: ZipEntry | undefined): string {
  if (!entry) return '';
  return entry.data.toString('utf8').replace(/^\uFEFF/, '');
}

function normalizeZipPath(name: string): string {
  return name.replace(/^\//, '').replace(/\\/g, '/');
}

function relsPathFor(partPath: string): string {
  const parts = normalizeZipPath(partPath).split('/');
  const file = parts.pop() ?? '';
  return [...parts, '_rels', `${file}.rels`].join('/');
}

function resolveZipPath(fromFile: string, target: string): string {
  const clean = target.replace(/\\/g, '/');
  if (clean.startsWith('/')) return clean.slice(1);
  const base = normalizeZipPath(fromFile).split('/').slice(0, -1);
  for (const part of clean.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') base.pop();
    else base.push(part);
  }
  return base.join('/');
}

function parseWorkbookSheets(xml: string): Array<{ name: string; relId: string }> {
  const sheets: Array<{ name: string; relId: string }> = [];
  const re = /<(?:\w+:)?sheet\b([^>]*)\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml))) {
    const attrs = match[1] ?? '';
    const name = attr(attrs, 'name');
    const relId = attr(attrs, 'r:id') || attr(attrs, 'id');
    if (name && relId) sheets.push({ name, relId });
  }
  return sheets;
}

function parseRelationships(xml: string, withType = false): Map<string, { target: string; type: string }> {
  const map = new Map<string, { target: string; type: string }>();
  const re = /<Relationship\b([^>]*)\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml))) {
    const attrs = match[1] ?? '';
    const id = attr(attrs, 'Id') || attr(attrs, 'id');
    const target = attr(attrs, 'Target');
    const type = attr(attrs, 'Type');
    if (!id || !target) continue;
    map.set(id, { target, type: withType ? type : type });
  }
  return map;
}

function parseDrawingAnchors(xml: string): Array<{ row: number; embed: string }> {
  const anchors: Array<{ row: number; embed: string }> = [];
  const blocks = xml.split(/<(?:\w+:)?(?:twoCellAnchor|oneCellAnchor|absoluteAnchor)\b/i).slice(1);
  for (const block of blocks) {
    const rowMatch = block.match(/<(?:\w+:)?from\b[\s\S]*?<(?:\w+:)?row>(\d+)<\/(?:\w+:)?row>/i);
    const embedMatch = block.match(/r:embed="([^"]+)"/i) || block.match(/embed="([^"]+)"/i);
    if (!rowMatch || !embedMatch) continue;
    anchors.push({ row: Number(rowMatch[1]) + 1, embed: embedMatch[1] });
  }
  return anchors;
}

function attr(attrs: string, name: string): string {
  const match = attrs.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`, 'i'));
  return match?.[1] ?? '';
}
