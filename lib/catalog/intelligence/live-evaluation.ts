import fs from 'node:fs';
import path from 'node:path';

import {
  catalogFileEnabled,
  catalogResponsesBody,
  disableCatalogFile,
  loadCatalogRunEnv,
  PROPOSED_CATALOG_MODEL,
  readCatalogAdapterConfig,
  validateCatalogModelJson,
} from './adapter.ts';
import { classifyReference, type ClassifiedRow } from './engine.ts';
import { buildEvaluationCatalog, type EvaluationCase } from './evaluation-set.ts';
import { scoreField, scoreRows, type FieldScore } from './evaluation.ts';
import { emptyLedger, limitKind, MAX_RATE_RETRIES, reserveUsd, responseIncident, usageCost, withinBudget, type SpendLedger } from './live-budget.ts';
import { subfamilyAllowed, type CatalogProposal } from './schema.ts';
import { syntheticContext } from './synthetic-set.ts';

export const EVALUATION_REPORT_PATH = path.resolve(process.cwd(), 'lib/catalog/intelligence/evaluation-report.json');

type Example = { name: string; note: string; attribute: string; expected: string | null; actual: string | null };

export type LiveReport = {
  status: 'completed' | 'stopped';
  stopReason: string | null;
  model: string;
  modelListed: boolean;
  pilotCount: number;
  pilotOk: boolean;
  generatedAt: string;
  strategies: {
    rules: Record<string, FieldScore>;
    model: Record<string, FieldScore>;
    hybrid: Record<string, FieldScore>;
    cache: Record<string, FieldScore>;
  };
  spend: SpendLedger & { eur: number };
  discardedSubfamilies: { name: string; family: string | null; subfamily: string }[];
  callsAvoided: number;
  cacheDifferences: number;
  cacheCalls: number;
  examples: { hits: Example[]; errors: Example[]; abstentions: Example[] };
  elapsedMs: { rules: number; model: number; hybrid: number; cache: number };
};

type ModelAnswer = { proposals: CatalogProposal[]; raw: Record<string, unknown>; discardedSubfamily: string | null };

function caseKey(item: EvaluationCase): string {
  return `${item.name}\n${item.officialName ?? ''}`;
}

function valueOf(row: ClassifiedRow, attribute: string): string | null {
  return row.proposals.find((item) => item.attribute === attribute)?.value ?? null;
}

function inputOf(item: EvaluationCase, index: number) {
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
    scope: 'global' as const,
  };
}

