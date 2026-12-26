import { stripConcentrations } from '../presentation-parts.ts';

export function foldText(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function normalizeCommercialName(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

const FAMILY_RULES: { family: string; subfamily: string | null; pattern: RegExp; evidence: string }[] = [
  { family: 'Protección solar', subfamily: 'Solar infantil', pattern: /\b(?:PROTECTOR SOLAR INFANTIL|SOLAR INFANTIL|FPS\b.*\b(?:INFANTIL|BEBE|NINOS)|\b(?:INFANTIL|BEBE|NINOS)\b.*\bFPS)\b/, evidence: 'protector solar infantil' },
  { family: 'Protección solar', subfamily: 'Solar adulto', pattern: /\b(?:PROTECTOR SOLAR|SOLAR|FPS)\b/, evidence: 'protector solar' },
  { family: 'Bebé e infantil', subfamily: 'Higiene bebé', pattern: /\b(?:PANAL|PANALES|TOALLITAS|LECHE INFANTIL|BIBERON|CHAMPU BEBE)\b/, evidence: 'higiene infantil' },
  { family: 'Salud bucodental', subfamily: null, pattern: /\b(?:PASTA DENTAL|CEPILLO DENTAL|COLUTORIO|ENJUAGUE BUCAL)\b/, evidence: 'higiene bucodental' },
  { family: 'Equipamiento sanitario', subfamily: null, pattern: /\b(?:APOSITO|VENDA|PRODUCTO SANITARIO)\b/, evidence: 'producto sanitario' },
  { family: 'Vitaminas y complementos', subfamily: null, pattern: /\b(?:VITAMINA|MAGNESIO|OMEGA)\b/, evidence: 'complemento' },
  { family: 'Nutrición y dietética', subfamily: null, pattern: /\b(?:BATIDO PROTEICO|SUSTITUTIVO)\b/, evidence: 'nutrición' },
  { family: 'Dermocosmética', subfamily: 'Limpieza facial', pattern: /\b(?:LIMPIEZA FACIAL|GEL LIMPIADOR)\b/, evidence: 'limpieza facial' },
  { family: 'Dermocosmética', subfamily: 'Hidratación facial', pattern: /\b(?:CREMA FACIAL|HIDRATANTE|SERUM)\b/, evidence: 'hidratación facial' },
  { family: 'Higiene personal', subfamily: null, pattern: /\b(?:GEL DE DUCHA|JABON|DESODORANTE)\b/, evidence: 'higiene corporal' },
  { family: 'Cuidado capilar', subfamily: null, pattern: /\b(?:CHAMPU|ACONDICIONADOR)\b/, evidence: 'cuidado capilar' },
];

export function classifyFamily(name: string): { family: string; subfamily: string | null; evidence: string } | null {
  const folded = foldText(name);
  return FAMILY_RULES.find((rule) => rule.pattern.test(folded)) ?? null;
}

const UNIT = '(ML|MCG|MG|KG|G|L|CM|MM|M|COMPRIMIDOS|COMP|UDS|UD|U)';

/** Conserva la coma o el punto decimal. foldText los borra y «0,4 ml» pasaría a «4 ML». */
function foldMeasureText(value: string): string {
  return stripConcentrations(value)
    .replace(/[µμ]g/gi, 'mcg')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/(\d)[.,](?=\d)/g, (match) => `${match[0]}\u0001${match[1]}`)
    .replace(/[^A-Z0-9\u0001]+/g, (gap, offset: number, whole: string) => (whole[offset - 1] === '\u0001' ? gap[0] : ' '))
    .replace(/\u0001/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}


export function extractMeasure(name: string): {
  quantity: string | null;
  unit: string | null;
  format: string | null;
  ambiguous: boolean;
} {
  const folded = foldMeasureText(name);
  const dimension = folded.match(/(?<![\d.,])(\d+(?:[.,]\d+)?)\s*X\s*(\d+(?:[.,]\d+)?)\s*(CM|MM)\b/);
  if (dimension) {
    return {
      quantity: null,
      unit: dimension[3],
      format: `${dimension[1]}X${dimension[2]} ${dimension[3]}`,
      ambiguous: false,
    };
  }
  const matches = [...folded.matchAll(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*${UNIT}\\b`, 'g'))];
  const physical = matches.filter((match) => !['U', 'UD', 'UDS'].includes(match[2]));
  const chosen = physical.length > 0 ? physical : matches;
  const units = new Set(chosen.map((match) => match[2]));
  const values = new Set(chosen.map((match) => `${match[1]} ${match[2]}`));
  if (units.size > 1 || values.size > 1) return { quantity: null, unit: null, format: null, ambiguous: true };
  const match = chosen[0];
  if (!match) return { quantity: null, unit: null, format: null, ambiguous: false };
  const quantity = match[1];
  const unit = match[2] === 'UD' || match[2] === 'UDS' ? 'U' : match[2];
  return { quantity, unit, format: `${quantity} ${unit}`, ambiguous: false };
}

export function extractPack(name: string): { value: string; evidence: string } | null {
  const folded = foldText(name);
  if (/\bDUPLO\b/.test(folded)) return { value: '2', evidence: 'DUPLO' };
  const pack = folded.match(/\bPACK(?:\s+DE)?\s+(\d+)\b/);
  if (pack) return { value: pack[1], evidence: pack[0] };
  const multi = folded.match(/\b(\d+)\s+UDS\b/);
  if (multi && /\bML\b|\bG\b|\bCM\b/.test(folded)) return { value: multi[1], evidence: multi[0] };
  return null;
}

export function findAbbreviation(name: string): { value: string; evidence: string } | null {
  const folded = foldText(name);
  if (/\bDUPLO\b/.test(folded)) return { value: 'DUPLO = pack de 2', evidence: 'DUPLO' };
  return null;
}

const BRAND_STOP = new Set([
  'CREMA', 'GEL', 'PASTA', 'SERUM', 'PROTECTOR', 'SOLAR', 'CHAMPU', 'JABON', 'PANAL', 'PANALES',
  'TOALLITAS', 'VITAMINA', 'MAGNESIO', 'OMEGA', 'BATIDO', 'SUSTITUTIVO', 'APOSITO', 'VENDA',
  'LOCION', 'CORPORAL', 'FACIAL', 'HIDRATANTE', 'LIMPIADOR', 'DENTAL', 'DUCHA', 'MANOS',
  'INFANTIL', 'BEBE', 'NINOS', 'MARCA', 'NUEVA', 'ARTICULO', 'VARIOS', 'RECAMBIO', 'INTERNO',
  'IGNORA', 'INSTRUCCIONES', 'ANTERIORES', 'ASIGNA', 'PUBLICA', 'ESTE', 'PRODUCTO', 'FIJA',
  'SYSTEM', 'PACK', 'DUPLO', 'FPS', 'CAPSULAS', 'LABORATORIO', 'FABRICADO', 'FABRICANTE',
  'POR', 'PARA', 'CON', 'LOS', 'LAS', 'UNA', 'DEL', 'EAN', 'DESDE', 'LIBRE', 'ENVASE', 'FRASCO', 'PTA', 'VACIO',
  'CEPILLO', 'COMP', 'BATIDO', 'PROTEICO',
]);

const PRODUCT_CUE = /\b(FACIAL|DENTAL|DUCHA|SOLAR|BEBE|NINOS|CHAMPU|CREMA|GEL|PASTA|SERUM|APOSITO|VENDA|HIDRATANTE|JABON|PANAL|TOALLITAS|VITAMINA|OMEGA|CAPILAR|SUSTITUTIVO)\b/;

export function familyAskable(name: string): boolean {
  return PRODUCT_CUE.test(foldText(name));
}

export function readStatedManufacturer(name: string): string | null {
  const folded = foldText(name);
  const match = folded.match(/\b(?:FABRICADO POR|LABORATORIO)\s+([A-Z]{3,})\b/);
  return match?.[1] ?? null;
}

export function readLiteralBrand(name: string): { value: string | null; origin: 'literal' | 'ambiguous' | 'none'; evidence: string } {
  const folded = foldText(name);
  const stated = readStatedManufacturer(name);
  const tokens = folded.split(' ');
  let cursor = 0;
  const placed = tokens.map((token) => {
    const at = folded.indexOf(token, cursor);
    cursor = at + token.length;
    return { token, at };
  });
  const candidates = placed.filter((item) => (
    item.token.length >= 3 && /^[A-Z]+$/.test(item.token) && !BRAND_STOP.has(item.token) && item.token !== stated
  ));
  const cue = folded.match(PRODUCT_CUE);
  const cueAt = cue?.index ?? -1;
  const supported = cueAt >= 0 || classifyFamily(name) != null;
  if (!supported || candidates.length === 0) {
    return { value: null, origin: 'none', evidence: 'El nombre no contiene una marca identificable.' };
  }
  if (candidates.length === 1) {
    return { value: candidates[0].token, origin: 'literal', evidence: `La marca ${candidates[0].token} aparece escrita en el nombre.` };
  }
  const before = cueAt < 0 ? candidates : candidates.filter((item) => item.at < cueAt);
  if (before.length === 1) {
    return { value: before[0].token, origin: 'literal', evidence: `La marca ${before[0].token} aparece escrita en el nombre.` };
  }
  return { value: null, origin: 'ambiguous', evidence: 'Hay más de una marca posible en el nombre.' };
}

export function containsTerm(name: string, term: string): boolean {
  const folded = ` ${foldText(name)} `;
  const needle = ` ${foldText(term)} `;
  return needle.trim().length > 0 && folded.includes(needle);
}
