/**
 * Contraste entre un texto de catálogo y el nombre oficial ya guardado.
 * Una coincidencia de código no valida la identidad por sí sola.
 */

const WEAK = new Set([
  'CREMA', 'LECHE', 'ACEITE', 'GEL', 'SPRAY', 'JARABE', 'COMPRIMIDOS', 'COMPRIMIDO',
  'CAPSULAS', 'CAPSULA', 'SOLUCION', 'CHAMPU', 'PASTA', 'JABON', 'AGUA', 'LOCION',
  'SERUM', 'PROTECTOR', 'TOALLITAS', 'TOALLITA', 'PANAL', 'PANALES', 'APOSITO',
  'APOSITOS', 'VENDA', 'VENDAS', 'TIRITA', 'TIRITAS', 'JERINGA', 'MASCARILLA',
  'GUANTES', 'SONDA', 'BRAGA', 'FAJA', 'MEDIA', 'MEDIAS', 'CALCETIN', 'PARA', 'CON',
  'SIN', 'LOS', 'LAS', 'DEL', 'UNA', 'UNO', 'UNOS', 'EFG', 'TUBO', 'FRASCO', 'BOTE',
  'CAJA', 'SOBRE', 'SOBRES', 'UNIDADES', 'UNIDAD', 'STICK', 'STICKS', 'GOTAS',
  'COLIRIO', 'POMADA', 'UNGUENTO', 'INFANTIL', 'ADULTO', 'NINOS', 'NINO', 'BEBE',
  'FORTE', 'PLUS', 'MINI', 'MAXI', 'GRANDE', 'PEQUENO', 'ORIGINAL', 'NUEVO', 'EXTRA',
  'TOTAL', 'PIEL', 'USO', 'DIARIO', 'NOCHE', 'DIA', 'CORPORAL', 'FACIAL', 'ORAL',
  'TOPICO', 'RECTAL', 'VAGINAL', 'NASAL', 'BUCAL', 'OFTALMICO', 'OTICO', 'POLVO',
  'LIQUIDO', 'BARRA', 'ROLL', 'ON', 'KIT', 'PACK', 'LOTE', 'DUO', 'TRIO', 'PROMO',
  'PROMOCION', 'OFERTA', 'AHORRO', 'ESPECIAL', 'REGALO', 'RECAMBIO', 'TALLA',
  'COLOR', 'BLANCO', 'NEGRO', 'AZUL', 'ROSA', 'VERDE', 'GRIS', 'SURTIDO', 'UNID',
  'UDS', 'UND', 'ENV', 'ENVASE', 'SAQUETAS', 'SAQUETA', 'AMPOLLAS', 'AMPOLLA',
  'VIAL', 'VIALES', 'PARCHE', 'PARCHES', 'DISCOS', 'DISCO', 'GASAS', 'GASA',
  'COMP', 'CAPS', 'CAP', 'GRS', 'GR', 'MG', 'ML', 'MCG', 'UI', 'THE', 'AND',
  'CONTRA', 'DESDE', 'HASTA', 'TIPO', 'CLASE', 'MODELO', 'REF', 'CODIGO', 'NUEVA',
  'NUEVAS', 'FORMULA', 'TEXTURA', 'PIELES', 'SENSIBLE', 'SECA', 'GRASA', 'MIXTA',
  'NORMAL', 'MADURA', 'ANTIEDAD', 'HIDRATANTE', 'NUTRITIVA', 'REPARADORA', 'CALMANTE',
]);

const QUALIFIER = new Set([
  'HOMBRE', 'MUJER', 'FEMENINO', 'MASCULINO', 'OPACA', 'OPACO', 'TRANSPARENTE',
  'TRANSP', 'BEIGE', 'MAXI', 'MINI', 'MIDI', 'ADULTO', 'INFANTIL', 'GRANDE',
  'PEQUENO', 'PEQUENA', 'MEDIANA', 'EXTRAGRANDE', 'RECTO', 'CURVO', 'ESTERIL',
  'NEGRA', 'NEGRO', 'BLANCA', 'BLANCO', 'LARGA', 'CORTA',
]);

const SIZE_WORD = new Set(['MEDIANA', 'PEQUENA', 'PEQUENO', 'GRANDE', 'EXTRAGRANDE', 'TALLA']);

export type IdentityContrast = 'validated' | 'pending' | 'conflict';