function outputObject(payload: Record<string, unknown>): unknown {
  const output = Array.isArray(payload.output) ? payload.output : [];
  const chunks: string[] = [];
  for (const item of output) {
    if (!item || typeof item !== 'object') continue;
    const content = (item as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (!part || typeof part !== 'object') continue;
      const typed = part as { type?: string; text?: string; refusal?: string };
      if (typed.type === 'refusal') return { __refusal: typed.refusal ?? 'rechazo' };
      if (typed.type === 'output_text' && typeof typed.text === 'string') chunks.push(typed.text);
    }
  }
  if (chunks.length === 0) return null;
  return JSON.parse(chunks.join(''));
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestModel(input: {
  productText: string;
  officialName: string | null;
  env: NodeJS.ProcessEnv;
  ledger: SpendLedger;
  fetchImpl: typeof fetch;
}): Promise<{ ok: true; answer: ModelAnswer } | { ok: false; reason: string }> {
  const config = readCatalogAdapterConfig(input.env);
  const body = catalogResponsesBody(input.productText, config.model, input.officialName);
  const reserve = reserveUsd(JSON.stringify(body).length);
  const key = (input.env.OPENAI_CATALOG_API_KEY ?? '').trim();
  for (let attempt = 0; attempt <= MAX_RATE_RETRIES; attempt += 1) {
    if (!withinBudget(input.ledger.usd, reserve)) {
      return { ok: false, reason: 'La siguiente petición superaría el presupuesto autorizado.' };
    }
    input.ledger.calls += 1;
    let response: Response;
    try {
      response = await input.fetchImpl(`${config.baseUrl}/responses`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(config.timeoutMs),
      });
    } catch {
      if (attempt < 1) {
        input.ledger.retries += 1;
        await delay(1000);
        continue;
      }
      return { ok: false, reason: 'La petición ha excedido el tiempo de espera.' };
    }
    const text = await response.text();
    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return { ok: false, reason: 'La respuesta del proveedor no es JSON.' };
    }
    if (!response.ok) {
      const kind = limitKind(response.status, payload);
      const code = payload.error && typeof payload.error === 'object' ? String((payload.error as { code?: string }).code ?? '') : '';
      if (kind === 'spend') return { ok: false, reason: 'OpenAI ha detenido la petición por límite de gasto.' };
      if (kind === 'permission') return { ok: false, reason: `El permiso de la clave no alcanza (${response.status}).` };
      if ((kind === 'rate' && attempt < MAX_RATE_RETRIES) || (response.status >= 500 && attempt < 1)) {
        input.ledger.retries += 1;
        await delay(1000 * (attempt + 1));
        continue;
      }
      return { ok: false, reason: kind === 'rate' ? 'Límite de velocidad agotado tras dos reintentos.' : `Error del proveedor (${response.status} ${code}).`.trim() };
    }
    const cost = usageCost(payload.usage as Parameters<typeof usageCost>[0]);
    input.ledger.usd += cost.usd > 0 ? cost.usd : reserve;
    input.ledger.inputTokens += cost.input;
    input.ledger.cachedInputTokens += cost.cached;
    input.ledger.outputTokens += cost.output;
    input.ledger.reasoningTokens += cost.reasoning;
    let raw: unknown;
    try {
      raw = outputObject(payload);
    } catch {
      return { ok: false, reason: 'El texto de la respuesta no cumple el JSON pedido.' };
    }
    const incident = responseIncident(raw);
    if (incident) return { ok: false, reason: incident };
    const record = raw as Record<string, unknown>;
    const family = typeof record.family === 'string' ? record.family : null;
    const subfamily = typeof record.subfamily === 'string' ? record.subfamily : null;
    const mismatch = Boolean(subfamily && !subfamilyAllowed(family, subfamily));
    const validated = validateCatalogModelJson(raw);
    const identifier = validated.proposals.some((item) => item.evidence === 'Un identificador no puede salir como dato propuesto.');
    if (!validated.ok && (validated.rejected.length > 0 || identifier || !mismatch)) {
      return { ok: false, reason: validated.rejected[0] ?? 'La respuesta no cumple el esquema.' };
    }
    return {
      ok: true,
      answer: { proposals: validated.proposals, raw: record, discardedSubfamily: mismatch ? subfamily : null },
    };
  }
  return { ok: false, reason: 'No se ha podido completar la petición.' };
}

function overlay(rules: ClassifiedRow, answer: ModelAnswer | undefined): ClassifiedRow {
  if (!answer) return rules;
  const modelValues = new Map(answer.proposals.map((item) => [item.attribute, item]));
  const proposals = rules.proposals.map((item) => {
    if (item.value != null) return item;
    const incoming = modelValues.get(item.attribute);
    if (!incoming?.value) return item;
    return incoming;
  });
  return { ...rules, proposals };
}

function namedScore(cases: readonly EvaluationCase[], rows: readonly ClassifiedRow[]): Record<string, FieldScore> {
  const scores = scoreRows(cases, rows) as Record<string, FieldScore>;
  const tally: FieldScore = { labeled: 0, hits: 0, wrong: 0, abstentions: 0, inventions: 0, coverage: 0, confidentWrong: 0 };
  cases.forEach((item, index) => {
    const expected = item.name.replace(/\s+/g, ' ').trim();
    const actual = valueOf(rows[index], 'normalizedName');
    const confidence = rows[index].proposals.find((proposal) => proposal.attribute === 'normalizedName')?.confidence ?? null;
    const mark = scoreField(expected, actual, confidence);
    tally.labeled += 1;
    tally.hits += mark.hit;
    tally.wrong += mark.wrong;
    tally.abstentions += mark.abstention;
    tally.inventions += mark.invention;
    tally.coverage += mark.covered;
    tally.confidentWrong += mark.confidentWrong;
  });
  scores.normalizedName = tally;
  return scores;
}

