import readXlsxFile, { readSheet } from 'read-excel-file/node';
import {
  IMPORT_MAX_FILE_BYTES,
  IMPORT_MAX_ROWS,
  parseCsvText,
  workbookHasMacro,
  type ParsedSpreadsheet,
} from './spreadsheet.ts';

export { workbookHasMacro };

export type SpreadsheetSheet = ParsedSpreadsheet & {
  name: string;
};

function cellToString(value: unknown): string {
  if (value == null) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (
      Math.abs(value) <= Number.MAX_SAFE_INTEGER &&
      Math.abs(value - Math.round(value)) < 1e-8
    ) {
      return String(Math.round(value));
    }
    return String(value);
  }
  return String(value).trim();
}

function matrixToSheet(name: string, matrix: unknown[][]): SpreadsheetSheet {
  const headers = (matrix[0] ?? []).map((cell) => cellToString(cell));
  const rows = matrix
    .slice(1)
    .map((row) => headers.map((_, index) => cellToString(row?.[index])))
    .filter((row) => row.some((cell) => cell.length > 0));
  return { name, headers, rows };
}

function fileKind(name: string, type = ''): 'csv' | 'xlsx' | 'xls' | 'other' {
  const lower = name.toLowerCase();
  if (lower.endsWith('.csv') || type === 'text/csv') return 'csv';
  if (lower.endsWith('.xlsx')) return 'xlsx';
  if (lower.endsWith('.xlsm') || lower.endsWith('.xlsb') || lower.endsWith('.xltm')) return 'xlsx';
  if (lower.endsWith('.xls')) return 'xls';
  if (type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') return 'xlsx';
  return 'other';
}

export async function inspectSpreadsheetBytes(input: {
  name: string;
  bytes: Uint8Array;
  type?: string;
}): Promise<{ ok: true; sheets: SpreadsheetSheet[] } | { ok: false; error: string }> {
  if (!input.name && input.bytes.byteLength === 0) {
    return { ok: false, error: 'No se ha recibido ningún archivo.' };
  }
  if (input.bytes.byteLength <= 0) return { ok: false, error: 'El archivo está vacío.' };
  if (input.bytes.byteLength > IMPORT_MAX_FILE_BYTES) {
    return {
      ok: false,
      error: `El archivo supera el límite de ${Math.round(IMPORT_MAX_FILE_BYTES / (1024 * 1024))} MB.`,
    };
  }
  const kind = fileKind(input.name, input.type);
  if (kind === 'xls') {
    return {
      ok: false,
      error: 'El formato .xls antiguo no está soportado. Guarda el archivo como .xlsx o .csv.',
    };
  }
  if (kind === 'other') {
    return { ok: false, error: 'Formato no soportado. Usa un archivo .xlsx o .csv.' };
  }
  if (workbookHasMacro(input.bytes, input.name)) {
    return {
      ok: false,
      error: 'El archivo contiene macros y no se procesa. Guarda una copia sin macros en .xlsx o .csv.',
    };
  }

  try {
    if (kind === 'csv') {
      const data = parseCsvText(new TextDecoder().decode(input.bytes));
      if (!data.headers.length) return { ok: false, error: 'No se han encontrado columnas en el CSV.' };
      if (data.rows.length > IMPORT_MAX_ROWS) {
        return { ok: false, error: `El archivo tiene más de ${IMPORT_MAX_ROWS} filas. Divide la importación.` };
      }
      return { ok: true, sheets: [{ name: 'CSV', ...data }] };
    }

    const book = await readXlsxFile(Buffer.from(input.bytes));
    const sheets = book
      .map((sheet) => matrixToSheet(sheet.sheet || 'Hoja', sheet.data as unknown[][]))
      .filter((sheet) => sheet.headers.some((header) => header.length > 0));
    if (!sheets.length) return { ok: false, error: 'El libro no tiene hojas con encabezados.' };
    const oversized = sheets.find((sheet) => sheet.rows.length > IMPORT_MAX_ROWS);
    if (oversized) {
      return {
        ok: false,
        error: `La hoja «${oversized.name}» tiene más de ${IMPORT_MAX_ROWS} filas. Divide la importación.`,
      };
    }
    return { ok: true, sheets };
  } catch (error) {
    console.error('[import] inspectSpreadsheetBytes', error);
    return { ok: false, error: 'No se ha podido leer el archivo. Comprueba que no esté dañado.' };
  }
}

/**
 * Lee .xlsx / .csv en memoria. No persiste el fichero.
 * La importación de farmacia sigue usando la primera hoja.
 */
export async function parseSpreadsheetFile(
  file: File
): Promise<{ ok: true; data: ParsedSpreadsheet } | { ok: false; error: string }> {
  if (!file) return { ok: false, error: 'No se ha recibido ningún archivo.' };
  const inspected = await inspectSpreadsheetBytes({
    name: file.name || '',
    bytes: new Uint8Array(await file.arrayBuffer()),
    type: file.type,
  });
  if (!inspected.ok) return inspected;
  const first = inspected.sheets[0];
  if (!first) return { ok: false, error: 'La hoja está vacía.' };
  return { ok: true, data: { headers: first.headers, rows: first.rows } };
}

export async function readNamedSheet(
  bytes: Uint8Array,
  sheetName: string
): Promise<SpreadsheetSheet | null> {
  const matrix = await readSheet(Buffer.from(bytes), sheetName);
  return matrixToSheet(sheetName, matrix as unknown[][]);
}
