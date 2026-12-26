import readXlsxFile from 'read-excel-file/node';

import { decodeCsvBuffer } from '../../import/csv-encoding.ts';
import { parseCsvText, workbookHasMacro, type ColumnMapping } from '../../import/spreadsheet.ts';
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
import {
  CATALOG_COLUMN_HINTS,
  emptyMapping,
  extractXlsxAnchoredImages,
  inspectCatalogWorkbook,
  type SpreadsheetLayoutOverride,
} from './xlsx-layout.ts';
import { splitPresentation } from './review-board.ts';
import { sha256Hex } from './untrusted.ts';
import type { ExtractedPhoto, ExtractedPresentation } from './types.ts';

function splitFormatChannel(value: string) {
  return splitPresentation(value);
}

export type SpreadsheetInspection = {
  sheets: Array<{
    name: string;
    kind: string;
    reason: string | null;
    headerRow: number;
    headers: string[];
    mapping: ColumnMapping;
    preview: string[][];
    rowCount: number;
  }>;
};

export async function inspectSpreadsheetCatalog(input: {
  name: string;
  bytes: Uint8Array;
  layout?: SpreadsheetLayoutOverride | null;
}): Promise<SpreadsheetInspection> {
  const book = await readCatalogWorkbook(input);
  if (!book.ok) return { sheets: [] };
  return {
    sheets: inspectCatalogWorkbook(book.sheets, input.layout).map((sheet) => ({
      name: sheet.name,
      kind: sheet.kind,
      reason: sheet.reason,
      headerRow: sheet.headerRow,
      headers: sheet.headers,
      mapping: sheet.mapping,
      preview: sheet.matrix.slice(0, 8),
      rowCount: sheet.matrix.length,
    })),
  };
}

export async function extractSpreadsheetCatalog(input: {
  name: string;
  bytes: Uint8Array;
  layout?: SpreadsheetLayoutOverride | null;
}): Promise<{ presentations: ExtractedPresentation[]; photos: ExtractedPhoto[]; units: number }> {
  const book = await readCatalogWorkbook(input);
  const photos = input.name.toLowerCase().endsWith('.xlsx') ? extractXlsxAnchoredImages(input.bytes) : [];
  if (!book.ok) {
    return { presentations: [], photos, units: 1 };
  }
  const inspected = inspectCatalogWorkbook(book.sheets, input.layout);
  const presentations: ExtractedPresentation[] = [];
  let rowIndex = 0;
  for (const sheet of inspected) {
    if (sheet.kind === 'excluded') continue;
    const headerless = sheet.kind === 'headerless' || sheet.headerRow <= 0;
    const start = headerless ? 0 : sheet.headerRow;
    const rows = sheet.matrix.slice(start);
    const mapping = headerless ? inferHeaderlessMapping(rows) : sheet.mapping;
    for (let i = 0; i < rows.length; i += 1) {
      const excelRow = start + i + 1;
      const locator = `${sheet.name}!${excelRow}`;
      const presentation = rowToPresentation(rowIndex, locator, rows[i] ?? [], sheet.headers, mapping, headerless);
      if (presentation) {
        presentations.push(presentation);
        rowIndex += 1;
      }
    }
  }
  return { presentations, photos, units: Math.max(1, inspected.filter((sheet) => sheet.kind !== 'excluded').length) };
}

async function readCatalogWorkbook(input: { name: string; bytes: Uint8Array }): Promise<
  { ok: true; sheets: Array<{ name: string; matrix: string[][] }> } | { ok: false }
> {
  const lower = input.name.toLowerCase();
  if (lower.endsWith('.csv')) {
    const { text } = decodeCsvBuffer(input.bytes.buffer.slice(input.bytes.byteOffset, input.bytes.byteOffset + input.bytes.byteLength));
    const data = parseCsvText(text);
    // Una coma decimal sin comillas en un CSV con comas desplaza las columnas. No se adivina.
    const shifted = data.rows.findIndex((row) => row.slice(data.headers.length).some((cell) => cell !== ''));
    if (shifted >= 0) {
      throw new Error(`El CSV tiene más celdas que columnas en la línea ${shifted + 2}. Suele deberse a una coma decimal sin comillas. Guarda el archivo separado por punto y coma o en Excel.`);
    }
    return { ok: true, sheets: [{ name: 'CSV', matrix: [data.headers, ...data.rows] }] };
  }
  if (workbookHasMacro(input.bytes, input.name)) return { ok: false };
  try {
    const book = await readXlsxFile(Buffer.from(input.bytes));
    const sheets = book.map((sheet) => ({
      name: sheet.sheet || 'Hoja',
      matrix: (sheet.data as unknown[][]).map((row) => row.map((cell) => (cell == null ? '' : String(cell).trim()))),
    }));
    return { ok: true, sheets };
  } catch {
    return { ok: false };
  }
}

function inferHeaderlessMapping(rows: string[][]): Record<string, number | null> {
  const mapping = emptyMapping();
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
  const working = [...row];
  const cell = (field: string) => {
    const index = mapping[field];
    if (index == null) return '';
    return working[index] ?? '';
  };
  if (!headerless) {
    headers.forEach((header, index) => {
      if (isIgnoredCommercialHeader(header) && !isRecommendedPriceHeader(header)) working[index] = '';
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
    literalText('format', splitFormatChannel(cell('format')).presentation, 'spreadsheet', locator),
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
  if (!isProductRow(fields, headerless)) return null;
  return { rowIndex, locator, fields, photos: [] };
}

function isProductRow(fields: ExtractedPresentation['fields'], headerless: boolean): boolean {
  const cn = fieldValue(fields, 'cn');
  const ean = fieldValue(fields, 'ean');
  const name = fieldValue(fields, 'nameOriginal');
  const supplier = fieldValue(fields, 'supplierRef');
  if (cn || ean || supplier) return true;
  return Boolean(name);
}

export function attachPhotosByIdentifier(presentations: ExtractedPresentation[], photos: ExtractedPhoto[]) {
  for (const photo of photos) {
    if (!photo.identifier) continue;
    const hits = presentations.filter((row) => {
      const cn = fieldValue(row.fields, 'cn');
      const ean = fieldValue(row.fields, 'ean');
      return cn === photo.identifier || ean === photo.identifier;
    });
    if (hits.length === 1 && !hits[0].photos.some((item) => item.fileName === photo.fileName)) hits[0].photos.push(photo);
  }
}

export function attachPhotosByLocator(presentations: ExtractedPresentation[], photos: ExtractedPhoto[]) {
  for (const photo of photos) {
    const hits = presentations.filter((row) => row.locator === photo.locator);
    if (hits.length === 1 && !hits[0].photos.some((item) => item.fileName === photo.fileName)) {
      hits[0].photos.push(photo);
    }
  }
}

export function spreadsheetPhotoHash(photo: ExtractedPhoto): string {
  return sha256Hex(photo.bytes);
}

export { CATALOG_COLUMN_HINTS };