function examplesOf(cases: readonly EvaluationCase[], rows: readonly ClassifiedRow[]): LiveReport['examples'] {
  const hits: Example[] = [];
  const errors: Example[] = [];
  const abstentions: Example[] = [];
  for (const attribute of ['family', 'brand', 'format', 'quantity'] as const) {
    cases.forEach((item, index) => {
      const expected = item[attribute];
      const actual = valueOf(rows[index], attribute);
      const confidence = rows[index].proposals.find((proposal) => proposal.attribute === attribute)?.confidence ?? null;
      const mark = scoreField(expected, actual, confidence);
      const sample = { name: item.name, note: item.note, attribute, expected, actual };
      if (mark.hit && hits.length < 4) hits.push(sample);
      if (mark.wrong && errors.length < 4) errors.push(sample);
      if (expected != null && mark.abstention && abstentions.length < 4) abstentions.push(sample);
    });
  }
  return { hits, errors, abstentions };
}

function sameValues(left: ClassifiedRow, right: ClassifiedRow): boolean {
  const attributes = new Set([...left.proposals, ...right.proposals].map((item) => item.attribute));
  for (const attribute of attributes) {
    if (valueOf(left, attribute) !== valueOf(right, attribute)) return false;
  }
  return true;
}

export async function runLiveEvaluation(env: NodeJS.ProcessEnv, fetchImpl: typeof fetch = fetch): Promise<LiveReport> {
  const cases = buildEvaluationCatalog();
  if (cases.some((item) => item.name.toLowerCase().includes('hefame') || (item.officialName ?? '').toLowerCase().includes('hefame'))) {
    throw new Error('El conjunto autorizado contiene Hefame.');
  }
  const pilot = cases.filter((item) => item.note !== 'producto habitual');
  if (pilot.length !== 20) throw new Error(`La muestra preparada tiene ${pilot.length} casos.`);
  const config = readCatalogAdapterConfig(env);
  const ledger = emptyLedger();
  const answers = new Map<string, ModelAnswer>();
  const discardedSubfamilies: LiveReport['discardedSubfamilies'] = [];
  let stopReason: string | null = null;
  let modelListed = false;

  const models = await fetchImpl(`${config.baseUrl}/models`, {
    headers: { Authorization: `Bearer ${(env.OPENAI_CATALOG_API_KEY ?? '').trim()}` },
    signal: AbortSignal.timeout(config.timeoutMs),
  });
  if (models.status === 401 || models.status === 403) {
    stopReason = `No se pueden listar los modelos (${models.status}). No se amplían permisos.`;
  } else if (models.ok) {
    const listed = await models.json() as { data?: { id?: string }[] };
    modelListed = (listed.data ?? []).some((item) => item.id === PROPOSED_CATALOG_MODEL);
    if (!modelListed) stopReason = 'gpt-6-luna no aparece entre los modelos permitidos.';
  } else {
    stopReason = `La consulta de modelos ha respondido ${models.status}.`;
  }

  const startedModel = Date.now();
  const ordered = [...pilot, ...cases.filter((item) => item.note === 'producto habitual')];
  for (const [index, item] of ordered.entries()) {
    if (stopReason) break;
    const result = await requestModel({
      productText: item.name,
      officialName: item.officialName,
      env,
      ledger,
      fetchImpl,
    });
    if (!result.ok) {
      stopReason = index < pilot.length
        ? `La muestra se detiene en el caso ${index + 1}: ${result.reason}`
        : `La evaluación se detiene en la referencia ${index + 1}: ${result.reason}`;
      break;
    }
    answers.set(caseKey(item), result.answer);
    if (result.answer.discardedSubfamily) {
      const family = result.answer.proposals.find((proposal) => proposal.attribute === 'family')?.value ?? null;
      discardedSubfamilies.push({ name: item.name, family, subfamily: result.answer.discardedSubfamily });
    }
    if (index === 0) {
      console.log(JSON.stringify({ probe: 'ok', usd: Number(ledger.usd.toFixed(6)), tokens: ledger.inputTokens + ledger.outputTokens }));
    }
    if (index + 1 === pilot.length) {
      console.log(JSON.stringify({ pilot: 'ok', calls: ledger.calls, usd: Number(ledger.usd.toFixed(6)) }));
    }
    if ((index + 1) % 10 === 0) {
      console.log(`referencias ${index + 1}/${ordered.length}; llamadas ${ledger.calls}; usd ${ledger.usd.toFixed(4)}`);
    }
  }
  const modelMs = Date.now() - startedModel;
  const pilotOk = pilot.every((item) => answers.has(caseKey(item))) && stopReason == null;

  const startedRules = Date.now();
  const context = syntheticContext();
  const rules = cases.map((item, index) => classifyReference(inputOf(item, index), context));
  const rulesMs = Date.now() - startedRules;

  const startedHybrid = Date.now();
  const hybrid = rules.map((row, index) => {
    if (stopReason) return row;
    if (row.modelCall !== 'refused') return row;
    return overlay(row, answers.get(caseKey(cases[index])));
  });
  const hybridMs = Date.now() - startedHybrid;

  const startedCache = Date.now();
  const prior = new Map(hybrid.map((row) => [row.fingerprint, row.proposals]));
  let cacheCalls = 0;
  const cached = cases.map((item, index) => classifyReference(inputOf(item, index), { ...context, priorResults: prior }));
  const cacheMs = Date.now() - startedCache;
  const cacheDifferences = cached.filter((row, index) => !sameValues(row, hybrid[index])).length;
  const modelRows = cases.map((item, index) => {
    const answer = answers.get(caseKey(item));
    if (!answer) {
      return {
        ...rules[index],
        proposals: rules[index].proposals.map((proposal) => ({ ...proposal, value: null, method: 'abstain' as const, confidence: null })),
      };
    }
    return { ...rules[index], proposals: answer.proposals, modelCall: 'not_needed' as const };
  });

  const report: LiveReport = {
    status: stopReason ? 'stopped' : 'completed',
    stopReason,
    model: PROPOSED_CATALOG_MODEL,
    modelListed,
    pilotCount: pilot.length,
    pilotOk,
    generatedAt: new Date().toISOString(),
    strategies: {
      rules: namedScore(cases, rules),
      model: namedScore(cases, modelRows),
      hybrid: namedScore(cases, hybrid),
      cache: namedScore(cases, cached),
    },
    spend: { ...ledger, eur: Math.round((ledger.usd / 1.05) * 10000) / 10000 },
    discardedSubfamilies,
    callsAvoided: cached.filter((row) => row.modelCall === 'cache').length,
    cacheDifferences,
    cacheCalls,
    examples: examplesOf(cases, modelRows),
    elapsedMs: { rules: rulesMs, model: modelMs, hybrid: hybridMs, cache: cacheMs },
  };
  return report;
}

