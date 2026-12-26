/**
 * Ficha inteligente de producto.
 * Separa bloques, normaliza presentación y no inventa datos ausentes.
 */

import { foldTaxonomy } from './master-taxonomy.ts';
import { normalizePresentationFormat } from './presentation-format.ts';
import { parsePresentationParts, type PresentationParts } from './presentation-parts.ts';
import { splitTagList } from './search-lexicon.ts';
import { TAXONOMY_NEEDS } from './taxonomy-complete.ts';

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
    parts: PresentationParts;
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
  const parts = parsePresentationParts([name, presentation].filter(Boolean).join(' '));
  if (parts.ambiguous.length) {
    warnings.push(`El nombre y la presentación dan valores distintos de ${parts.ambiguous.join(' y ')}. Revisar.`);
  }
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
      parts,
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

/** Necesidades cuyo nombre aparece en la finalidad documentada. No se deducen de otros datos. */
export function documentedNeeds(purpose: string | null | undefined): string[] {
  const words = new Set(foldTaxonomy(purpose ?? '').split(' '));
  return TAXONOMY_NEEDS
    .filter((need) => foldTaxonomy(need.name).split(' ').filter((word) => word.length > 2).every((word) => words.has(word)))
    .map((need) => need.name);
}

export type RowHistoryEvent = {
  at: string;
  kind: 'change' | 'extraction' | 'classification' | 'incorporation' | 'enrichment' | 'reference';
  field: string | null;
  before: string | null;
  after: string | null;
  source: string | null;
  reason: string | null;
  author: string | null;
};

const FIELD_LABELS: Record<string, string> = {
  name: 'Nombre', brand: 'Marca', laboratory: 'Laboratorio', format: 'Presentación', category: 'Categoría',
  subcategory: 'Subcategoría', family: 'Tipo de producto', description: 'Características', purposeHint: 'Para qué sirve',
  usageHint: 'Modo de empleo', ingredients: 'Ingredientes', synonyms: 'Sinónimos', keywords: 'Términos de búsqueda',
  recommendedPrice: 'Precio recomendado', supplierRef: 'Referencia del proveedor', cn: 'CN', ean: 'EAN',
};

export function describeHistory(events: RowHistoryEvent[]): Array<{ at: string; action: string; author: string }> {
  const quoted = (value: string | null) => (clean(value) ? `«${clean(value)}»` : 'vacío');
  return events.map((event) => {
    const field = FIELD_LABELS[event.field ?? ''] ?? event.field ?? '';
    const detail = [event.source ? `Fuente: ${event.source}` : null, event.reason].filter(Boolean).join('. ');
    const base = event.kind === 'change' || event.kind === 'reference'
      ? `${field}: ${quoted(event.before)} → ${quoted(event.after)}`
      : event.kind === 'classification'
        ? `Clasificación: ${quoted(event.before)} → ${quoted(event.after)}`
        : event.kind === 'extraction'
          ? `Lectura del documento (${event.after ?? 0} datos)`
          : event.kind === 'incorporation' ? 'Incorporación al Maestro interno' : 'Enriquecimiento de la referencia';
    return { at: event.at, action: detail ? `${base}. ${detail}` : base, author: event.author ?? 'Proceso de importación' };
  });
}

export function sheetFromReviewRow(
  payload: Record<string, unknown>,
  context: { images: string[]; locator: string | null; textRights: string | null; imageRights: string | null; history?: RowHistoryEvent[] }
): ProductSheet {
  const value = (key: string) => (payload[key] == null ? null : String(payload[key]));
  const list = (key: string) => splitTagList(value(key));
  return buildProductSheet({
    name: value('name'), brand: value('brand'), laboratory: value('laboratory'), cn: value('cn'), ean: value('ean'),
    format: value('format'), category: value('category'), subcategory: value('subcategory'), productType: value('family'),
    characteristics: value('description'), purpose: value('purposeHint'), usage: value('usageHint'),
    ingredients: value('ingredients'), needs: documentedNeeds(value('purposeHint')),
    synonyms: list('synonyms'), searchTerms: list('keywords'),
    images: context.images, provenance: context.locator, textRights: context.textRights, imageRights: context.imageRights,
    history: describeHistory(context.history ?? []),
  });
}
