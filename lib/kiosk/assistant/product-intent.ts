/**
 * Detección de intención de producto y extracción de consultas seguras.
 * El motor compartido interpreta sinónimos, orden y lenguaje natural.
 */

import { parseSearchQuery } from '../../search/parse-query.ts';

const PRODUCT_NOUN_RE =
  /\b(producto|productos|crema|champ[uú]|protector|solar|hidratante|higiene|bucal|pasta|cepillo|derm|piel|cabello|pelo|niñ[oa]s?|infantil|vitamina|complemento|parafarmacia|fps|serum|sérum|gel|loción|locion|desodorante|pañal|panales|agua|micelar|acondicionador|preservativo|preservativos|condon|condón|condones|profilactico|profiláctico|pintalabios|pintauñas|pintunas|esmalte|rimel|rímel|maquillaje|dentifrico|dentífrico|colutorio|lentillas|pomada|maquillaje)\b/i;

const BRAND_RE =
  /\b(vichy|aven[eè]|isdin|roche(?:\s*-?\s*posay)?|cerave|bioderma|eucerin|nuxe|mustela|klorane|ducray|la\s*roche)\b/i;

const SEEK_VERB_RE =
  /\b(busco|buscar|necesito|quiero|recomend|suger|ten[eé]is|tienen|tienes|hay|venden|vend[eé]is|mu[eé]strame|muestrame|mostrar|ense[nñ]a)\b/i;

const NON_PRODUCT_TOKENS = new Set(
  [
    'horario', 'horarios', 'hora', 'horas', 'domingo', 'domingos', 'lunes', 'martes',
    'miercoles', 'jueves', 'viernes', 'sabado', 'pedido', 'pedidos', 'servicio',
    'servicios', 'direccion', 'telefono', 'farmacia', 'consulta', 'consultar',
    'farmaceutico', 'farmaceutica', 'mostrador', 'farmafacil', 'funciona', 'casa',
    'donde', 'estamos', 'promocion', 'promociones', 'activa', 'activas', 'estado',
    'catalogo', 'encontrar', 'puedo', 'puedes', 'vuestro', 'vuestra', 'abierto',
    'abierta', 'cerrado', 'cerrados', 'hoy', 'manana', 'abrir', 'abre', 'cierran',
    'cierra', 'cuenta', 'acceso', 'todos', 'todas',
  ].map((w) => w.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase())
);

const STOPWORDS = new Set(
  [
    'a', 'al', 'de', 'del', 'la', 'las', 'el', 'los', 'un', 'una', 'unos', 'unas',
    'y', 'o', 'u', 'en', 'con', 'para', 'por', 'que', 'qué', 'como', 'cómo', 'me',
    'mi', 'mis', 'se', 'su', 'sus', 'es', 'son', 'hay', 'busco', 'buscar', 'necesito',
    'quiero', 'tenéis', 'teneis', 'tienen', 'podéis', 'podeis', 'recomendad',
    'recomienda', 'sugerid', 'algo', 'alguna', 'alguno', 'sobre', 'tipo', 'tipos',
  ].map((w) => w.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase())
);

const QUERY_HINTS: Array<{ match: RegExp; queries: string[] }> = [
  { match: /crema.*hidrat|hidrat.*piel|piel\s+seca/i, queries: ['crema hidratante'] },
  { match: /protector\s+solar|solar\s+infantil|fps/i, queries: ['protector solar'] },
  { match: /champ[uú].*gras|cabello\s+gras/i, queries: ['champu'] },
  { match: /higiene\s+bucal|pasta\s+dental|cepillo|bucal/i, queries: ['pasta dental'] },
  { match: /vitamina|complemento/i, queries: ['vitamina'] },
  { match: /preservativ|condon|profilact/i, queries: ['preservativos'] },
  { match: /pintauñas|pintunas|esmalte/i, queries: ['pintauñas'] },
  { match: /pintalabios|barra de labios/i, queries: ['pintalabios'] },
];

function namedCatalogTokens(text: string): string[] {
  return tokenizeForSearch(text).filter(
    (token) =>
      token.length >= 4 &&
      !STOPWORDS.has(token) &&
      !NON_PRODUCT_TOKENS.has(token)
  );
}

export function isAffirmativeFollowUp(text: string): boolean {
  const t = String(text ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim();
  return /^(si|sí|vale|ok|de acuerdo|esa|esa misma|la primera|quiero esa|me la quedo|añadela|anadela)$/i.test(
    t
  );
}

export function extractPriceFilter(text: string): {
  maxPrice?: number;
  minPrice?: number;
} {
  const raw = String(text ?? '').toLowerCase().replace(',', '.');
  const max = raw.match(
    /(?:menos de|hasta|maximo|máximo|por debajo de)\s*(\d+(?:\.\d+)?)\s*€?/
  );
  const min = raw.match(/(?:mas de|más de|desde|minimo|mínimo)\s*(\d+(?:\.\d+)?)\s*€?/);
  return {
    maxPrice: max ? Number(max[1]) : undefined,
    minPrice: min ? Number(min[1]) : undefined,
  };
}

export function isProductSeekingMessage(text: string): boolean {
  const t = String(text ?? '').trim();
  if (!t) return false;
  const parsed = parseSearchQuery(t);
  if (parsed.clinical) return false;
  if (QUERY_HINTS.some((h) => h.match.test(t))) return true;
  if (BRAND_RE.test(t)) return true;
  if (PRODUCT_NOUN_RE.test(t)) return true;
  if (SEEK_VERB_RE.test(t) && namedCatalogTokens(t).length >= 1) return true;
  if (extractPriceFilter(t).maxPrice != null || extractPriceFilter(t).minPrice != null) {
    return true;
  }
  return false;
}

export function extractCatalogSearchQueries(text: string): string[] {
  const raw = String(text ?? '').trim();
  if (!raw) return [];

  const out: string[] = [];
  const seen = new Set<string>();

  function push(q: string) {
    const cleaned = sanitizeSearchLiteral(q);
    if (!cleaned) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(cleaned);
  }

  const parsed = parseSearchQuery(raw);
  if (parsed.normalized) push(parsed.normalized);
  push(raw);

  for (const hint of QUERY_HINTS) {
    if (hint.match.test(raw)) {
      for (const q of hint.queries) push(q);
    }
  }

  const brand = raw.match(BRAND_RE);
  if (brand?.[0]) push(brand[0]);

  return out.slice(0, 3);
}

export function sanitizeSearchLiteral(raw: string): string {
  let s = String(raw ?? '')
    .replace(/[%_\\]/g, ' ')
    .replace(/[^\p{L}\p{N}\s\-./]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length > 120) s = s.slice(0, 120).trim();
  if (s.length < 2) return '';
  return s;
}

function tokenizeForSearch(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}
