import {
  canonicalToken,
  looksLikeProductCode,
  normalizeSearchText,
  tokenizeSearchText,
  tokensCloseEnough,
} from './normalize.ts';
import { parseSearchQuery, type ParsedSearchQuery } from './parse-query.ts';
import {
  DEFAULT_SEARCH_DICTIONARY,
  type LoadedSearchDictionary,
} from './dictionary.ts';

export type SearchableProduct = {
  id: string;
  name: string;
  brand?: string | null;
  laboratory?: string | null;
  category?: string | null;
  subcategory?: string | null;
  description?: string | null;
  nationalCode?: string | null;
  ean?: string | null;
  sku?: string | null;
  sourceFamily?: string | null;
  sourceSubfamily?: string | null;
  tags?: string[] | null;
};

export type SearchHit<T extends SearchableProduct> = {
  item: T;
  score: number;
};

function productHaystack(product: SearchableProduct): string {
  return normalizeSearchText(
    [
      product.name,
      product.brand,
      product.laboratory,
      product.category,
      product.subcategory,
      product.description,
      product.nationalCode,
      product.ean,
      product.sku,
      product.sourceFamily,
      product.sourceSubfamily,
      ...(product.tags ?? []),
    ]
      .filter(Boolean)
      .join(' ')
  );
}

function fieldTokens(product: SearchableProduct): string[] {
  return tokenizeSearchText(productHaystack(product)).map(canonicalToken);
}

function tokenMatchesProduct(
  variants: string[],
  haystack: string,
  tokens: string[],
  codes: string[]
): boolean {
  for (const variant of variants) {
    const n = normalizeSearchText(variant);
    if (!n) continue;
    if (haystack.includes(n)) return true;
    const compact = n.replace(/\s+/g, '');
    if (codes.some((code) => code.includes(compact) || compact.includes(code))) {
      return true;
    }
    const variantTokens = tokenizeSearchText(n);
    if (
      variantTokens.every((vt) =>
        tokens.some((ft) => tokensCloseEnough(vt, ft))
      )
    ) {
      return true;
    }
  }
  return false;
}

function clauseMatches(
  clauseTokens: string[][],
  haystack: string,
  tokens: string[],
  codes: string[]
): boolean {
  if (clauseTokens.length === 0) return false;
  return clauseTokens.every((variants) =>
    tokenMatchesProduct(variants, haystack, tokens, codes)
  );
}

export function scoreProductMatch(
  product: SearchableProduct,
  parsed: ParsedSearchQuery
): number {
  if (!parsed.normalized) return 1;
  const haystack = productHaystack(product);
  const tokens = fieldTokens(product);
  const codes = [product.ean, product.sku, product.nationalCode]
    .map((v) => normalizeSearchText(v).replace(/\s+/g, ''))
    .filter(Boolean);

  if (parsed.codeQuery) {
    const q = parsed.normalized.replace(/\s+/g, '');
    if (codes.some((code) => code === q || code.startsWith(q))) return 1000;
  }

  const matched = parsed.clauses.some((clause) =>
    clauseMatches(clause.expanded, haystack, tokens, codes)
  );
  if (!matched) return 0;

  let score = 10;
  const name = normalizeSearchText(product.name);
  const brand = normalizeSearchText(product.brand);
  if (name === parsed.normalized) score += 200;
  if (name.startsWith(parsed.normalized)) score += 80;
  if (name.includes(parsed.normalized)) score += 40;
  if (brand && parsed.normalized.includes(brand)) score += 25;
  if (parsed.clauses.some((c) => c.tokens.every((t) => name.includes(t)))) score += 15;
  return score;
}

export function searchProducts<T extends SearchableProduct>(
  products: readonly T[],
  query: string,
  dictionary: LoadedSearchDictionary = DEFAULT_SEARCH_DICTIONARY
): SearchHit<T>[] {
  const parsed = parseSearchQuery(query, dictionary);
  if (!parsed.normalized) {
    return products.map((item) => ({ item, score: 1 }));
  }
  return products
    .map((item) => ({ item, score: scoreProductMatch(item, parsed) }))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name, 'es'));
}

export function relatedFallbackProducts<T extends SearchableProduct>(
  products: readonly T[],
  query: string,
  dictionary: LoadedSearchDictionary = DEFAULT_SEARCH_DICTIONARY
): SearchHit<T>[] {
  const parsed = parseSearchQuery(query, dictionary);
  const relatedQueries = new Set<string>();
  for (const clause of parsed.clauses) {
    for (const token of clause.tokens) {
      const rel = dictionary.related.get(token);
      if (rel) {
        Array.from(rel).forEach((item) => relatedQueries.add(item));
      }
    }
  }
  if (relatedQueries.size === 0) return [];
  const hits = new Map<string, SearchHit<T>>();
  Array.from(relatedQueries).forEach((related) => {
    for (const hit of searchProducts(products, related, dictionary)) {
      const prev = hits.get(hit.item.id);
      if (!prev || hit.score > prev.score) hits.set(hit.item.id, hit);
    }
  });
  return Array.from(hits.values()).sort(
    (a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name, 'es')
  );
}

export function productMatchesQuery(
  product: SearchableProduct,
  query: string,
  dictionary?: LoadedSearchDictionary
): boolean {
  return scoreProductMatch(product, parseSearchQuery(query, dictionary)) > 0;
}

export { looksLikeProductCode };
