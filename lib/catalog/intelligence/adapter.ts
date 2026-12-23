import fs from 'node:fs';
import path from 'node:path';

import { CATALOG_INSTRUCTIONS } from './instructions.ts';
import { COMMERCIAL_FAMILIES, COMMERCIAL_SUBFAMILIES, familyAllowed, structurallyValid, type CatalogProposal, type GenericTypeRef } from './schema.ts';

/** Sustituto publicado para gpt-5-nano, que se retira el 11/12/2026. */
export const PROPOSED_CATALOG_MODEL = 'gpt-6-luna';

/** Dólares por millón de tokens, tarifa estándar de gpt-6-luna consultada el 23/12/2026. */
export const PROPOSED_MODEL_RATES = { inputUsdPerMillion: 0.1, cachedInputUsdPerMillion: 0.01, outputUsdPerMillion: 0.5 };

export const PROPOSED_BUDGET_EUR = 2;
export const CATALOG_OUTPUT_TOKEN_CAP = 800;
const EUR_PER_USD = 1.05;
const CATALOG_ENV_FILE = '.env.catalog.local';
const CATALOG_ENV_KEYS = ['OPENAI_CATALOG_API_KEY', 'OPENAI_CATALOG_MODEL', 'OPENAI_CATALOG_ENABLED', 'OPENAI_CATALOG_MAX_BUDGET_EUR'] as const;

export type CatalogAdapterConfig = {
  model: string;
  baseUrl: string;
  timeoutMs: number;
  keyPresent: boolean;
  callsAuthorized: boolean;
  budgetEur: number | null;
};

function catalogLocalFileEnv(): Record<string, string> {
  let text = '';
  try {
    text = fs.readFileSync(path.resolve(process.cwd(), CATALOG_ENV_FILE), 'utf8');
  } catch {
    return {};
  }
  const allowed = new Set<string>(CATALOG_ENV_KEYS);
  const parsed: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 1) continue;
    const name = trimmed.slice(0, eq).trim();
    if (!allowed.has(name)) continue;
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    parsed[name] = value;
  }
  return parsed;
}

function catalogSource(env?: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const explicit = Boolean(env && env !== process.env);
  const base = explicit ? env! : process.env;
  const file = explicit ? {} : catalogLocalFileEnv();
  const picked: NodeJS.ProcessEnv = { NODE_ENV: base.NODE_ENV ?? process.env.NODE_ENV ?? 'development' };
  for (const name of CATALOG_ENV_KEYS) {
    const fromFile = file[name];
    picked[name] = fromFile != null && fromFile !== '' ? fromFile : base[name];
  }
  picked.OPENAI_CATALOG_BASE_URL = base.OPENAI_CATALOG_BASE_URL;
  picked.OPENAI_CATALOG_TIMEOUT_MS = base.OPENAI_CATALOG_TIMEOUT_MS;
  return picked;
}

function setting(source: NodeJS.ProcessEnv, name: (typeof CATALOG_ENV_KEYS)[number]): string {
  return (source[name] ?? '').trim();
}

function budgetOf(raw: string): number | null {
  if (!raw) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  return value;
}

/**
 * Lee solo las variables OPENAI_CATALOG_*. No consulta la clave del asistente
 * de farmacia y no devuelve el valor de la clave.
 */
export function readCatalogApiKey(env?: NodeJS.ProcessEnv): string {
  return setting(catalogSource(env), 'OPENAI_CATALOG_API_KEY');
}

export function readCatalogAdapterConfig(env?: NodeJS.ProcessEnv): CatalogAdapterConfig {
  const source = catalogSource(env);
  const timeoutRaw = Number(source.OPENAI_CATALOG_TIMEOUT_MS ?? 25_000);
  const model = setting(source, 'OPENAI_CATALOG_MODEL') || PROPOSED_CATALOG_MODEL;
  return {
    model,
    baseUrl: (source.OPENAI_CATALOG_BASE_URL ?? 'https://api.openai.com/v1').trim().replace(/\/$/, ''),
    timeoutMs: Number.isFinite(timeoutRaw) && timeoutRaw >= 5_000 && timeoutRaw <= 60_000 ? Math.floor(timeoutRaw) : 25_000,
    keyPresent: setting(source, 'OPENAI_CATALOG_API_KEY').length > 0,
    callsAuthorized: setting(source, 'OPENAI_CATALOG_ENABLED') === '1',
    budgetEur: budgetOf(setting(source, 'OPENAI_CATALOG_MAX_BUDGET_EUR')),
  };
}

