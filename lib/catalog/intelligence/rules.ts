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

const UNIT = '(ML|MG|KG|G|CM|MM|M|COMPRIMIDOS|COMP|UDS|UD|U)';

export function extractMeasure(name: string): {
  quantity: string | null;
  unit: string | null;
  format: string | null;
  ambiguous: boolean;
} {
  const folded = foldText(name);
  const dimension = folded.match(/\b(\d+)\s*X\s*(\d+)\s*(CM|MM)\b/);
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
  if (units.size > 1) return { quantity: null, unit: null, format: null, ambiguous: true };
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

export function containsTerm(name: string, term: string): boolean {
  const folded = ` ${foldText(name)} `;
  const needle = ` ${foldText(term)} `;
  return needle.trim().length > 0 && folded.includes(needle);
}
