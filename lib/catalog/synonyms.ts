const STOP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'y', 'en', 'con', 'para', 'un', 'una']);

export function generateSearchSynonyms(input: {
  name: string;
  brand?: string | null;
  format?: string | null;
}): string[] {
  const tokens = tokenize(input.name);
  const synonyms = new Set<string>();
  if (input.brand) synonyms.add(normalize(input.brand));
  if (input.format) synonyms.add(normalize(`${input.name} ${input.format}`));
  if (tokens.length >= 2) synonyms.add(tokens.join(' '));
  for (const token of tokens) {
    if (token.length >= 4) synonyms.add(token);
  }
  const compact = tokens.join('');
  if (compact.length >= 6) synonyms.add(compact);
  return [...synonyms].filter((item) => item && item !== normalize(input.name)).slice(0, 12);
}

export function classifyFromLiteralText(text: string): { category: string | null; subcategory: string | null } {
  const haystack = normalize(text);
  const rules: Array<[string, string, string[]]> = [
    ['proteccion-solar', 'fotoproteccion', ['spf', 'solar', 'fotoprotector', 'after sun']],
    ['higiene-bucodental', 'pasta-dental', ['dentifric', 'pasta dental', 'colutorio', 'cepillo']],
    ['cuidado-facial', 'hidratacion-facial', ['facial', 'serum', 'contorno de ojos']],
    ['cuidado-corporal', 'hidratacion-corporal', ['corporal', 'body', 'manos']],
    ['cuidado-capilar', 'champu', ['champu', 'capilar', 'cabello']],
    ['bebe-maternidad', 'higiene-bebe', ['bebe', 'infantil', 'pediatric']],
    ['primeros-auxilios', 'apositos', ['aposito', 'venda', 'tirita']],
    ['bienestar-estacional', 'cuidado-labial', ['labial', 'labios']],
  ];
  for (const [category, subcategory, needles] of rules) {
    if (needles.some((needle) => haystack.includes(needle))) {
      return { category, subcategory };
    }
  }
  return { category: null, subcategory: null };
}

function tokenize(value: string): string[] {
  return normalize(value)
    .split(/[^a-z0-9]+/)
    .filter((token) => token && !STOP.has(token));
}

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}
