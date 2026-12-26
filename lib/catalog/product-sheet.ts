/**
 * Ficha inteligente de producto.
 * Separa bloques, normaliza presentación y no inventa datos ausentes.
 */

import { normalizePresentationFormat } from './presentation-format.ts';

export type ProductSheetInput = {
  name?: string | null;
  brand?: string | null;
  laboratory?: string | null;
  cn?: string | null;
  ean?: string | null;
  format?: string | null;
  category?: string | null;
  subcategory?: string | null;
  productType?: string | null;
  characteristics?: string | null;
  purpose?: string | null;
  usage?: string | null;
  ingredients?: string | null;
  needs?: string[] | null;
  synonyms?: string[] | null;
  searchTerms?: string[] | null;
  images?: string[] | null;
  provenance?: string | null;
  textRights?: string | null;
  imageRights?: string | null;
  history?: Array<{ at: string; action: string; author: string }> | null;
};

export type ProductSheet = {
  identification: {
    name: string | null;
    brand: string | null;
    laboratory: string | null;
    cn: string | null;
    ean: string | null;
    presentation: string | null;
  };
  classification: {
    category: string | null;
    subcategory: string | null;
    productType: string | null;
  };
  characteristics: string | null;
  purpose: string | null;
  usage: string | null;
  ingredients: string | null;
  needs: string[];
  synonyms: string[];
  searchTerms: string[];
  images: string[];
  provenance: string | null;
  rights: { texts: string | null; images: string | null };
  history: Array<{ at: string; action: string; author: string }>;
  warnings: string[];
};

function clean(value: string | null | undefined): string | null {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text || null;
}

function uniqueFolded(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const cleanValue = clean(value);
    if (!cleanValue) continue;
    const key = cleanValue.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleanValue);
  }
  return result;
}

export function presentationAlreadyInName(name: string | null, presentation: string | null): boolean {
  if (!name || !presentation) return false;
  const fold = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, '');
  return fold(name).includes(fold(presentation));
}

export function buildProductSheet(input: ProductSheetInput): ProductSheet {
  const name = clean(input.name);
  const presentation = normalizePresentationFormat(input.format) ?? clean(input.format);
  const synonyms = uniqueFolded(input.synonyms ?? []);
  const searchTerms = uniqueFolded(input.searchTerms ?? []).filter((term) => {
    const key = term.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return !synonyms.some((synonym) => synonym.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() === key);
  });
  const warnings: string[] = [];
  if (presentationAlreadyInName(name, presentation)) {
    warnings.push('La presentación ya figura en el nombre. Conservar ambos campos sin duplicar el texto visible.');
  }
  if ((input.searchTerms ?? []).some((term) => (input.synonyms ?? []).includes(term))) {
    warnings.push('Había términos repetidos entre sinónimos y búsqueda. Se conservan solo en sinónimos.');
  }
  if (!clean(input.purpose)) warnings.push('Finalidad no documentada. No se inventa.');
  if (!clean(input.ingredients)) warnings.push('Ingredientes no documentados. No se inventan.');
  if (!clean(input.usage)) warnings.push('Modo de empleo no documentado. No se inventa.');

  return {
    identification: {
      name,
      brand: clean(input.brand),
      laboratory: clean(input.laboratory),
      cn: clean(input.cn),
      ean: clean(input.ean),
      presentation,
    },
    classification: {
      category: clean(input.category),
      subcategory: clean(input.subcategory),
      productType: clean(input.productType),
    },
    characteristics: clean(input.characteristics),
    purpose: clean(input.purpose),
    usage: clean(input.usage),
    ingredients: clean(input.ingredients),
    needs: uniqueFolded(input.needs ?? []),
    synonyms,
    searchTerms,
    images: uniqueFolded(input.images ?? []),
    provenance: clean(input.provenance),
    rights: { texts: clean(input.textRights), images: clean(input.imageRights) },
    history: input.history ?? [],
    warnings,
  };
}
