import { canonicalToken, looksLikeProductCode, normalizeSearchText, tokenizeSearchText } from './normalize.ts';
import {
  DEFAULT_SEARCH_DICTIONARY,
  type LoadedSearchDictionary,
} from './dictionary.ts';

const STOPWORDS = new Set(
  [
    'a', 'al', 'de', 'del', 'la', 'las', 'el', 'los', 'un', 'una', 'unos', 'unas',
    'y', 'en', 'con', 'para', 'por', 'que', 'me', 'mi', 'mis', 'se', 'su', 'sus',
    'es', 'son', 'hay', 'busco', 'buscar', 'necesito', 'quiero', 'teneis', 'tienen',
    'algo', 'alguna', 'alguno', 'sobre', 'tipo', 'producto', 'productos', 'favor',
    'hola', 'quisiera', 'ver', 'mostrar', 'muestrame', 'dame',
  ]
);

const CLINICAL_RE =
  /\b(dolor|fiebre|sintoma|sintomas|diagnost|infeccion|infección|receta|medicamento|antibiotico|ibuprofeno|paracetamol|tos|mareo|alergia|embarazo)\b/i;

export type ParsedSearchClause = {
  tokens: string[];
  expanded: string[][];
};

export type ParsedSearchQuery = {
  raw: string;
  normalized: string;
  clinical: boolean;
  codeQuery: boolean;
  clauses: ParsedSearchClause[];
};

function expandExactTerm(term: string, dictionary: LoadedSearchDictionary): string[] {
  const n = normalizeSearchText(term);
  const set = new Set<string>([n, canonicalToken(n)]);
  const hits = dictionary.exact.get(n) ?? dictionary.exact.get(n.replace(/\s+/g, ''));
  if (hits) {
    Array.from(hits).forEach((item) => set.add(item));
  }
  return Array.from(set).filter(Boolean);
}

function rewriteNaturalQuery(normalized: string): string {
  let q = normalized;
  q = q.replace(/\bproducto para el pelo\b/g, 'cabello');
  q = q.replace(/\bpara el pelo\b/g, 'cabello');
  q = q.replace(/\balgo para los dientes\b/g, 'bucodental');
  q = q.replace(/\bpara los dientes\b/g, 'bucodental');
  q = q.replace(/\bliquido para lentillas\b/g, 'solucion lentillas');
  q = q.replace(/\bcrema de vichy o avene\b/g, 'crema vichy o crema avene');
  q = q.replace(/\bcrema vichy o avene\b/g, 'crema vichy o crema avene');
  q = q.replace(/\blimpiarme la cara\b/g, 'limpieza facial');
  q = q.replace(/\blimpiar la cara\b/g, 'limpieza facial');
  q = q.replace(/\bprotector solar facial\b/g, 'protector solar facial');
  q = q.replace(/\bchampu para cabello graso\b/g, 'champu cabello graso');
  q = q.replace(/\bcomplemento para el cabello\b/g, 'complemento cabello');
  q = q.replace(/\bcrema de noche\b/g, 'crema de noche');
  return q;
}

export function parseSearchQuery(
  raw: string,
  dictionary: LoadedSearchDictionary = DEFAULT_SEARCH_DICTIONARY
): ParsedSearchQuery {
  const normalized = rewriteNaturalQuery(normalizeSearchText(raw));
  const clinical = CLINICAL_RE.test(raw) && !/\b(crema|champu|gel|pasta|preservativo|pintalabios)\b/.test(normalized);
  const codeQuery = looksLikeProductCode(raw);
  if (!normalized) {
    return { raw, normalized, clinical, codeQuery, clauses: [] };
  }

  const parts = normalized.split(/\s+o\s+/).map((part) => part.trim()).filter(Boolean);
  const clauses: ParsedSearchClause[] = [];
  let inheritedPrefix: string[] = [];

  for (const part of parts) {
    const tokens = tokenizeSearchText(part).filter((token) => !STOPWORDS.has(token));
    let useful = tokens.length > 0 ? tokens : tokenizeSearchText(part);
    if (inheritedPrefix.length > 0 && useful.length === 1) {
      useful = [...inheritedPrefix, useful[0]];
    }
    if (useful.length >= 2) {
      inheritedPrefix = useful.slice(0, -1);
    }
    const expanded = useful.map((token) => expandExactTerm(token, dictionary));
    clauses.push({ tokens: useful, expanded });

    // Frases del diccionario, p. ej. "pasta de dientes", sin perder el AND por palabras
    // ("gel baño" debe encontrar "gel de baño").
    const compoundHits = dictionary.exact.get(part);
    if (compoundHits) {
      clauses.push({
        tokens: [part],
        expanded: [Array.from(compoundHits)],
      });
    }
  }

  return { raw, normalized, clinical, codeQuery, clauses };
}
