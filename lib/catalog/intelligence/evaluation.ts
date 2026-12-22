import { catalogCallAllowed, estimateModelCost } from './adapter.ts';
import { classifyReference, type ClassifiedRow, type ModelDisposition } from './engine.ts';
import { buildEvaluationCatalog, type EvaluationCase } from './evaluation-set.ts';
import { syntheticContext } from './synthetic-set.ts';
import type { IntelligenceInput } from './schema.ts';

type FieldName = 'family' | 'subfamily' | 'brand' | 'format' | 'quantity';

export type FieldScore = {
  labeled: number;
  hits: number;
  wrong: number;
  abstentions: number;
  inventions: number;
  coverage: number;
  confidentWrong: number;
};

function valueOf(row: ClassifiedRow, attribute: string): string | null {
  return row.proposals.find((item) => item.attribute === attribute)?.value ?? null;
}

function confidenceOf(row: ClassifiedRow, attribute: string): number | null {
  return row.proposals.find((item) => item.attribute === attribute)?.confidence ?? null;
}

export function scoreField(expected: string | null, actual: string | null, confidence: number | null): {
  hit: number;
  wrong: number;
  abstention: number;
  invention: number;
  covered: number;
  confidentWrong: number;
} {
  const covered = actual == null ? 0 : 1;
  if (expected == null && actual == null) return { hit: 0, wrong: 0, abstention: 1, invention: 0, covered, confidentWrong: 0 };
  if (expected == null && actual != null) return { hit: 0, wrong: 0, abstention: 0, invention: 1, covered, confidentWrong: confidence != null && confidence >= 0.8 ? 1 : 0 };
  if (expected != null && actual == null) return { hit: 0, wrong: 0, abstention: 1, invention: 0, covered, confidentWrong: 0 };
  if (expected === actual) return { hit: 1, wrong: 0, abstention: 0, invention: 0, covered, confidentWrong: 0 };
  return { hit: 0, wrong: 1, abstention: 0, invention: 0, covered, confidentWrong: confidence != null && confidence >= 0.8 ? 1 : 0 };
}

export function scoreRows(cases: readonly EvaluationCase[], rows: readonly ClassifiedRow[]): Record<FieldName, FieldScore> {
  const fields: FieldName[] = ['family', 'subfamily', 'brand', 'format', 'quantity'];
  const scores = {} as Record<FieldName, FieldScore>;
  for (const field of fields) {
    const tally = { labeled: 0, hits: 0, wrong: 0, abstentions: 0, inventions: 0, coverage: 0, confidentWrong: 0 };
    cases.forEach((item, index) => {
      const expected = item[field];
      const mark = scoreField(expected, valueOf(rows[index], field), confidenceOf(rows[index], field));
      if (expected != null) tally.labeled += 1;
      tally.hits += mark.hit;
      tally.wrong += mark.wrong;
      tally.abstentions += mark.abstention;
      tally.inventions += mark.invention;
      tally.coverage += mark.covered;
      tally.confidentWrong += mark.confidentWrong;
    });
    scores[field] = tally;
  }
  return scores;
}

function inputOf(item: EvaluationCase, index: number): IntelligenceInput {
  return {
    rowIndex: index + 1,
    name: item.name,
    cn: null,
    ean: null,
    brand: null,
    manufacturer: null,
    officialName: item.officialName,
    officialLaboratory: item.officialName ? 'Laboratorio oficial' : null,
    sourceName: 'Evaluación B.1.4.2',
    scope: 'global',
  };
}

export function runLocalStrategies() {
  const cases = buildEvaluationCatalog();
  const context = syntheticContext();
  const started = Date.now();
  const rules = cases.map((item, index) => classifyReference(inputOf(item, index), context));
  const rulesMs = Date.now() - started;
  const replayStarted = Date.now();
  const prior = new Map(rules.map((row) => [row.fingerprint, row.proposals]));
  const cached = cases.map((item, index) => classifyReference(inputOf(item, index), { ...context, priorResults: prior }));
  const cacheMs = Date.now() - replayStarted;
  const callsAvoided = cached.filter((row) => row.modelCall === 'cache').length;
  const wouldCall = rules.filter((row) => row.modelCall === 'refused').length;
  const aiOnly = catalogCallAllowed({
    sourceName: 'Evaluación B.1.4.2',
    budgetCents: 200,
    env: { NODE_ENV: 'test' },
  });
  return {
    cases,
    rules,
    cached,
    rulesMs,
    cacheMs,
    callsAvoided,
    wouldCall,
    aiOnly,
    rulesScore: scoreRows(cases, rules),
    hybridScore: scoreRows(cases, rules),
    fullCost: estimateModelCost({ references: cases.length }),
    hybridCost: estimateModelCost({ references: wouldCall }),
  };
}

export function dispositions(rows: readonly ClassifiedRow[]): Record<ModelDisposition, number> {
  return rows.reduce((acc, row) => {
    acc[row.modelCall] += 1;
    return acc;
  }, { cache: 0, human: 0, not_needed: 0, refused: 0 });
}
