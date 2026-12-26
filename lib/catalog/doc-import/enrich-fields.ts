import { normalizePresentationFormat } from '../presentation-format.ts';
import { buildSearchLexicon, joinTagList } from '../search-lexicon.ts';
import { classifyProductSemantics } from '../semantic-classify.ts';
import { fact, fieldValue } from './fields.ts';
import type { ExtractedPresentation, FieldFact } from './types.ts';

const USAGE_LINE = /(?:modo de empleo|c[oó]mo se utiliza|instrucciones de uso|uso)\s*[:.-]\s*([^\n.]{8,})/i;
const USAGE_VERB = /(?:^|[^\p{L}])(?:aplicar|utilice|utilizar|usar|tomar|administrar|extender|masajear|distribuir|disolver|uso oral seg[uú]n|uso diario en)(?!\p{L})/iu;
// Una advertencia nunca se recorta: sin su principio puede decir lo contrario.
const CAUTION = /(?:^|[^\p{L}])(?:no|evitar|evite|consult\p{L}*|precauci[oó]n|advertencia|contraindicad\p{L}*|embaraz\p{L}*|lactancia)(?!\p{L})/iu;
const PURPOSE_LINE = /(?:para qu[eé] sirve|indicado para|uso previsto)\s*[:.-]\s*([^\n.]{8,180})/i;
const PURPOSE_PARA = /\bpara\s+((?:el |la |los |las )?[^.!?]{8,120})/i;
const INGREDIENTS_LINE = /(?:ingredientes(?: destacados)?|composici[oó]n|contiene)\s*[:.-]\s*([^\n.]{4,180})/i;
const INGREDIENTS_CON = /(?:^|\s)(\S+)\s+con\s+([a-záéíóúñ0-9 ,y/-]{3,140})/giu;
// «piel con falta de luminosidad» describe a la persona. «Extender con un masaje» es una instrucción.
const NOT_INGREDIENT_OWNER = /^(piel|pieles|cabello|cabellos|cuero|persona|personas|zonas?|u[ñn]as)$/iu;
const NOT_INGREDIENT = /^(?:el|la|los|las|un|una|unos|unas|suavidad|cuidado|agua|tendencia|falta|exceso|uso)(?!\p{L})/iu;
const INSTRUCTION = /^\p{L}+(?:ar|er|ir)(?:se)?(?!\p{L})/iu;

export type EnrichmentMode = 'conventional' | 'ai' | 'incomplete';

const AUTOMATIC_FIELDS = new Set(['category', 'subcategory', 'synonyms', 'keywords', 'purposeHint', 'usageHint', 'ingredients', 'nameNormalized']);
const SUPPLIER_FIELDS = new Set(['cn', 'ean', 'nameOriginal', 'brand', 'laboratory', 'descriptionFull', 'descriptionShort', 'supplierRef', 'recommendedPrice']);

export function enrichPresentation(presentation: ExtractedPresentation, mode: EnrichmentMode = 'conventional'): ExtractedPresentation {
  const fields = [...presentation.fields];
  const locator = presentation.locator;
  const name = fieldValue(fields, 'nameOriginal') ?? fieldValue(fields, 'nameNormalized');
  const brand = fieldValue(fields, 'brand');
  const format = fieldValue(fields, 'format');
  const description = fieldValue(fields, 'descriptionFull') ?? fieldValue(fields, 'descriptionShort');
  const purpose = fieldValue(fields, 'purposeHint');
  const sourceText = [name, brand, format, description].filter(Boolean).join('. ');

  if (name && !fieldValue(fields, 'nameNormalized')) {
    fields.push(fact('nameNormalized', name, name.replace(/\s+/g, ' ').trim(), 'deterministic', 'normalized', 0.86, locator));
  }

  const normalizedFormat = normalizePresentationFormat(format);
  if (format && normalizedFormat && normalizedFormat !== format && canReviseField(fields, 'format', mode)) {
    replaceField(fields, fact('format', format, normalizedFormat, 'deterministic', 'normalized', 0.9, locator));
  }

  if (description && shouldFill(fields, 'usageHint', mode)) {
    const usage = extractUsage(description);
    if (usage) replaceField(fields, fact('usageHint', description, usage, 'deterministic', 'normalized', 0.78, locator));
  }

  if (description && shouldFill(fields, 'purposeHint', mode)) {
    const extracted = extractPurpose(description);
    if (extracted) replaceField(fields, fact('purposeHint', description, extracted, 'deterministic', 'normalized', 0.74, locator));
  }

  if (description && shouldFill(fields, 'ingredients', mode)) {
    const ingredients = extractIngredients(description);
    if (ingredients) replaceField(fields, fact('ingredients', description, ingredients, 'deterministic', 'normalized', 0.72, locator));
  }

  const classified = classifyProductSemantics({
    name,
    brand,
    format: fieldValue(fields, 'format') ?? format,
    description,
    purpose: fieldValue(fields, 'purposeHint') ?? purpose,
  });

  if (name) {
    const lexicon = buildSearchLexicon({
      name,
      brand,
      format: fieldValue(fields, 'format') ?? format,
      description,
      purpose: fieldValue(fields, 'purposeHint') ?? purpose,
      ingredients: fieldValue(fields, 'ingredients'),
    });
    if (lexicon.synonyms.length && shouldFill(fields, 'synonyms', mode)) {
      replaceField(fields, fact('synonyms', name, joinTagList(lexicon.synonyms), 'deterministic', 'normalized', 0.84, locator));
    }
    if (lexicon.searchTerms.length && shouldFill(fields, 'keywords', mode)) {
      replaceField(fields, fact('keywords', name, joinTagList(lexicon.searchTerms), 'deterministic', 'normalized', 0.82, locator));
    }
  }

  if (classified.category && shouldFill(fields, 'category', mode)) {
    replaceField(fields, fact('category', sourceText, classified.category, 'deterministic', 'normalized', classified.confidence, locator));
  }
  if (classified.subcategory && shouldFill(fields, 'subcategory', mode)) {
    replaceField(fields, fact('subcategory', sourceText, classified.subcategory, 'deterministic', 'normalized', classified.confidence, locator));
  }

  return { ...presentation, fields };
}

