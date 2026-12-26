/**
 * Separa sinónimos reales, términos comerciales, expresiones de cliente,
 * necesidades documentadas, marca, ingredientes y presentación.
 */

import { foldTaxonomy } from './master-taxonomy.ts';
import { classifyProductSemantics, type SemanticProductInput } from './semantic-classify.ts';

export type SearchLexicon = {
  synonyms: string[];
  commercialTerms: string[];
  customerExpressions: string[];
  relatedNeeds: string[];
  brand: string | null;
  ingredients: string[];
  presentation: string | null;
  searchTerms: string[];
};

const STOP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'y', 'en', 'con', 'para', 'un', 'una', 'the', 'and']);
const FORMAT_TOKEN = /^(?:\d+(?:[.,]\d+)?)(?:ml|l|g|gr|kg|mg|caps|cps|uds|ud|u|cm|mm)$/i;
const WEAK_TOKEN = /^(agua|crema|gel|serum|solar|facial|corporal|intense|supreme|control|nutrition|pure|skin|cell|hair|dia|noche)$/i;

type FamilyLexicon = {
  match: RegExp;
  synonyms: string[];
  searchTerms: string[];
};

const FAMILY_LEXICON: FamilyLexicon[] = [
  {
    match: /\bagua micelar\b|\bsolucion micelar\b|\bmicellar\b/,
    synonyms: ['agua de limpieza micelar', 'solución micelar limpiadora'],
    searchTerms: ['limpieza facial', 'limpiador facial', 'limpiar la cara', 'limpiar el rostro', 'limpieza de ojos y labios'],
  },
  {
    match: /\bchampu\b|\bshampoo\b/,
    synonyms: ['champú', 'shampoo'],
    searchTerms: ['lavar el pelo', 'cuidado del cabello', 'champú'],
  },
  {
    match: /\bprotector solar\b|\bfotoprotector\b|\bsun protector\b|\bspf\b/,
    synonyms: ['fotoprotector', 'crema solar', 'protector solar'],
    searchTerms: ['protección solar', 'proteccion solar facial', 'crema con spf'],
  },
  {
    match: /\bcrema de manos\b|\bhand cream\b/,
    synonyms: ['crema para las manos', 'cuidado de manos'],
    searchTerms: ['manos secas', 'hidratar las manos'],
  },
  {
    match: /\bcrema de noche\b|\bnight cream\b/,
    synonyms: ['crema nocturna', 'hidratante de noche'],
    searchTerms: ['hidratación facial', 'cuidado facial nocturno'],
  },
  {
    match: /\bgel limpiador\b|\bcleansing gel\b|\blimpiador facial\b/,
    synonyms: ['gel de limpieza facial', 'limpiador facial'],
    searchTerms: ['limpieza facial', 'limpiar la cara'],
  },
  {
    match: /\b(serum facial|serum delicate|concentrado facial|hialuronico)\b/,
    synonyms: ['sérum facial', 'concentrado facial'],
    searchTerms: ['tratamiento facial', 'cuidado del rostro'],
  },
  {
    match: /\b(cabello|capilar|hair)\b/,
    synonyms: ['tratamiento capilar', 'loción capilar'],
    searchTerms: ['cuidado del cabello', 'caída del cabello'],
  },
  {
    match: /\b(balsamo corporal|body balm|hidratante corporal)\b/,
    synonyms: ['bálsamo corporal', 'hidratante corporal'],
    searchTerms: ['piel seca', 'hidratación corporal'],
  },
];

function unique(values: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const text = String(value ?? '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const key = foldTaxonomy(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

function isWeakTerm(term: string, name: string, brand?: string | null, format?: string | null): boolean {
  const folded = foldTaxonomy(term);
  if (!folded) return true;
  if (folded === foldTaxonomy(name)) return true;
  if (brand && folded === foldTaxonomy(brand)) return true;
  if (format && folded === foldTaxonomy(format)) return true;
  if (FORMAT_TOKEN.test(folded.replace(/\s+/g, ''))) return true;
  const tokens = folded.split(' ').filter((token) => token && !STOP.has(token));
  if (tokens.length === 1 && (tokens[0].length < 5 || WEAK_TOKEN.test(tokens[0]) || FORMAT_TOKEN.test(tokens[0]))) return true;
  if (tokens.every((token) => FORMAT_TOKEN.test(token) || STOP.has(token))) return true;
  return false;
}

/** Una coma entre dos cifras es decimal: «Voltadol 11,6 mg/g» es un solo término. */
const TAG_SEPARATOR = /[;|\n]|(?<!\d),|,(?!\d)/;

export function splitTagList(value: string | null | undefined): string[] {
  return unique(String(value ?? '').split(TAG_SEPARATOR).map((item) => item.trim()));
}

export function joinTagList(values: string[]): string {
  return unique(values).join(', ');
}

export function buildSearchLexicon(input: SemanticProductInput & { ingredients?: string | null }): SearchLexicon {
  const classified = classifyProductSemantics(input);
  const identity = foldTaxonomy([input.name, input.description, input.purpose, classified.family].filter(Boolean).join(' '));
  const familyKey = foldTaxonomy([classified.family, classified.subcategory, input.name].filter(Boolean).join(' '));
  const oral = classified.category === 'Vitaminas y complementos';
  const familyHit = oral
    ? { match: /.*/, synonyms: ['complemento alimenticio', 'complemento nutricional'], searchTerms: ['complemento', 'capsulas', 'uso oral'] }
    : FAMILY_LEXICON.find((item) => item.match.test(familyKey) || item.match.test(foldTaxonomy(input.name ?? '')));
  const synonyms = unique([
    ...(familyHit?.synonyms ?? []),
    classified.family && classified.family !== input.name ? classified.family : null,
  ]).filter((term) => !isWeakTerm(term, input.name ?? '', input.brand, input.format));

  const commercialTerms = unique([
    input.range,
    classified.family,
  ]).filter((term) => !isWeakTerm(term, input.name ?? '', input.brand, input.format));

  const relatedNeeds = unique([
    classified.subcategory,
    input.purpose && !/segun|etiqueta|envase/i.test(input.purpose) ? input.purpose : null,
  ]).filter((term) => foldTaxonomy(term).split(' ').length >= 2);

  const customerExpressions = unique(familyHit?.searchTerms ?? relatedNeeds);
  const ingredients = splitTagList(input.ingredients).filter((term) => !isWeakTerm(term, input.name ?? '', input.brand, input.format));
  const searchTerms = unique([
    ...customerExpressions,
    ...commercialTerms,
    classified.category,
    classified.subcategory,
  ]).filter((term) => !isWeakTerm(term, input.name ?? '', input.brand, input.format));

  return {
    synonyms,
    commercialTerms,
    customerExpressions,
    relatedNeeds,
    brand: input.brand?.trim() || null,
    ingredients,
    presentation: input.format?.trim() || null,
    searchTerms,
  };
}

export function generateSearchSynonyms(input: { name: string; brand?: string | null; format?: string | null; description?: string | null }): string[] {
  return buildSearchLexicon(input).synonyms;
}

export function generateSearchTerms(input: SemanticProductInput): string[] {
  return buildSearchLexicon(input).searchTerms;
}

export function sanitizeLexiconList(values: string[], name: string, brand?: string | null, format?: string | null): string[] {
  return unique(values).filter((term) => !isWeakTerm(term, name, brand, format));
}
