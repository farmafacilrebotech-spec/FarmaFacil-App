/**
 * Reglas compartidas preview ↔ commit para importación de catálogo.
 * Sin PII. No inventa datos de producto.
 */

/** Subconjunto tipado local para no acoplar el validador al módulo UI. */
export type ImportDraftLike = {
  name: string;
  sku: string | null;
  ean: string | null;
  nationalCode?: string | null;
  brand: string | null;
  laboratory?: string | null;
  category: string | null;
  sourceFamily?: string | null;
  sourceSubfamily?: string | null;
  description: string | null;
  price?: number | null;
  stock?: number | null;
  minStock?: number | null;
  priceProvided: boolean;
  stockProvided: boolean;
  minStockProvided: boolean;
};

/** Celdas Excel numéricas vacías suelen llegar como "0" / "0.0". */
const PLACEHOLDER_TEXT = new Set([
  '',
  '0',
  '0.0',
  '0,0',
  '-',
  '—',
  'n/a',
  'na',
  'null',
  'undefined',
  '#n/a',
  '#¡valor!',
  '#value!',
]);

export function isBlankCell(value: string | null | undefined): boolean {
  if (value == null) return true;
  const t = value.trim();
  if (!t) return true;
  return PLACEHOLDER_TEXT.has(t.toLowerCase());
}

/** Nombre inválido para alta comercial (incluye placeholders Excel). */
export function isInvalidProductName(name: string | null | undefined): boolean {
  if (name == null) return true;
  const t = name.trim();
  if (t.length < 2) return true;
  return PLACEHOLDER_TEXT.has(t.toLowerCase());
}

function hasProductIdentity(draft: ImportDraftLike): boolean {
  return (
    !isBlankCell(draft.sku) ||
    !isBlankCell(draft.ean) ||
    !isBlankCell(draft.nationalCode)
  );
}

function hasMeaningfulText(draft: ImportDraftLike): boolean {
  return (
    !isInvalidProductName(draft.name) ||
    !isBlankCell(draft.brand) ||
    !isBlankCell(draft.category) ||
    !isBlankCell(draft.description) ||
    !isBlankCell(draft.laboratory) ||
    !isBlankCell(draft.sourceFamily) ||
    !isBlankCell(draft.sourceSubfamily)
  );
}

/**
 * ¿Hay un número distinto de cero informado? (precio/stock/mínimo).
 * Stock 0 informado NO cuenta como identidad de producto por sí solo.
 */
function hasNonZeroNumeric(draft: ImportDraftLike): boolean {
  return (
    (draft.priceProvided && draft.price != null && draft.price !== 0) ||
    (draft.stockProvided && draft.stock != null && draft.stock !== 0) ||
    (draft.minStockProvided && draft.minStock != null && draft.minStock !== 0)
  );
}

/**
 * Fila realmente vacía o relleno Excel (ceros / placeholders sin producto).
 *
 * - Stock 0 o precio 0 informados NO bastan para considerar la fila un producto.
 * - Un producto válido necesita nombre usable o identificador (EAN/SKU/CN).
 * - Distingue vacío de cero real vía priceProvided/stockProvided en el borrador.
 */
export function isBlankProductDraft(draft: ImportDraftLike): boolean {
  if (hasProductIdentity(draft)) return false;
  if (hasMeaningfulText(draft)) return false;
  // Sin identidad ni texto útil: aunque haya ceros informados, es relleno.
  return !hasNonZeroNumeric(draft);
}

/** Normaliza identificadores como texto (preserva ceros a la izquierda). */
export function normalizeIdentifier(
  raw: string | null | undefined
): string | null {
  if (raw == null) return null;
  const t = raw.trim();
  if (!t || isBlankCell(t)) return null;
  // Evitar notación científica / floats de Excel en códigos.
  if (/^\d+\.0+$/.test(t)) return t.replace(/\.0+$/, '');
  return t;
}

export function looksLikeEan13(value: string): boolean {
  return /^\d{13}$/.test(value) || /^\d{12}$/.test(value);
}

/** CN habitual 6–7; catálogos de origen a veces traen 4–5 dígitos. */
export function looksLikeNationalCode(value: string): boolean {
  return /^\d{4,7}$/.test(value);
}

const JUNK_NAME_RE =
  /^(total|subtotal|suma|observaciones?|notas?|comentario|comments?|producto|nombre|descripcion|descripción|articulo|artículo|ean|sku|pvp|precio|stock|marca|familia|categoria|categoría)$/i;

/**
 * Encabezados repetidos, subtotales o filas de observaciones — no son productos.
 */
export function isJunkStructuralRow(draft: ImportDraftLike): boolean {
  const name = (draft.name ?? '').trim();
  if (!name) return false;
  if (JUNK_NAME_RE.test(name)) return true;
  // Subtotal típico: nombre tipo "Total ..." sin identificadores
  if (
    /^(total|subtotal)\b/i.test(name) &&
    isBlankCell(draft.sku) &&
    isBlankCell(draft.ean) &&
    isBlankCell(draft.nationalCode)
  ) {
    return true;
  }
  return false;
}