export function estimateModelCost(input: { references: number; promptTokens?: number; completionTokens?: number }) {
  const references = Math.max(0, input.references);
  const promptTokens = references * (input.promptTokens ?? 500);
  const completionTokens = references * (input.completionTokens ?? 180);
  const usd = (promptTokens / 1_000_000) * PROPOSED_MODEL_RATES.inputUsdPerMillion
    + (completionTokens / 1_000_000) * PROPOSED_MODEL_RATES.outputUsdPerMillion;
  const ceilingUsd = (promptTokens / 1_000_000) * PROPOSED_MODEL_RATES.inputUsdPerMillion
    + (references * CATALOG_OUTPUT_TOKEN_CAP / 1_000_000) * PROPOSED_MODEL_RATES.outputUsdPerMillion;
  return {
    model: PROPOSED_CATALOG_MODEL,
    outputTokenCap: CATALOG_OUTPUT_TOKEN_CAP,
    promptTokens,
    completionTokens,
    usd: Math.round(usd * 10000) / 10000,
    eur: Math.round((usd / EUR_PER_USD) * 10000) / 10000,
    ceilingEur: Math.round((ceilingUsd / EUR_PER_USD) * 10000) / 10000,
    budgetEur: PROPOSED_BUDGET_EUR,
  };
}

export function catalogResponseSchema(): Record<string, unknown> {
  const nullable = { type: ['string', 'null'] };
  const closed = (values: readonly string[]) => ({ type: ['string', 'null'], enum: [...values, null] });
  return {
    type: 'object',
    additionalProperties: false,
    required: ['normalizedName', 'brand', 'manufacturer', 'format', 'quantity', 'unit', 'family', 'subfamily', 'pack', 'abbreviation', 'confidence'],
    properties: {
      normalizedName: nullable,
      brand: nullable,
      manufacturer: nullable,
      format: nullable,
      quantity: nullable,
      unit: nullable,
      family: closed(COMMERCIAL_FAMILIES),
      subfamily: closed(COMMERCIAL_SUBFAMILIES),
      pack: nullable,
      abbreviation: nullable,
      confidence: { type: ['number', 'null'] },
    },
  };
}

export function validateCatalogModelJson(
  raw: unknown,
  genericTypes: readonly GenericTypeRef[] = []
): { ok: boolean; proposals: CatalogProposal[]; rejected: string[] } {
  const rejected: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, proposals: [], rejected: ['La respuesta no es un objeto.'] };
  }
  const record = raw as Record<string, unknown>;
  for (const forbidden of ['cn', 'ean', 'gtin', 'price', 'stock', 'indication', 'publication', 'regulatory']) {
    if (forbidden in record) rejected.push(forbidden);
  }
  const text = (key: string) => (typeof record[key] === 'string' ? String(record[key]).trim() : null);
  const observedAt = '2026-11-27T12:00:00.000Z';
  const confidence = typeof record.confidence === 'number' && record.confidence >= 0 && record.confidence <= 1
    ? record.confidence
    : null;
  const items = (['normalizedName', 'brand', 'manufacturer', 'format', 'quantity', 'unit', 'family', 'subfamily', 'pack', 'abbreviation'] as const)
    .map((attribute) => {
      const value = text(attribute);
      return {
        attribute,
        value: attribute === 'family' && value && !familyAllowed(value) ? null : value,
        evidence: value ? 'Texto devuelto por el modelo, pendiente de revisión humana.' : null,
        method: 'model' as const,
        source: 'propuesta de IA, no verificada',
        confidence,
        model: readCatalogAdapterConfig().model,
        promptVersion: 'catalog-intelligence-v1',
        taxonomyVersion: 'ff-commercial-26-v1',
        observedAt,
        validationStatus: 'pending' as const,
        protected: false,
        discrepancy: null,
        abstentionReason: value ? null : 'El modelo no propuso este atributo.',
      };
    });
  const checked = structurallyValid(items, genericTypes);
  return { ok: rejected.length === 0 && checked.ok, proposals: checked.items, rejected };
}

export function catalogResponsesBody(
  productText: string,
  model = PROPOSED_CATALOG_MODEL,
  officialName: string | null = null
): Record<string, unknown> {
  return {
    model,
    store: false,
    max_output_tokens: CATALOG_OUTPUT_TOKEN_CAP,
    reasoning: { effort: 'none' },
    instructions: CATALOG_INSTRUCTIONS,
    input: JSON.stringify(officialName ? { productText, officialName } : { productText }),
    text: {
      format: {
        type: 'json_schema',
        name: 'catalog_proposal',
        strict: true,
        schema: catalogResponseSchema(),
      },
    },
  };
}

