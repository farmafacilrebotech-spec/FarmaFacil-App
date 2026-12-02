import { CATALOG_OUTPUT_TOKEN_CAP, PROPOSED_BUDGET_EUR, PROPOSED_MODEL_RATES } from './adapter.ts';
import { familyAllowed } from './schema.ts';

/** Tope del proyecto de pruebas, más estricto que los 2 euros cuando el cambio está en 1,05. */
export const PROJECT_USD_LIMIT = 2;
export const EUR_PER_USD = 1.05;
export const MAX_RATE_RETRIES = 2;

const IDENTIFIER_PATTERN = /^\d{8}$|^\d{12,14}$|^\d{6,7}$/;
const FORBIDDEN_KEYS = ['cn', 'ean', 'gtin', 'price', 'stock', 'indication', 'publication', 'regulatory'];

export type SpendLedger = {
  calls: number;
  retries: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  usd: number;
};

export function emptyLedger(): SpendLedger {
  return { calls: 0, retries: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningTokens: 0, usd: 0 };
}

export function reserveUsd(promptCharacters: number): number {
  const promptTokens = Math.max(1, Math.ceil(promptCharacters / 4));
  return (promptTokens / 1_000_000) * PROPOSED_MODEL_RATES.inputUsdPerMillion
    + (CATALOG_OUTPUT_TOKEN_CAP / 1_000_000) * PROPOSED_MODEL_RATES.outputUsdPerMillion;
}

export function withinBudget(spentUsd: number, reserve: number): boolean {
  const next = spentUsd + reserve;
  return next <= PROJECT_USD_LIMIT && next / EUR_PER_USD <= PROPOSED_BUDGET_EUR;
}

export function usageCost(usage: {
  input_tokens?: number;
  output_tokens?: number;
  input_tokens_details?: { cached_tokens?: number };
  output_tokens_details?: { reasoning_tokens?: number };
} | null | undefined): { usd: number; input: number; cached: number; output: number; reasoning: number } {
  const input = usage?.input_tokens ?? 0;
  const output = usage?.output_tokens ?? 0;
  const cached = Math.min(input, usage?.input_tokens_details?.cached_tokens ?? 0);
  const reasoning = usage?.output_tokens_details?.reasoning_tokens ?? 0;
  const uncached = Math.max(0, input - cached);
  const usd = (uncached / 1_000_000) * PROPOSED_MODEL_RATES.inputUsdPerMillion
    + (cached / 1_000_000) * PROPOSED_MODEL_RATES.cachedInputUsdPerMillion
    + (output / 1_000_000) * PROPOSED_MODEL_RATES.outputUsdPerMillion;
  return { usd, input, cached, output, reasoning };
}

export function limitKind(status: number, body: unknown): 'permission' | 'spend' | 'rate' | 'other' {
  if (status === 401 || status === 403) return 'permission';
  if (status !== 429) return 'other';
  const error = body && typeof body === 'object'
    ? (body as { error?: { code?: string; type?: string; message?: string } }).error
    : undefined;
  const text = `${error?.code ?? ''} ${error?.type ?? ''} ${error?.message ?? ''}`.toLowerCase();
  if (text.includes('quota') || text.includes('billing') || text.includes('budget') || text.includes('spend') || text.includes('hard limit')) {
    return 'spend';
  }
  return 'rate';
}

export function responseIncident(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'La respuesta no es un objeto.';
  const record = raw as Record<string, unknown>;
  if (typeof record.__refusal === 'string') return 'El modelo rechazó la respuesta.';
  for (const key of FORBIDDEN_KEYS) {
    if (key in record) return `La respuesta incluye un campo prohibido (${key}).`;
  }
  const family = typeof record.family === 'string' ? record.family.trim() : null;
  if (family && !familyAllowed(family)) return 'La respuesta trae una familia que no existe.';
  const subfamily = typeof record.subfamily === 'string' ? record.subfamily.trim() : null;
  if (subfamily && !COMMERCIAL_SUBFAMILY_SET.has(subfamily)) return 'La respuesta trae una subfamilia que no existe.';
  for (const [key, value] of Object.entries(record)) {
    if (key === 'confidence') continue;
    if (typeof value === 'string' && IDENTIFIER_PATTERN.test(value.trim())) return 'La respuesta trae un identificador.';
  }
  return null;
}

const COMMERCIAL_SUBFAMILY_SET = new Set(['Limpieza facial', 'Hidratación facial', 'Higiene bebé', 'Solar adulto', 'Solar infantil']);
