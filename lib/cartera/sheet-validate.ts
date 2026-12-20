import {
  normalizeHeader,
  type CarteraSheetSchema,
} from './sheet-schema.ts';

export type SheetRow = Record<string, string>;

export type SheetIssue = {
  sheet: string;
  rowKey: string;
  message: string;
};

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{1,80}$/;

export function rowKeyFor(sheet: CarteraSheetSchema, row: SheetRow): string {
  if (sheet.keyHeaders.length === 0) return '';
  return sheet.keyHeaders.map((header) => (row[header] ?? '').trim()).join('|');
}

export function validateSheetRows(
  sheet: CarteraSheetSchema,
  rows: SheetRow[]
): SheetIssue[] {
  const issues: SheetIssue[] = [];
  if (sheet.uso === 'informe') {
    issues.push({
      sheet: sheet.pestana,
      rowKey: '',
      message: 'Esta pestaña es un informe o guía y no se importa.',
    });
    return issues;
  }

  const seen = new Map<string, number>();
  rows.forEach((row, index) => {
    const key = rowKeyFor(sheet, row);
    if (sheet.keyHeaders.length > 0) {
      if (!key || key.split('|').some((part) => !part)) {
        issues.push({
          sheet: sheet.pestana,
          rowKey: `fila-${index + 1}`,
          message: 'Falta el identificador. La posición de fila no sirve como clave.',
        });
      } else if (!key.split('|').every((part) => ID_RE.test(part))) {
        issues.push({
          sheet: sheet.pestana,
          rowKey: key,
          message: 'El identificador no tiene un formato válido.',
        });
      }
      const count = (seen.get(key) ?? 0) + 1;
      seen.set(key, count);
      if (key && count > 1) {
        issues.push({
          sheet: sheet.pestana,
          rowKey: key,
          message: 'Identificador duplicado.',
        });
      }
    }

    if (sheet.pestana === 'Oportunidades') {
      const farmaciaId = (row.farmacia_id ?? '').trim();
      if (farmaciaId && !ID_RE.test(farmaciaId)) {
        issues.push({
          sheet: sheet.pestana,
          rowKey: key || `fila-${index + 1}`,
          message: 'farmacia_id presente pero no válido.',
        });
      }
    }
  });

  return issues;
}

export function headersMatchLiteral(
  sheet: CarteraSheetSchema,
  incoming: string[]
): boolean {
  if (incoming.length !== sheet.headers.length) return false;
  return sheet.headers.every((header, index) => header === incoming[index]);
}

export function headersMatchNormalized(
  sheet: CarteraSheetSchema,
  incoming: string[]
): boolean {
  if (incoming.length !== sheet.headers.length) return false;
  return sheet.headers.every(
    (header, index) => normalizeHeader(header) === normalizeHeader(incoming[index] ?? '')
  );
}