function fold(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[‐–—/-]/g, ' ')
    .replace(/[^A-Z0-9%+ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokens(value: string): string[] {
  return fold(value).split(' ').filter(Boolean);
}

function modelTokens(value: string): string[] {
  return tokens(value).filter((token) => {
    if (WEAK.has(token) || QUALIFIER.has(token)) return false;
    if (/\d/.test(token)) return false;
    return token.length >= 4;
  });
}

function softEqual(left: string, right: string): boolean {
  if (left === right) return true;
  return left.length >= 6 && right.length >= 6 && (left.startsWith(right) || right.startsWith(left));
}

function has(token: string, pool: string[]): boolean {
  return pool.some((other) => softEqual(token, other));
}

type Sizes = { ch: Set<string>; cm: Set<string>; mm: Set<string>; dim: Set<string> };

function sizesOf(value: string): Sizes {
  const sizes: Sizes = { ch: new Set(), cm: new Set(), mm: new Set(), dim: new Set() };
  const pattern = /\b(?:CH\s*(\d+)|(\d+)\s*CM|(\d+)\s*MM|(\d+)\s*X\s*(\d+))\b/g;
  for (const match of fold(value).matchAll(pattern)) {
    if (match[1]) sizes.ch.add(match[1]);
    if (match[2]) sizes.cm.add(match[2]);
    if (match[3]) sizes.mm.add(match[3]);
    if (match[4] && match[5]) sizes.dim.add(`${match[4]}x${match[5]}`);
  }
  return sizes;
}

function clashPair(left: Set<string>, right: Set<string>): [string, string] | null {
  if (left.size !== 1 || right.size !== 1) return null;
  const catalog = [...left][0];
  const official = [...right][0];
  return catalog === official ? null : [catalog, official];
}

function abbreviatedRange(catalog: string, official: string): boolean {
  const left = catalog.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  const right = official.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  for (const match of left.matchAll(/(\d+)\s*\/\s*(\d+)/g)) {
    const pattern = new RegExp(`${match[1]}\\s*/\\s*${match[2]}\\s*-\\s*\\d+`);
    if (pattern.test(right)) return true;
  }
  return false;
}

export function explainIdentity(
  catalogName: string,
  officialName: string
): { contrast: IdentityContrast; reasons: string[] } {
  const catalog = catalogName.trim();
  const official = officialName.trim();
  if (!catalog || !official) {
    return { contrast: 'pending', reasons: ['Falta el nombre en el archivo o en el maestro.'] };
  }
  if (fold(catalog) === fold(official)) {
    return { contrast: 'validated', reasons: ['El nombre del archivo coincide con el del maestro.'] };
  }

  const left = modelTokens(catalog);
  const right = modelTokens(official);
  const shared = left.filter((token) => has(token, right) && token.length >= 5);
  const catalogSizes = sizesOf(catalog);
  const officialSizes = sizesOf(official);
  const numbers = new Set(fold(catalog).match(/\d+/g) ?? []);
  const range = abbreviatedRange(catalog, official);
  const reasons: string[] = [];
  const measure = (label: string, pair: [string, string] | null) => {
    if (!pair) return;
    reasons.push(`La medida ${label} del archivo (${pair[0]}) no coincide con la del maestro (${pair[1]}).`);
  };
  measure('CH', clashPair(catalogSizes.ch, officialSizes.ch));
  measure('CM', clashPair(catalogSizes.cm, officialSizes.cm));
  measure('de dimensión', clashPair(catalogSizes.dim, officialSizes.dim));
  if (!range && ![...officialSizes.mm].every((value) => numbers.has(value))) {
    measure('MM', clashPair(catalogSizes.mm, officialSizes.mm));
  }
  if (
    left[0] && right[0] && softEqual(left[0], right[0])
    && left[1] && right[1] && !softEqual(left[1], right[1])
    && !SIZE_WORD.has(left[1]) && !SIZE_WORD.has(right[1])
  ) {
    reasons.push(`El modelo del archivo (${left[1]}) no coincide con el del maestro (${right[1]}).`);
  }
  if (reasons.length > 0) return { contrast: 'conflict', reasons };
  if (range) {
    return {
      contrast: 'pending',
      reasons: ['El archivo abrevia un rango que el maestro expresa completo.'],
    };
  }

  const officialCovered = right.every((token) => has(token, left));
  const sizesDiffer = (['ch', 'cm', 'dim'] as const).some((key) => {
    const wanted = officialSizes[key];
    const seen = catalogSizes[key];
    return wanted.size > 0 && seen.size > 0 && ![...wanted].every((value) => seen.has(value));
  }) || (!range && officialSizes.mm.size > 0 && catalogSizes.mm.size > 0 && ![...officialSizes.mm].every((value) => numbers.has(value)));
  if (officialCovered && !sizesDiffer && shared.length >= 2) {
    return {
      contrast: 'validated',
      reasons: ['Los datos identificativos del maestro están cubiertos por la descripción del archivo.'],
    };
  }
  return {
    contrast: 'pending',
    reasons: ['La descripción no basta para confirmar que es la misma referencia.'],
  };
}

export function compareIdentity(catalogName: string, officialName: string): IdentityContrast {
  return explainIdentity(catalogName, officialName).contrast;
}