function splitSentences(value: string): string[] {
  return value.split(/(?<=[.!?])\s+|\n+/).map((sentence) => sentence.trim()).filter(Boolean);
}

export function extractUsage(description: string): string | null {
  const labeled = description.match(USAGE_LINE)?.[1]?.trim();
  if (labeled) return labeled;
  const sentences = splitSentences(description);
  return sentences.find((sentence) => USAGE_VERB.test(sentence) && !CAUTION.test(sentence)) ?? null;
}

export function extractPurpose(description: string): string | null {
  const labeled = description.match(PURPOSE_LINE)?.[1]?.trim();
  if (labeled) return labeled;
  for (const sentence of splitSentences(description)) {
    if (CAUTION.test(sentence)) continue;
    const para = sentence.match(PURPOSE_PARA)?.[1]?.trim();
    if (para) return para;
  }
  return null;
}

export function extractIngredients(description: string): string | null {
  const labeled = description.match(INGREDIENTS_LINE)?.[1]?.trim();
  if (labeled) return labeled;
  for (const sentence of splitSentences(description)) {
    if (CAUTION.test(sentence) || INSTRUCTION.test(sentence)) continue;
    for (const match of sentence.matchAll(INGREDIENTS_CON)) {
      if (NOT_INGREDIENT_OWNER.test(match[1])) continue;
      const value = match[2].split(/\s+para\s+/i)[0].trim();
      if (value.length < 3 || NOT_INGREDIENT.test(value)) continue;
      if (/uso|diario|envase|etiqueta/i.test(value) && !/,| y /.test(value)) continue;
      return value;
    }
  }
  return null;
}

export function payloadFromFields(fields: FieldFact[]) {
  const description = fieldValue(fields, 'descriptionFull') ?? fieldValue(fields, 'descriptionShort');
  const classified = classifyProductSemantics({
    name: fieldValue(fields, 'nameNormalized') ?? fieldValue(fields, 'nameOriginal'),
    brand: fieldValue(fields, 'brand'),
    format: fieldValue(fields, 'format'),
    description,
    purpose: fieldValue(fields, 'purposeHint'),
  });
  return {
    cn: fieldValue(fields, 'cn'),
    ean: fieldValue(fields, 'ean'),
    name: fieldValue(fields, 'nameNormalized') ?? fieldValue(fields, 'nameOriginal'),
    brand: fieldValue(fields, 'brand'),
    laboratory: fieldValue(fields, 'laboratory'),
    category: fieldValue(fields, 'category'),
    subcategory: fieldValue(fields, 'subcategory'),
    family: classified.family,
    categoryProposal: classified.categoryProposal ?? (fieldValue(fields, 'category') ? null : classified.category),
    subcategoryProposal: classified.subcategoryProposal ?? classified.subcategory,
    familyProposal: classified.familyProposal ?? classified.family,
    categoryOrigin: classified.origin,
    confidenceExplanation: classified.evidence,
    description,
    format: fieldValue(fields, 'format'),
    supplierRef: fieldValue(fields, 'supplierRef'),
    recommendedPrice: fieldValue(fields, 'recommendedPrice'),
    purposeHint: fieldValue(fields, 'purposeHint'),
    usageHint: fieldValue(fields, 'usageHint'),
    synonyms: fieldValue(fields, 'synonyms'),
    keywords: fieldValue(fields, 'keywords'),
    ingredients: fieldValue(fields, 'ingredients') ?? (description ? extractIngredients(description) : null),
    fieldSources: Object.fromEntries(fields.map((field) => [field.field, {
      source: field.origin,
      method: field.method,
      confidence: field.confidence,
      locator: field.locator,
    }])),
  };
}

