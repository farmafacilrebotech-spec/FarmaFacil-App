/**
 * Normalización compartida del buscador FarmaFácil.
 * No llama a IA ni descarga el catálogo.
 */

const ABBREVIATIONS: Record<string, string> = {
  champu: 'champu',
  dent: 'dental',
  dto: 'descuento',
  inf: 'infantil',
  infantil: 'infantil',
  caps: 'capsulas',
  capsula: 'capsulas',
  comp: 'comprimidos',
  comprimido: 'comprimidos',
  sob: 'sobres',
  ml: 'ml',
  ud: 'unidad',
  uds: 'unidad',
  u: 'unidad',
  pack: 'pack',
  lote: 'lote',
  prot: 'protector',
  hidrat: 'hidratante',
  maq: 'maquillaje',
  lab: 'labios',
  corp: 'corporal',
  capil: 'capilar',
};

export function stripDiacritics(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '');
}

export function normalizeSearchText(value: string | null | undefined): string {
  return stripDiacritics(String(value ?? ''))
    .toLowerCase()
    .replace(/[''`´]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeSearchText(value: string | null | undefined): string[] {
  const norm = normalizeSearchText(value);
  if (!norm) return [];
  return norm.split(' ').filter((token) => token.length > 0);
}

export function singularizeToken(token: string): string {
  const t = token.trim();
  if (t.length <= 3) return t;
  if (t.endsWith('ces') && t.length > 4) return `${t.slice(0, -3)}z`;
  if (t.endsWith('es') && t.length > 4 && !t.endsWith('ses')) return t.slice(0, -2);
  if (t.endsWith('s') && !t.endsWith('ss') && t.length > 3) return t.slice(0, -1);
  return t;
}

export function expandAbbreviation(token: string): string {
  return ABBREVIATIONS[token] ?? token;
}

export function canonicalToken(token: string): string {
  return singularizeToken(expandAbbreviation(normalizeSearchText(token)));
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i += 1) {
    let last = i;
    prev[0] = i + 1;
    for (let j = 0; j < b.length; j += 1) {
      const next = a[i] === b[j] ? last : Math.min(last, prev[j], prev[j + 1]) + 1;
      last = prev[j + 1];
      prev[j + 1] = next;
    }
  }
  return prev[b.length];
}

export function tokensCloseEnough(queryToken: string, fieldToken: string): boolean {
  if (!queryToken || !fieldToken) return false;
  if (fieldToken === queryToken) return true;
  // Prefijo: el término del producto empieza por lo escrito. No al revés:
  // «anticelu» no debe coincidir con «anti», ni «profilactico» con «prof».
  if (fieldToken.startsWith(queryToken) && queryToken.length >= 3) return true;
  const q = canonicalToken(queryToken);
  const f = canonicalToken(fieldToken);
  if (q === f) return true;
  if (f.startsWith(q) && q.length >= 3) return true;
  if (
    q.length >= 6 &&
    f.length >= 6 &&
    q.slice(0, 3) === f.slice(0, 3) &&
    levenshtein(q, f) <= 1
  ) {
    return true;
  }
  if (
    q.length >= 8 &&
    f.length >= 8 &&
    q.slice(0, 3) === f.slice(0, 3) &&
    levenshtein(q, f) <= 2
  ) {
    return true;
  }
  return false;
}

export function haystackHasTerm(haystack: string, term: string): boolean {
  const h = ` ${normalizeSearchText(haystack)} `;
  const n = normalizeSearchText(term);
  if (!n) return false;
  return h.includes(` ${n} `);
}

export function looksLikeProductCode(query: string): boolean {
  const compact = String(query ?? '').replace(/[\s-]/g, '');
  return /^\d{6,14}$/.test(compact) || /^[a-z]{0,4}\d{4,}$/i.test(compact);
}
