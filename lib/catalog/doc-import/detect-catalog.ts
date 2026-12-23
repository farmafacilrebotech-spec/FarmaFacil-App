import { extractPdfText } from './extract-pdf.ts';
import { inspectSpreadsheetCatalog } from './extract-spreadsheet.ts';
import { detectFormat } from './untrusted.ts';
import { readZipEntries } from './zip.ts';
import { sheetIncludedByDefault, type SpreadsheetLayoutOverride } from './xlsx-layout.ts';

export type DetectedCatalog = {
  sourceName: string;
  providerType: 'laboratory' | 'distributor' | 'brand' | 'other';
  laboratory: string;
  brand: string;
  brands: string[];
  catalogOn: string;
  edition: string;
  documentType: 'catalog' | 'technical_sheet' | 'photo_pack' | 'other';
  format: string;
  rights: 'unreviewed';
  imageRights: 'unreviewed';
  sheets: Array<{
    name: string;
    kind: string;
    reason: string | null;
    headerRow: number;
    headers: string[];
    mapping: Record<string, number | null>;
    preview: string[][];
    include: boolean;
    rowCount: number;
  }>;
  estimatedPresentations: number;
};

const STOP = new Set(['farmafacil', 'catalogo', 'catalog', 'lista', 'tarifa', 'productos', 'interno', 'uso', 'xlsx', 'csv', 'pdf', 'zip']);

export async function detectCatalogFile(input: {
  name: string;
  bytes: Uint8Array;
  layout?: SpreadsheetLayoutOverride | null;
}): Promise<DetectedCatalog> {
  const format = String(detectFormat(input.name, input.bytes) ?? 'other');
  const fromName = detectFromText(input.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
  let sheets: DetectedCatalog['sheets'] = [];
  let previewText = input.name;
  let estimatedPresentations = 0;

  if (format === 'xlsx' || format === 'csv') {
    const inspected = await inspectSpreadsheetCatalog({ name: input.name, bytes: input.bytes, layout: input.layout });
    sheets = inspected.sheets.map((sheet) => ({
      ...sheet,
      include: sheetIncludedByDefault(sheet.kind as 'products' | 'excluded' | 'headerless'),
    }));
    previewText = inspected.sheets
      .filter((sheet) => sheet.kind !== 'excluded')
      .flatMap((sheet) => sheet.preview.flat())
      .join(' ');
    estimatedPresentations = inspected.sheets
      .filter((sheet) => sheet.kind !== 'excluded')
      .reduce((total, sheet) => total + Math.max(0, sheet.rowCount - (sheet.headerRow > 0 ? sheet.headerRow : 0)), 0);
  } else if (format === 'pdf') {
    try {
      const pdf = await extractPdfText(input.bytes);
      previewText = `${input.name} ${pdf.pages.slice(0, 2).join(' ')}`;
      estimatedPresentations = Math.max(1, pdf.pages.length);
    } catch {
      previewText = input.name;
    }
  } else if (format === 'zip') {
    try {
      const entries = readZipEntries(input.bytes);
      previewText = `${input.name} ${entries.map((entry) => entry.name).join(' ')}`;
      estimatedPresentations = entries.filter((entry) => /\.(png|jpe?g|webp|pdf|xlsx|csv)$/i.test(entry.name)).length;
    } catch {
      previewText = input.name;
    }
  }

  const fromPreview = detectFromText(previewText);
  const brands = unique([...(fromName.brands), ...(fromPreview.brands)]);
  const documentType = format === 'zip' ? 'photo_pack' : /ficha tecnica|technical sheet/i.test(previewText) ? 'technical_sheet' : 'catalog';
  return {
    sourceName: fromName.sourceName || fromPreview.sourceName || input.name,
    providerType: 'laboratory',
    laboratory: fromPreview.laboratory || fromName.laboratory || 'Pendiente de identificación',
    brand: brands[0] ?? '',
    brands,
    catalogOn: fromPreview.catalogOn || fromName.catalogOn,
    edition: fromPreview.edition || fromName.edition,
    documentType,
    format,
    rights: 'unreviewed',
    imageRights: 'unreviewed',
    sheets,
    estimatedPresentations: Math.max(1, estimatedPresentations),
  };
}

function detectFromText(text: string): {
  sourceName: string;
  laboratory: string;
  brands: string[];
  catalogOn: string;
  edition: string;
} {
  const year = text.match(/\b(20\d{2})\b/);
  const editionMatch = text.match(/\b(?:edici[oó]n|edition)\s*([0-9]{4}(?:[-./][0-9]+)?)/i) || year;
  const dateMatch = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  const laboratoryMatch = text.match(/\b(?:laboratorio|laboratory|lab)\s+([A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñ .'-]{2,40})/i);
  const tokens = text
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 3 && !STOP.has(token.toLowerCase()) && !/^\d+$/.test(token));
  const brands = unique(tokens.filter((token) => /^[A-ZÁÉÍÓÚÑ]/.test(token) || token === token.toUpperCase()).slice(0, 4));
  const sourceName = brands.length ? brands.join(' y ') : tokens.slice(0, 3).join(' ');
  return {
    sourceName,
    laboratory: laboratoryMatch?.[1]?.trim() || (brands.length === 1 ? brands[0] : ''),
    brands,
    catalogOn: dateMatch ? `${dateMatch[1]}-${dateMatch[2].padStart(2, '0')}-${dateMatch[3].padStart(2, '0')}` : '',
    edition: editionMatch ? String(editionMatch[1] ?? editionMatch[0]) : '',
  };
}

function unique(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}
