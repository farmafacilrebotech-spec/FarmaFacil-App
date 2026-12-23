import readXlsxFile from 'read-excel-file/node';

import { decodeCsvBuffer } from '../../import/csv-encoding.ts';
import { autoMapColumnsPrecise, parseCsvText, workbookHasMacro, type ColumnMappingHint } from '../../import/spreadsheet.ts';
import { looksLikeNationalCode } from '../../pharmacies/product-import-validate.ts';
import { gtinCheckDigitOk } from '../universal-import.ts';
import {
  fieldValue,
  isIgnoredCommercialHeader,
  isRecommendedPriceHeader,
  literalIdentifier,
  literalText,
  normalizedName,
  parseRecommendedPrice,
} from './fields.ts';
import { keepIdentifierText } from './untrusted.ts';
import { identifierFromFileName, readZipEntries } from './zip.ts';
import { looksLikeImage, sha256Hex } from './untrusted.ts';
import type { ExtractedPhoto, ExtractedPresentation } from './types.ts';

const HINTS: ColumnMappingHint[] = [
  { field: 'cn', label: 'CN', match: 'exact', aliases: ['codigo nacional', 'cn', 'cod nacional'] },
  { field: 'ean', label: 'EAN', match: 'exact', aliases: ['ean', 'gtin', 'ean13', 'codigo de barras'] },
  { field: 'name', label: 'Nombre', aliases: ['nombre comercial', 'producto', 'articulo', 'nombre'] },
  { field: 'laboratory', label: 'Laboratorio', aliases: ['laboratorio', 'laboratory'] },
  { field: 'brand', label: 'Marca', aliases: ['marca', 'brand'] },
  { field: 'range', label: 'Gama', aliases: ['gama', 'linea', 'range'] },
  { field: 'category', label: 'Categoría', aliases: ['categoria', 'familia', 'family'] },
  { field: 'subcategory', label: 'Subcategoría', aliases: ['subcategoria', 'subfamilia'] },
  { field: 'descriptionShort', label: 'Descripción corta', aliases: ['descripcion corta', 'resumen'] },
  { field: 'descriptionFull', label: 'Descripción', aliases: ['descripcion completa', 'descripcion larga', 'descripcion'] },
  { field: 'format', label: 'Formato', aliases: ['formato', 'presentacion'] },
  { field: 'capacity', label: 'Capacidad', aliases: ['capacidad', 'contenido'] },
  { field: 'units', label: 'Unidades', aliases: ['unidades', 'uds'] },
  { field: 'variant', label: 'Variante', aliases: ['variante'] },
  { field: 'color', label: 'Color', aliases: ['color', 'tono'] },
  { field: 'keywords', label: 'Palabras clave', aliases: ['palabras clave', 'keywords'] },
  { field: 'synonyms', label: 'Sinónimos', aliases: ['sinonimos'] },
  { field: 'supplierRef', label: 'Referencia', aliases: ['referencia proveedor', 'sku', 'referencia'] },
  { field: 'purposeHint', label: 'Para qué sirve', aliases: ['para que sirve', 'indicacion comercial', 'uso previsto'] },
  { field: 'usageHint', label: 'Cómo se utiliza', aliases: ['como se utiliza', 'modo de empleo', 'instrucciones'] },
  { field: 'recommendedPrice', label: 'PVPR', aliases: ['pvpr', 'pvp recomendado', 'precio recomendado', 'pvp fabricante'] },
];

export async function extractSpreadsheetCatalog(input: {
  name: string;
  bytes: Uint8Array;
}): Promise<{ presentations: ExtractedPresentation[]; photos: ExtractedPhoto[]; units: number }> {
  const inspected = await readCatalogSheets(input);
  const photos = extractXlsxImages(input.name, input.bytes);
  if (!inspected.ok) {
    return { presentations: [], photos, units: 1 };
  }
  const presentations: ExtractedPresentation[] = [];
  let rowIndex = 0;
  for (const sheet of inspected.sheets) {
    const mapping = autoMapColumnsPrecise(sheet.headers, HINTS);
    const headerless = mapping.cn == null && mapping.ean == null && mapping.name == null;
    const rows = headerless ? [sheet.headers, ...sheet.rows] : sheet.rows;
    const effective = headerless ? inferHeaderlessMapping(rows) : mapping;
    for (let i = 0; i < rows.length; i += 1) {
      const locator = `${sheet.name}!${headerless ? i + 1 : i + 2}`;
      const presentation = rowToPresentation(rowIndex, locator, rows[i] ?? [], sheet.headers, effective, headerless);
      if (presentation) {
        presentations.push(presentation);
        rowIndex += 1;
      }
    }
  }
  attachPhotosByIdentifier(presentations, photos);
  return { presentations, photos, units: Math.max(1, inspected.sheets.length) };
}

async function readCatalogSheets(input: { name: string; bytes: Uint8Array }): Promise<
  { ok: true; sheets: Array<{ name: string; headers: string[]; rows: string[][] }> } | { ok: false }
> {
  const lower = input.name.toLowerCase();
  if (lower.endsWith('.csv')) {
    const { text } = decodeCsvBuffer(input.bytes.buffer.slice(input.bytes.byteOffset, input.bytes.byteOffset + input.bytes.byteLength));
    const data = parseCsvText(text);
    return { ok: true, sheets: [{ name: 'CSV', headers: data.headers, rows: data.rows }] };
  }
  if (workbookHasMacro(input.bytes, input.name)) return { ok: false };
  try {
    const book = await readXlsxFile(Buffer.from(input.bytes));
    const sheets = book.map((sheet) => {
      const matrix = (sheet.data as unknown[][]).map((row) => row.map((cell) => (cell == null ? '' : String(cell).trim())));
      return {
        name: sheet.sheet || 'Hoja',
        headers: matrix[0] ?? [],
        rows: matrix.slice(1),
      };
    });
    return { ok: true, sheets };
  } catch {
    return { ok: false };
  }
}