async function main(): Promise<void> {
  const env = loadCatalogRunEnv();
  if (!env) {
    console.error('Falta la clave específica del catálogo o el modelo no es gpt-6-luna.');
    disableCatalogFile();
    process.exitCode = 1;
    return;
  }
  try {
    const report = await runLiveEvaluation(env);
    fs.mkdirSync(path.dirname(EVALUATION_REPORT_PATH), { recursive: true });
    fs.writeFileSync(EVALUATION_REPORT_PATH, JSON.stringify(report, null, 2));
    console.log(JSON.stringify({
      status: report.status,
      stopReason: report.stopReason,
      calls: report.spend.calls,
      retries: report.spend.retries,
      usd: Number(report.spend.usd.toFixed(6)),
      eur: report.spend.eur,
      pilotOk: report.pilotOk,
      discardedSubfamilies: report.discardedSubfamilies.length,
      modelListed: report.modelListed,
    }));
  } finally {
    disableCatalogFile();
    if (catalogFileEnabled()) {
      console.error('El archivo local ha quedado con el motor activado.');
      process.exitCode = 1;
    }
  }
}

const invoked = process.argv[1]?.includes('live-evaluation.ts');
if (invoked) {
  main().catch((error: unknown) => {
    disableCatalogFile();
    console.error(error instanceof Error ? error.message : 'La evaluación se ha interrumpido.');
    process.exitCode = 1;
  });
}
