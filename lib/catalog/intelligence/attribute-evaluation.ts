import { catalogAttributeBody } from './adapter.ts';
import { buildAttributeEvaluationCatalog } from './attribute-evaluation-set.ts';
import { classifyReference, type ClassifiedRow } from './engine.ts';
import { buildEvaluationCatalog, type EvaluationCase } from './evaluation-set.ts';
import { scoreRows, type FieldScore } from './evaluation.ts';
import type { IntelligenceContext, IntelligenceInput } from './schema.ts';
import { syntheticContext } from './synthetic-set.ts';

export const PRIOR_COMPLETED_USD = 0.0184777;
export const PRIOR_PARTIAL_USD = 0.001446;
export const PRIOR_CREDIT_USD = 0;
export const MEASURED_USD_PER_CALL = PRIOR_COMPLETED_USD / 218;
export const EUR_PER_USD = 1.05;

export type AttributeComparison = {
  set: string;
  count: number;
  rules: Record<string, FieldScore>;
  previousHybrid: Record<string, FieldScore>;
  attributeHybrid: Record<string, FieldScore>;
  groupedCalls: number;
  previousCalls: number;
  attributesPerCall: number;
};

function inputOf(item: EvaluationCase, index: number, sourceName: string): IntelligenceInput {
  return {
    rowIndex: index + 1,
    name: item.name,
    cn: null,
    ean: null,
    brand: null,
    manufacturer: null,
    officialName: item.officialName,
    officialLaboratory: item.officialName ? 'Laboratorio oficial' : null,
    sourceName,
    scope: 'global',
  };
}

export function compareAttributeStrategies(cases: readonly EvaluationCase[], sourceName: string, context: IntelligenceContext = syntheticContext()): AttributeComparison {
  const current = cases.map((item, index) => classifyReference(inputOf(item, index, sourceName), context));
  const previous = cases.map((item, index) => classifyReference(inputOf(item, index, sourceName), { ...context, attributeHybrid: false }));
  const grouped = current.filter((row) => row.pendingAttributes.length > 0);
  const attributes = grouped.reduce((sum, row) => sum + row.pendingAttributes.length, 0);
  return {
    set: sourceName,
    count: cases.length,
    rules: scoreRows(cases, current),
    previousHybrid: scoreRows(cases, previous),
    attributeHybrid: scoreRows(cases, current),
    groupedCalls: grouped.length,
    previousCalls: previous.filter((row) => row.modelCall === 'refused').length,
    attributesPerCall: grouped.length === 0 ? 0 : Math.round((attributes / grouped.length) * 100) / 100,
  };
}

export function attributeEvaluationEstimate(calls: number): { calls: number; usd: number; eur: number; priorUsd: number; remainingProjectUsd: number } {
  const usd = Math.round(calls * MEASURED_USD_PER_CALL * 1_000_000) / 1_000_000;
  const priorUsd = Math.round((PRIOR_COMPLETED_USD + PRIOR_PARTIAL_USD + PRIOR_CREDIT_USD) * 1_000_000) / 1_000_000;
  return {
    calls,
    usd,
    eur: Math.round((usd / EUR_PER_USD) * 1_000_000) / 1_000_000,
    priorUsd,
    remainingProjectUsd: Math.round((2 - priorUsd) * 1_000_000) / 1_000_000,
  };
}

export function localAttributeReport() {
  const regression = compareAttributeStrategies(buildEvaluationCatalog(), 'Regresión 218');
  const additional = compareAttributeStrategies(buildAttributeEvaluationCatalog(), 'Atributos adicional');
  const calls = regression.groupedCalls + additional.groupedCalls;
  return {
    regression,
    additional,
    estimate: attributeEvaluationEstimate(calls),
    requestedBudgetEur: 0.5,
    externalCalls: false,
  };
}

export function groupedRequest(row: ClassifiedRow, productText: string): Record<string, unknown> | null {
  return catalogAttributeBody(productText, row.pendingAttributes);
}