function inferHeaderlessMapping(rows: string[][]): Record<string, number | null> {
  const mapping: Record<string, number | null> = {};
  for (const hint of HINTS) mapping[hint.field] = null;
  const width = Math.max(0, ...rows.map((row) => row.length));
  for (let col = 0; col < width; col += 1) {
    const values = rows.map((row) => keepIdentifierText(row[col] ?? '') ?? '').filter(Boolean);
    if (!values.length) continue;
    if (mapping.cn == null && values.filter((value) => looksLikeNationalCode(value) || /^\d{6}$/.test(value)).length >= Math.ceil(values.length * 0.6)) {
      mapping.cn = col;
      continue;
    }
    if (mapping.ean == null && values.filter((value) => gtinCheckDigitOk(value)).length >= Math.ceil(values.length * 0.5)) {
      mapping.ean = col;
      continue;
    }
    if (mapping.name == null && values.some((value) => /[a-zA-Záéíóúñ]/i.test(value))) {
      mapping.name = col;
    }
  }
  return mapping;
}

function rowToPresentation(
  rowIndex: number,
  locator: string,
  row: string[],
  headers: string[],
  mapping: Record<string, number | null>,
  headerless: boolean
): ExtractedPresentation | null {
  const cell = (field: string) => {
    const index = mapping[field];
    if (index == null) return '';
    return row[index] ?? '';
  };
  if (!headerless) {
    headers.forEach((header, index) => {
      if (isIgnoredCommercialHeader(header) && !isRecommendedPriceHeader(header)) row[index] = '';
    });
  }
  const fields = [
    literalIdentifier('cn', cell('cn'), 'spreadsheet', locator),
    literalIdentifier('ean', cell('ean'), 'spreadsheet', locator),
    literalText('nameOriginal', cell('name'), 'spreadsheet', locator),
    literalText('laboratory', cell('laboratory'), 'spreadsheet', locator),
    literalText('brand', cell('brand'), 'spreadsheet', locator),
    literalText('range', cell('range'), 'spreadsheet', locator),
    literalText('category', cell('category'), 'spreadsheet', locator),
    literalText('subcategory', cell('subcategory'), 'spreadsheet', locator),
    literalText('descriptionShort', cell('descriptionShort'), 'spreadsheet', locator, 0.8),
    literalText('descriptionFull', cell('descriptionFull'), 'spreadsheet', locator, 0.8),
    literalText('format', cell('format'), 'spreadsheet', locator),
    literalText('capacity', cell('capacity'), 'spreadsheet', locator),
    literalText('units', cell('units'), 'spreadsheet', locator),
    literalText('variant', cell('variant'), 'spreadsheet', locator),
    literalText('color', cell('color'), 'spreadsheet', locator),
    literalText('keywords', cell('keywords'), 'spreadsheet', locator, 0.7),
    literalText('synonyms', cell('synonyms'), 'spreadsheet', locator, 0.7),
    literalText('purposeHint', cell('purposeHint'), 'spreadsheet', locator, 0.7),
    literalText('usageHint', cell('usageHint'), 'spreadsheet', locator, 0.7),
  ].filter((item): item is NonNullable<typeof item> => Boolean(item));
  const recommended = parseRecommendedPrice(cell('recommendedPrice'));
  if (recommended) {
    fields.push({
      field: 'recommendedPrice',
      original: cell('recommendedPrice'),
      proposed: recommended,
      method: 'spreadsheet',
      origin: 'literal',
      confidence: 0.9,
      locator,
    });
  }
  const name = fieldValue(fields, 'nameOriginal');
  if (name) fields.push(normalizedName(name, 'spreadsheet', locator));
  const supplier = literalText('supplierRef', cell('supplierRef'), 'spreadsheet', locator, 0.8);
  if (supplier) fields.push(supplier);
  if (!fields.length) return null;
  return { rowIndex, locator, fields, photos: [] };
}

function extractXlsxImages(name: string, bytes: Uint8Array): ExtractedPhoto[] {
  if (!name.toLowerCase().endsWith('.xlsx')) return [];
  try {
    return readZipEntries(bytes)
      .filter((entry) => entry.name.startsWith('xl/media/'))
      .flatMap((entry) => {
        const mime = looksLikeImage(entry.data);
        if (!mime) return [];
        return [{
          fileName: entry.name.split('/').pop() ?? entry.name,
          mimeType: mime,
          bytes: entry.data,
          kind: 'product' as const,
          locator: entry.name,
          identifier: identifierFromFileName(entry.name),
        }];
      });
  } catch {
    return [];
  }
}

export function attachPhotosByIdentifier(presentations: ExtractedPresentation[], photos: ExtractedPhoto[]) {
  for (const photo of photos) {
    if (!photo.identifier) continue;
    const hits = presentations.filter((row) => {
      const cn = fieldValue(row.fields, 'cn');
      const ean = fieldValue(row.fields, 'ean');
      return cn === photo.identifier || ean === photo.identifier;
    });
    if (hits.length === 1) hits[0].photos.push(photo);
  }
}

export function spreadsheetPhotoHash(photo: ExtractedPhoto): string {
  return sha256Hex(photo.bytes);
}
