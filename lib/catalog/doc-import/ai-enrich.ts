import { catalogCallAllowed, estimateModelCost, PROPOSED_CATALOG_MODEL, readCatalogAdapterConfig, readCatalogApiKey } from '../intelligence/adapter.ts';
import { CATALOG_INSTRUCTIONS } from '../intelligence/instructions.ts';
import { catalogAiGate } from './cost.ts';
import { CATALOG_AI_SENT_FIELDS } from './ai-disclosure.ts';
import { fieldValue, findIdentifiersInText } from './fields.ts';
import type { ExtractedPresentation, FieldFact } from './types.ts';

export { CATALOG_AI_DISCLOSURE, CATALOG_AI_SENT_FIELDS } from './ai-disclosure.ts';

export type AiEnrichmentResult = {
  called: boolean;
  reason: string | null;
  inputTokens: number;
  outputTokens: number;
  eur: number;
  fields: FieldFact[];
};

const ENRICH_FIELDS = [
  'normalizedName',
  'brand',
  'laboratory',
  'presentation',
  'category',
  'subcategory',
  'description',
  'purpose',
  'usage',
  'ingredients',
  'synonyms',
  'searchTerms',
  'tags',
  'cn',
  'ean',
  'supplierRef',
  'pvpr',
] as const;

export function catalogEnrichmentSchema(): Record<string, unknown> {
  const nullable = { type: ['string', 'null'] };
  return {
    type: 'object',
    additionalProperties: false,
    required: [...ENRICH_FIELDS, 'confidence'],
    properties: {
      ...Object.fromEntries(ENRICH_FIELDS.map((field) => [field, nullable])),
      confidence: { type: ['number', 'null'] },
    },
  };
}

export function catalogEnrichmentBody(productText: string, model = PROPOSED_CATALOG_MODEL): Record<string, unknown> {
  return {
    model,
    store: false,
    max_output_tokens: 800,
    reasoning: { effort: 'none' },
    instructions: `${CATALOG_INSTRUCTIONS}
Revisa también los campos ya completados por reglas automáticas, incluida la clasificación.
Si discrepas de una categoría o subcategoría previa, propone la alternativa y explica el motivo con evidencia del texto.
No inventes ingredientes, códigos, propiedades, indicaciones, posologías ni beneficios.
CN y EAN solo si aparecen literalmente en el texto. Si falta una categoría adecuada, propón el nombre para revisión y no lo des por creado.
La confianza es una estimación interna, no una probabilidad verificada.`,
    input: JSON.stringify({ productText }),
    text: {
      format: {
        type: 'json_schema',
        name: 'catalog_enrichment',
        strict: true,
        schema: catalogEnrichmentSchema(),
      },
    },
  };
}

export async function enrichPresentationWithAi(input: {
  presentation: ExtractedPresentation;
  sourceName: string;
  fileName: string;
  rightsReviewed?: boolean;
  aiAuthorized?: boolean;
  treatmentAllowed?: boolean;
  estimateAccepted: boolean;
  maxEur: number | null;
  spentEur?: number;
  fetchImpl?: typeof fetch;
}): Promise<AiEnrichmentResult> {
  const empty = { called: false, reason: null as string | null, inputTokens: 0, outputTokens: 0, eur: 0, fields: [] as FieldFact[] };
  const fictitious = isFictitiousCatalog(input.sourceName, input.fileName);
  const estimate = estimateModelCost({ references: 1 });
  const gate = catalogAiGate({
    fictitious,
    rightsReviewed: input.rightsReviewed,
    aiAuthorized: Boolean(input.aiAuthorized),
    treatmentAllowed: input.treatmentAllowed !== false,
    estimateAccepted: input.estimateAccepted,
    maxEur: input.maxEur,
    estimatedEur: estimate.eur,
    spentEur: input.spentEur ?? 0,
  });
  if (!gate.allowed) return { ...empty, reason: gate.reason };
  const allowed = catalogCallAllowed({
    sourceName: input.sourceName,
    budgetCents: Math.round((input.maxEur ?? 0) * 100),
  });
  if (!allowed.allowed) return { ...empty, reason: allowed.reason };

  const productText = presentationText(input.presentation);
  const config = readCatalogAdapterConfig();
  const key = readCatalogApiKey();
  if (!key) return { ...empty, reason: 'Falta la clave específica del catálogo.' };
  const fetchImpl = input.fetchImpl ?? fetch;
  const response = await fetchImpl(`${config.baseUrl}/responses`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(catalogEnrichmentBody(productText, config.model)),
  });
  if (!response.ok) {
    return { ...empty, called: true, reason: `El servicio de catálogo respondió ${response.status}.` };
  }
  const payload = await response.json() as {
    output_text?: string;
    output?: Array<{ content?: Array<{ text?: string }> }>;
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  const rawText = payload.output_text
    ?? payload.output?.flatMap((item) => item.content ?? []).map((item) => item.text ?? '').join('')
    ?? '';
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    return { ...empty, called: true, reason: 'La respuesta de IA no es JSON válido.' };
  }
  const inputTokens = payload.usage?.input_tokens ?? 0;
  const outputTokens = payload.usage?.output_tokens ?? 0;
  const usd = (inputTokens / 1_000_000) * 0.1 + (outputTokens / 1_000_000) * 0.5;
  return {
    called: true,
    reason: null,
    inputTokens,
    outputTokens,
    eur: Math.round((usd / 1.05) * 1_000_000) / 1_000_000,
    fields: factsFromAi(parsed, productText, input.presentation),
  };
}