export function mergeIncompletePayload(
  current: Record<string, unknown>,
  proposed: Record<string, unknown>
): Record<string, unknown> {
  const next = { ...current };
  const currentSources = (current.fieldSources as Record<string, { source?: string; validated?: boolean }> | undefined) ?? {};
  for (const [key, value] of Object.entries(proposed)) {
    if (key === 'fieldSources' || key === 'changes' || key === 'originalSnapshot') continue;
    const existing = current[key];
    const filled = existing != null && String(existing).trim() !== '';
    const replaceable = canReplacePayloadField(key, currentSources[mapPayloadSource(key)]);
    if (filled && !replaceable) continue;
    if (value == null || String(value).trim() === '') {
      if (replaceable && ['subcategory', 'family', 'synonyms', 'keywords'].includes(key)) next[key] = null;
      continue;
    }
    next[key] = value;
  }
  next.fieldSources = {
    ...currentSources,
    ...((proposed.fieldSources as Record<string, unknown> | undefined) ?? {}),
  };
  if (!next.originalSnapshot) {
    next.originalSnapshot = current.originalSnapshot ?? snapshotOriginal(current);
  }
  return next;
}

export function snapshotOriginal(payload: Record<string, unknown>) {
  return {
    name: payload.name ?? null,
    brand: payload.brand ?? null,
    format: payload.format ?? null,
    description: payload.description ?? null,
    category: payload.category ?? null,
    subcategory: payload.subcategory ?? null,
    synonyms: payload.synonyms ?? null,
    keywords: payload.keywords ?? null,
    recommendedPrice: payload.recommendedPrice ?? null,
    supplierRef: payload.supplierRef ?? null,
  };
}

function mapPayloadSource(key: string): string {
  if (key === 'name') return 'nameNormalized';
  if (key === 'description') return 'descriptionFull';
  return key;
}

function canReplacePayloadField(key: string, source?: { source?: string; validated?: boolean }): boolean {
  if (source?.validated) return false;
  if (['cn', 'ean', 'supplierRef', 'name', 'brand', 'laboratory', 'description', 'recommendedPrice'].includes(key)) return false;
  if (key === 'format') return !source?.validated;
  if (['category', 'subcategory', 'family', 'synonyms', 'keywords', 'purposeHint', 'usageHint', 'ingredients', 'categoryProposal', 'subcategoryProposal', 'familyProposal', 'categoryOrigin'].includes(key)) {
    return !source || source.source === 'normalized' || source.source === 'ai_proposal' || source.source == null;
  }
  return false;
}

function shouldFill(fields: FieldFact[], field: FieldFact['field'], mode: EnrichmentMode): boolean {
  if (isValidated(fields, field)) return false;
  if (!fieldValue(fields, field)) return true;
  if (mode === 'incomplete' || mode === 'conventional' || mode === 'ai') {
    return canReviseField(fields, field, mode);
  }
  return false;
}

function canReviseField(fields: FieldFact[], field: FieldFact['field'], _mode: EnrichmentMode): boolean {
  if (isValidated(fields, field)) return false;
  if (SUPPLIER_FIELDS.has(field) && field !== 'format') return false;
  const current = fields.find((item) => item.field === field);
  if (!current) return true;
  if (field === 'format') return current.origin !== 'literal' || true;
  return AUTOMATIC_FIELDS.has(field) || current.origin === 'normalized' || current.origin === 'ai_proposal' || current.method === 'deterministic';
}

function isValidated(fields: FieldFact[], field: FieldFact['field']): boolean {
  return fields.some((item) => item.field === field && (item as FieldFact & { validated?: boolean }).validated);
}

function replaceField(fields: FieldFact[], next: FieldFact) {
  const index = fields.findIndex((item) => item.field === next.field);
  if (index >= 0) fields[index] = next;
  else fields.push(next);
}