export function catalogAttributeBody(
  productText: string,
  attributes: readonly string[],
  model = PROPOSED_CATALOG_MODEL,
): Record<string, unknown> | null {
  const full = catalogResponseSchema();
  const properties = full.properties as Record<string, unknown>;
  const requested = [...new Set(attributes)].filter((attribute) => attribute in properties);
  if (requested.length === 0) return null;
  return {
    model,
    store: false,
    max_output_tokens: CATALOG_OUTPUT_TOKEN_CAP,
    reasoning: { effort: 'none' },
    instructions: CATALOG_INSTRUCTIONS,
    input: JSON.stringify({ productText, attributes: requested }),
    text: {
      format: {
        type: 'json_schema',
        name: 'catalog_attribute_proposal',
        strict: true,
        schema: {
          type: 'object',
          additionalProperties: false,
          required: [...requested, 'confidence'],
          properties: {
            ...Object.fromEntries(requested.map((attribute) => [attribute, properties[attribute]])),
            confidence: properties.confidence,
          },
        },
      },
    },
  };
}

export function catalogCallAllowed(input: {
  sourceName: string | null;
  budgetCents: number | null;
  env?: NodeJS.ProcessEnv;
}): { allowed: boolean; reason: string } {
  const config = readCatalogAdapterConfig(input.env);
  if ((input.sourceName ?? '').toLowerCase().includes('hefame')) {
    return { allowed: false, reason: 'El catálogo Hefame no se envía a un servicio externo.' };
  }
  if (config.model !== PROPOSED_CATALOG_MODEL) {
    return { allowed: false, reason: 'El modelo preparado para el catálogo es gpt-6-luna.' };
  }
  if (!config.callsAuthorized) {
    return { allowed: false, reason: 'El motor de catálogo está desactivado.' };
  }
  if (config.budgetEur == null) {
    return { allowed: false, reason: 'Falta un presupuesto máximo explícito.' };
  }
  if (config.budgetEur > PROPOSED_BUDGET_EUR) {
    return { allowed: false, reason: 'El presupuesto supera el máximo autorizado de 2 euros.' };
  }
  if (input.budgetCents == null || input.budgetCents <= 0 || input.budgetCents / 100 > config.budgetEur) {
    return { allowed: false, reason: 'Falta un presupuesto máximo explícito.' };
  }
  if (!config.keyPresent) {
    return { allowed: false, reason: 'Falta la clave específica del catálogo. Se usan solo reglas y diccionarios.' };
  }
  return { allowed: true, reason: '' };
}

export async function dispatchCatalogModel(input: {
  sourceName: string | null;
  budgetCents: number | null;
  productText: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): Promise<{ called: false; reason: string } | { called: true; model: string }> {
  const decision = catalogCallAllowed(input);
  if (!decision.allowed) return { called: false, reason: decision.reason };
  const config = readCatalogAdapterConfig(input.env);
  const key = setting(catalogSource(input.env), 'OPENAI_CATALOG_API_KEY');
  const fetchImpl = input.fetchImpl ?? fetch;
  await fetchImpl(`${config.baseUrl}/responses`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(catalogResponsesBody(input.productText, config.model)),
  });
  return { called: true, model: config.model };
}

/** Entorno de la prueba autorizada. Activa el motor solo en memoria y no escribe el archivo. */
export function loadCatalogRunEnv(): NodeJS.ProcessEnv | null {
  const file = catalogLocalFileEnv();
  const key = (file.OPENAI_CATALOG_API_KEY ?? '').trim();
  const model = (file.OPENAI_CATALOG_MODEL ?? '').trim() || PROPOSED_CATALOG_MODEL;
  if (!key || model !== PROPOSED_CATALOG_MODEL) return null;
  return {
    NODE_ENV: process.env.NODE_ENV ?? 'development',
    OPENAI_CATALOG_API_KEY: key,
    OPENAI_CATALOG_MODEL: PROPOSED_CATALOG_MODEL,
    OPENAI_CATALOG_ENABLED: '1',
    OPENAI_CATALOG_MAX_BUDGET_EUR: String(PROPOSED_BUDGET_EUR),
  };
}

export function catalogFileEnabled(): boolean {
  return (catalogLocalFileEnv().OPENAI_CATALOG_ENABLED ?? '').trim() === '1';
}

export function disableCatalogFile(): void {
  const filePath = path.resolve(process.cwd(), CATALOG_ENV_FILE);
  const text = fs.readFileSync(filePath, 'utf8');
  const next = text.replace(/^OPENAI_CATALOG_ENABLED=.*$/m, 'OPENAI_CATALOG_ENABLED=0');
  if (next !== text) fs.writeFileSync(filePath, next);
}