export function isFictitiousCatalog(sourceName: string, fileName: string): boolean {
  const haystack = `${sourceName} ${fileName}`.toLowerCase();
  return haystack.includes('ficticio') || haystack.includes('prueba');
}

const BLOCKED_FIELD = /purchase|coste|costo|descuento|discount|condicion|stock|email|correo|telefono|phone|cliente|paciente/i;
const BLOCKED_TEXT = /\b(precio de compra|pvl|descuento|rappel|condiciones comerciales|pedido minimo|email|correo electr[oó]nico|tel[eé]fono)\b|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|\b(?:\+34\s?)?[6789]\d{8}\b/i;

export function presentationText(presentation: ExtractedPresentation): string {
  return presentation.fields
    .filter((field) => (CATALOG_AI_SENT_FIELDS as readonly string[]).includes(field.field))
    .filter((field) => !BLOCKED_FIELD.test(field.field))
    .map((field) => `${field.field}: ${sanitizeAiText(field.proposed ?? '')}`)
    .filter((line) => !line.endsWith(': ') && !BLOCKED_TEXT.test(line))
    .join('\n');
}

function sanitizeAiText(value: string): string {
  return value
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '')
    .replace(/\b(?:\+34\s?)?[6789]\d{8}\b/g, '')
    .replace(/\b(precio de compra|pvl|descuento|rappel|condiciones comerciales|pedido minimo)\b[:\s]*[^\n]*/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function factsFromAi(parsed: Record<string, unknown>, productText: string, presentation: ExtractedPresentation): FieldFact[] {
  const identifiers = findIdentifiersInText(productText);
  const confidence = typeof parsed.confidence === 'number' ? parsed.confidence : 0.55;
  const locator = presentation.locator;
  const map: Array<[FieldFact['field'], string]> = [
    ['nameNormalized', 'normalizedName'],
    ['brand', 'brand'],
    ['laboratory', 'laboratory'],
    ['format', 'presentation'],
    ['category', 'category'],
    ['subcategory', 'subcategory'],
    ['descriptionFull', 'description'],
    ['purposeHint', 'purpose'],
    ['usageHint', 'usage'],
    ['synonyms', 'synonyms'],
    ['keywords', 'searchTerms'],
    ['ingredients', 'ingredients'],
    ['supplierRef', 'supplierRef'],
    ['recommendedPrice', 'pvpr'],
  ];
  const fields: FieldFact[] = [];
  for (const [field, key] of map) {
    const value = typeof parsed[key] === 'string' ? String(parsed[key]).trim() : '';
    if (!value) continue;
    if (!canAiReviseField(presentation.fields, field)) continue;
    if (field === 'recommendedPrice' && !productText.includes(value.replace('.', ',')) && !productText.includes(value)) continue;
    fields.push({
      field,
      original: value,
      proposed: value,
      method: 'ai_text',
      origin: 'ai_proposal',
      confidence,
      locator,
    });
  }
  const cn = typeof parsed.cn === 'string' ? parsed.cn.trim() : '';
  if (cn && identifiers.cns.includes(cn) && canAiReviseField(presentation.fields, 'cn') && !fieldValue(presentation.fields, 'cn')) {
    fields.push({ field: 'cn', original: cn, proposed: cn, method: 'ai_text', origin: 'ai_proposal', confidence, locator });
  }
  const ean = typeof parsed.ean === 'string' ? parsed.ean.trim() : '';
  if (ean && identifiers.eans.includes(ean) && canAiReviseField(presentation.fields, 'ean') && !fieldValue(presentation.fields, 'ean')) {
    fields.push({ field: 'ean', original: ean, proposed: ean, method: 'ai_text', origin: 'ai_proposal', confidence, locator });
  }
  return fields;
}

const AI_REVIEWABLE = new Set(['category', 'subcategory', 'synonyms', 'keywords', 'purposeHint', 'usageHint', 'ingredients', 'nameNormalized', 'format']);

function canAiReviseField(fields: FieldFact[], field: FieldFact['field']): boolean {
  const current = fields.find((item) => item.field === field);
  if (!current || !String(current.proposed ?? '').trim()) return true;
  if ((current as FieldFact & { validated?: boolean }).validated) return false;
  if (current.origin === 'literal' && !AI_REVIEWABLE.has(field)) return false;
  return AI_REVIEWABLE.has(field) || current.origin === 'normalized' || current.origin === 'ai_proposal';
}
