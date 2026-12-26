/**
 * Motor de importación genérico (Excel/CSV).
 * Reutilizable para Catálogo (ahora) y Clientes (futuro).
 */

export const IMPORT_MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB (catálogos grandes)
/** Límite de filas por archivo (sintéticos hasta 20k en preview aislado). */
export const IMPORT_MAX_ROWS = 20_000;

export type ColumnMappingHint = {
  field: string;
  label: string;
  aliases: string[];
  required?: boolean;
  /** exact: solo el encabezado normalizado completo. phrase: también como palabra inicial o final. */
  match?: 'exact' | 'phrase';
};

export type ColumnMapping = Record<string, number | null>;

export type ParsedSpreadsheet = {
  headers: string[];
  rows: string[][];
};

export function normalizeHeader(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function autoMapColumns(
  headers: string[],
  hints: ColumnMappingHint[]
): ColumnMapping {
  const normalized = headers.map(normalizeHeader);
  const mapping: ColumnMapping = {};
  const used = new Set<number>();

  for (const hint of hints) mapping[hint.field] = null;

  function claim(match: (header: string, alias: string) => boolean) {
    for (const hint of hints) {
      if (mapping[hint.field] != null) continue;
      for (let i = 0; i < normalized.length; i++) {
        if (used.has(i)) continue;
        const h = normalized[i];
        if (!h) continue;
        const hit = hint.aliases.some((alias) => match(h, normalizeHeader(alias)));
        if (hit) {
          mapping[hint.field] = i;
          used.add(i);
          break;
        }
      }
    }
  }

  // Primero el alias exacto: «Categoría FarmaFácil» es la taxonomía oficial
  // y no debe caer en el alias corto «categoria» de la familia de origen.
  claim((header, alias) => header === alias);
  claim(
    (header, alias) => header.includes(alias) || alias.includes(header)
  );

  return mapping;
}

/**
 * Correspondencias por puntuación. Una columna solo se asigna una vez.
 * No usa inclusiones cortas: «subfamilia» no ocupa el campo «familia».
 */
export function autoMapColumnsPrecise(
  headers: string[],
  hints: ColumnMappingHint[]
): ColumnMapping {
  const normalized = headers.map(normalizeHeader);
  const mapping: ColumnMapping = {};
  for (const hint of hints) mapping[hint.field] = null;

  const pairs: { field: string; index: number; score: number }[] = [];
  for (const hint of hints) {
    for (const alias of hint.aliases) {
      const token = normalizeHeader(alias);
      if (!token) continue;
      normalized.forEach((header, index) => {
        if (!header) return;
        let score = 0;
        if (header === token) score = 100 + token.length;
        else if (
          hint.match !== 'exact' &&
          token.length >= 4 &&
          (header.startsWith(`${token} `) || header.endsWith(` ${token}`))
        ) {
          score = 40 + token.length;
        }
        if (score > 0) pairs.push({ field: hint.field, index, score });
      });
    }
  }

  pairs.sort((left, right) => right.score - left.score || left.index - right.index);
  const usedFields = new Set<string>();
  const usedColumns = new Set<number>();
  for (const pair of pairs) {
    if (usedFields.has(pair.field) || usedColumns.has(pair.index)) continue;
    mapping[pair.field] = pair.index;
    usedFields.add(pair.field);
    usedColumns.add(pair.index);
  }
  return mapping;
}

export function cellAt(
  row: string[],
  index: number | null | undefined
): string {
  if (index == null || index < 0 || index >= row.length) return '';
  return String(row[index] ?? '').trim();
}

export function parseNumberLoose(raw: string): number | null {
  if (!raw.trim()) return null;
  let s = raw.trim().replace(/\s/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (s.includes(',') && !s.includes('.')) {
    s = s.replace(',', '.');
  } else {
    s = s.replace(/[^\d.-]/g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const VBA_MARKER = [118, 98, 97, 80, 114, 111, 106, 101, 99, 116];

export function workbookHasMacro(bytes: Uint8Array, name: string): boolean {
  const lower = name.toLowerCase();
  if (lower.endsWith('.xlsm') || lower.endsWith('.xlsb') || lower.endsWith('.xltm')) return true;
  for (let index = 0; index <= bytes.length - VBA_MARKER.length; index += 1) {
    let found = true;
    for (let offset = 0; offset < VBA_MARKER.length; offset += 1) {
      if (bytes[index + offset] !== VBA_MARKER[offset]) {
        found = false;
        break;
      }
    }
    if (found) return true;
  }
  return false;
}

/** Cuenta los separadores fuera de comillas. Una coma dentro de un título no cambia un CSV con «;». */
export function detectCsvDelimiter(header: string): ';' | ',' | '\t' {
  const bare = header.replace(/"(?:[^"]|"")*"/g, '');
  const count = (sign: string) => bare.split(sign).length - 1;
  if (count('\t') > Math.max(count(';'), count(','))) return '\t';
  // En caso de empate gana «;»: la coma suele ser parte del título.
  return count(';') > 0 && count(';') >= count(',') ? ';' : ',';
}

export function parseCsvText(text: string): ParsedSpreadsheet {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => {
      const t = l.trim();
      if (!t) return false;
      // Filas solo delimitadores / ceros (p. ej. ;;;; o 0;0;0) se evalúan después
      // en product-import; aquí quitamos líneas totalmente vacías.
      return true;
    });
  if (lines.length === 0) return { headers: [], rows: [] };

  const delim = detectCsvDelimiter(lines[0]);

  function splitLine(line: string): string[] {
    const cells: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"') {
          if (line[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === delim) {
        cells.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  }

  return {
    headers: splitLine(lines[0]),
    rows: lines.slice(1).map(splitLine),
  };
}
