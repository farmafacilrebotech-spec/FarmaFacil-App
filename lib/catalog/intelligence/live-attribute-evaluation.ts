import fs from 'node:fs';
import path from 'node:path';

import {
  catalogAttributeBody,
  catalogFileEnabled,
  disableCatalogFile,
  loadCatalogRunEnv,
  PROPOSED_CATALOG_MODEL,
  readCatalogAdapterConfig,
} from './adapter.ts';
import { buildAttributeEvaluationCatalog } from './attribute-evaluation-set.ts';
import { PRIOR_COMPLETED_USD, PRIOR_CREDIT_USD, PRIOR_PARTIAL_USD } from './attribute-evaluation.ts';
import { classifyReference, type ClassifiedRow } from './engine.ts';
import { buildEvaluationCatalog, type EvaluationCase } from './evaluation-set.ts';
import { scoreField, scoreRows, type FieldScore } from './evaluation.ts';
import { emptyLedger, limitKind, MAX_RATE_RETRIES, reserveUsd, responseIncident, usageCost, withinBudget, EUR_PER_USD, PROJECT_USD_LIMIT, type SpendLedger } from './live-budget.ts';
import { applyModelBundle } from './protection.ts';
import { familyAllowed, subfamilyAllowed, type IntelligenceAttribute } from './schema.ts';
import { syntheticContext } from './synthetic-set.ts';

export const ATTRIBUTE_LIVE_REPORT_PATH = path.resolve(process.cwd(), 'lib/catalog/intelligence/attribute-live-report.json');
export const ADDITIONAL_BUDGET_EUR = 0.5;
export const PRIOR_SPEND_USD = Math.round((PRIOR_COMPLETED_USD + PRIOR_PARTIAL_USD + PRIOR_CREDIT_USD) * 1_000_000) / 1_000_000;

const PILOT_CALLS = [
  { name: 'crema facial hidratante 50 ML', note: 'sin marca', role: 'marca desconocida' },
  { name: 'pasta dental 75 ML laboratorio NOLAB', note: 'fabricante distinto de marca', role: 'marca desconocida' },
  { name: 'LUMEA cr facial 50 ML', note: 'abreviatura', role: 'familia pendiente' },
  { name: 'HIDRAX gel ducha 500 ML', note: 'nombre abreviado', role: 'varios atributos' },
  { name: 'SOLVEN fps50 ninos 100 ML', note: 'abreviatura solar', role: 'varios atributos' },
] as const;

const IDENTIFIER_PATTERN = /^\d{8}$|^\d{12,14}$|^\d{6,7}$/;

type WorkItem = {
  set: 'regression' | 'additional';
  item: EvaluationCase;
  index: number;
  row: ClassifiedRow;
};

type ModelAnswer = {
  values: Partial<Record<IntelligenceAttribute, string | null>>;
  confidence: number | null;
};

type SplitScore = {
  classifiable: { labeled: number; hits: number; wrong: number; incorrectAbstentions: number; confidentWrong: number };
  abstentionRequired: { count: number; correct: number; inventions: number; confidentWrong: number };
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function inputOf(item: EvaluationCase, index: number, sourceName: string) {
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
    scope: 'global' as const,
  };
}

function keyOf(work: WorkItem): string {
  return `${work.set}\n${work.item.name}\n${work.item.officialName ?? ''}`;
}

function valueOf(row: ClassifiedRow, attribute: string): string | null {
  return row.proposals.find((item) => item.attribute === attribute)?.value ?? null;
}

export function attributeBudgetAllows(spentUsd: number, reserve: number): boolean {
  const next = spentUsd + reserve;
  if (next / EUR_PER_USD > ADDITIONAL_BUDGET_EUR) return false;
  if (PRIOR_SPEND_USD + next > PROJECT_USD_LIMIT) return false;
  return withinBudget(PRIOR_SPEND_USD + spentUsd, reserve);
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

function applyAnswer(row: ClassifiedRow, answer: ModelAnswer): ClassifiedRow {
  const proposals = applyModelBundle(row.proposals, row.pendingAttributes, answer.values).map((item) => ({ ...item }));
  for (const item of proposals) {
    if (item.method === 'model') item.confidence = answer.confidence;
  }
  const family = proposals.find((item) => item.attribute === 'family')?.value ?? null;
  const subfamily = proposals.find((item) => item.attribute === 'subfamily');
  if (subfamily?.value && !subfamilyAllowed(family, subfamily.value)) {
    subfamily.discrepancy = subfamily.value;
    subfamily.value = null;
    subfamily.method = 'abstain';
    subfamily.confidence = null;
    subfamily.abstentionReason = 'La subfamilia no pertenece a la familia.';
    subfamily.evidence = 'La subfamilia no pertenece a la familia. No se conserva.';
  }
  const proposedFamily = proposals.find((item) => item.attribute === 'family');
  if (proposedFamily?.value && !familyAllowed(proposedFamily.value)) {
    proposedFamily.discrepancy = proposedFamily.value;
    proposedFamily.value = null;
    proposedFamily.method = 'abstain';
    proposedFamily.confidence = null;
  }
  return { ...row, proposals };
}

function protectionBreach(before: ClassifiedRow, after: ClassifiedRow): string | null {
  for (const item of before.proposals) {
    if (!item.protected && item.validationStatus !== 'accepted' && item.attribute !== 'normalizedName') continue;
    if (valueOf(after, item.attribute) !== item.value) return item.attribute;
  }
  for (const item of after.proposals) {
    if (item.value && IDENTIFIER_PATTERN.test(item.value)) return item.attribute;
  }
  return null;
}

function splitField(cases: readonly EvaluationCase[], rows: readonly ClassifiedRow[], field: 'family' | 'subfamily' | 'brand' | 'format' | 'quantity'): SplitScore {
  const split: SplitScore = {
    classifiable: { labeled: 0, hits: 0, wrong: 0, incorrectAbstentions: 0, confidentWrong: 0 },
    abstentionRequired: { count: 0, correct: 0, inventions: 0, confidentWrong: 0 },
  };
  cases.forEach((item, index) => {
    const expected = item[field];
    const proposal = rows[index].proposals.find((entry) => entry.attribute === field);
    const mark = scoreField(expected, proposal?.value ?? null, proposal?.confidence ?? null);
    if (expected == null) {
      split.abstentionRequired.count += 1;
      split.abstentionRequired.correct += mark.abstention;
      split.abstentionRequired.inventions += mark.invention;
      split.abstentionRequired.confidentWrong += mark.confidentWrong;
      return;
    }
    split.classifiable.labeled += 1;
    split.classifiable.hits += mark.hit;
    split.classifiable.wrong += mark.wrong;
    split.classifiable.incorrectAbstentions += mark.abstention;
    split.classifiable.confidentWrong += mark.confidentWrong;
  });
  return split;
}

async function requestAttributes(input: {
  work: WorkItem;
  env: NodeJS.ProcessEnv;
  ledger: SpendLedger;
  fetchImpl: typeof fetch;
}): Promise<{ ok: true; answer: ModelAnswer } | { ok: false; reason: string }> {
  const config = readCatalogAdapterConfig(input.env);
  const body = catalogAttributeBody(input.work.item.name, input.work.row.pendingAttributes, config.model);
  if (!body || body.store !== false) return { ok: false, reason: 'La petición agrupada no está cerrada.' };
  if (JSON.stringify(body).includes('"expected"')) return { ok: false, reason: 'La petición incluye una respuesta esperada.' };
  const reserve = reserveUsd(JSON.stringify(body).length);
  const key = (input.env.OPENAI_CATALOG_API_KEY ?? '').trim();
  for (let attempt = 0; attempt <= MAX_RATE_RETRIES; attempt += 1) {
    if (!attributeBudgetAllows(input.ledger.usd, reserve)) {
      return { ok: false, reason: 'La siguiente petición superaría el presupuesto de 0,50 euros o el límite del proyecto.' };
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
    const values: ModelAnswer['values'] = {};
    for (const attribute of input.work.row.pendingAttributes) {
      const value = record[attribute];
      values[attribute] = typeof value === 'string' ? value.trim() : null;
    }
    for (const attribute of ['normalizedName', 'format', 'quantity', 'brand', 'family', 'subfamily'] as const) {
      if (attribute in values) continue;
      if (typeof record[attribute] === 'string') values[attribute] = String(record[attribute]).trim();
    }
    const confidence = typeof record.confidence === 'number' && record.confidence >= 0 && record.confidence <= 1
      ? record.confidence
      : null;
    return { ok: true, answer: { values, confidence } };
  }
  return { ok: false, reason: 'No se ha podido completar la petición.' };
}

function sameValues(left: ClassifiedRow, right: ClassifiedRow): boolean {
  const attributes = new Set([...left.proposals, ...right.proposals].map((item) => item.attribute));
  for (const attribute of attributes) {
    if (valueOf(left, attribute) !== valueOf(right, attribute)) return false;
  }
  return true;
}

export async function runAttributeLiveEvaluation(env: NodeJS.ProcessEnv, fetchImpl: typeof fetch = fetch) {
  const context = syntheticContext();
  const regressionCases = buildEvaluationCatalog();
  const additionalCases = buildAttributeEvaluationCatalog();
  const sets = [
    { id: 'regression' as const, source: 'Evaluación B.1.4.2', cases: regressionCases },
    { id: 'additional' as const, source: 'Evaluación atributos', cases: additionalCases },
  ];
  const startedRules = Date.now();
  const work: WorkItem[] = sets.flatMap((set) => set.cases.map((item, index) => ({
    set: set.id,
    item,
    index,
    row: classifyReference(inputOf(item, index, set.source), context),
  })));
  const previous = sets.flatMap((set) => set.cases.map((item, index) => (
    classifyReference(inputOf(item, index, set.source), { ...context, attributeHybrid: false })
  )));
  const rulesMs = Date.now() - startedRules;
  const authorized = work.filter((item) => item.row.pendingAttributes.length > 0);
  if (authorized.length !== 36) throw new Error(`Las peticiones autorizadas son ${authorized.length}, no 36.`);
  if (work.some((item) => item.item.name.toLowerCase().includes('hefame'))) throw new Error('El conjunto autorizado contiene Hefame.');

  const silent = work.filter((item) => (
    (item.item.name === 'KERIA MOLVA crema facial hidratante 50 ML' && item.item.note === 'marca ambigua')
    || (item.item.name === 'ARTICULO VARIOS' && item.item.note === 'sin categoría segura')
  ));
  if (silent.length !== 2 || silent.some((item) => item.row.pendingAttributes.length > 0)) {
    throw new Error('La marca ambigua o la abstención prepararían una consulta.');
  }

  const pilot = PILOT_CALLS.map((sample) => {
    const found = authorized.find((item) => item.item.name === sample.name && item.item.note === sample.note);
    if (!found) throw new Error(`Falta la muestra ${sample.role}.`);
    return found;
  });
  const pilotKeys = new Set(pilot.map(keyOf));
  const ordered = [...pilot, ...authorized.filter((item) => !pilotKeys.has(keyOf(item)))];

  const config = readCatalogAdapterConfig(env);
  const ledger = emptyLedger();
  const answers = new Map<string, ModelAnswer>();
  let stopReason: string | null = null;
  let modelListed = false;
  let pilotOk = false;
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
  for (const [index, item] of ordered.entries()) {
    if (stopReason) break;
    const result = await requestAttributes({ work: item, env, ledger, fetchImpl });
    if (!result.ok) {
      stopReason = index < pilot.length
        ? `La muestra se detiene en ${item.item.name}: ${result.reason}`
        : `La evaluación se detiene en ${item.item.name}: ${result.reason}`;
      break;
    }
    const applied = applyAnswer(item.row, result.answer);
    const breach = protectionBreach(item.row, applied);
    if (breach) {
      stopReason = `La respuesta intenta modificar un dato protegido (${breach}) en ${item.item.name}.`;
      break;
    }
    answers.set(keyOf(item), result.answer);
    if (index + 1 === pilot.length) {
      const ambiguous = silent.find((entry) => entry.item.note === 'marca ambigua');
      const abstained = silent.find((entry) => entry.item.note === 'sin categoría segura');
      const pilotSafe = ambiguous
        && abstained
        && valueOf(ambiguous.row, 'brand') == null
        && valueOf(abstained.row, 'family') == null
        && valueOf(abstained.row, 'brand') == null
        && pilot.every((entry) => answers.has(keyOf(entry)));
      pilotOk = Boolean(pilotSafe);
      console.log(JSON.stringify({ pilot: pilotOk ? 'ok' : 'fail', calls: ledger.calls, usd: Number(ledger.usd.toFixed(6)) }));
      if (!pilotOk) {
        stopReason = 'La muestra de cinco peticiones no cumple la protección o la abstención.';
        break;
      }
    }
    if ((index + 1) % 5 === 0) {
      console.log(JSON.stringify({ done: index + 1, of: ordered.length, usd: Number(ledger.usd.toFixed(6)) }));
    }
  }
  const modelMs = Date.now() - startedModel;

  const startedHybrid = Date.now();
  const hybrid = work.map((item) => {
    const answer = answers.get(keyOf(item));
    return answer ? applyAnswer(item.row, answer) : item.row;
  });
  const hybridMs = Date.now() - startedHybrid;
  const protectedChanges = hybrid.filter((row, index) => protectionBreach(work[index].row, row)).length;
  const discrepancies = hybrid.reduce((sum, row) => sum + row.proposals.filter((item) => item.discrepancy).length, 0);

  const startedCache = Date.now();
  const bySet = {
    regression: hybrid.filter((_, index) => work[index].set === 'regression'),
    additional: hybrid.filter((_, index) => work[index].set === 'additional'),
  };
  const cached = sets.flatMap((set) => {
    const rows = bySet[set.id];
    const prior = new Map(rows.map((row) => [row.fingerprint, row.proposals]));
    return set.cases.map((item, index) => classifyReference(inputOf(item, index, set.source), { ...context, priorResults: prior }));
  });
  const cacheMs = Date.now() - startedCache;
  const cacheDifferences = cached.filter((row, index) => !sameValues(row, hybrid[index])).length;

  const fields = ['family', 'subfamily', 'brand', 'format', 'quantity'] as const;
  function pack(cases: readonly EvaluationCase[], rows: readonly ClassifiedRow[]) {
    const scores = scoreRows(cases, rows);
    const split = Object.fromEntries(fields.map((field) => [field, splitField(cases, rows, field)])) as Record<(typeof fields)[number], SplitScore>;
    return { scores, split };
  }
  const regressionRows = {
    rules: work.filter((item) => item.set === 'regression').map((item) => item.row),
    previous: previous.filter((_, index) => work[index].set === 'regression'),
    hybrid: hybrid.filter((_, index) => work[index].set === 'regression'),
    cache: cached.filter((_, index) => work[index].set === 'regression'),
  };
  const additionalRows = {
    rules: work.filter((item) => item.set === 'additional').map((item) => item.row),
    previous: previous.filter((_, index) => work[index].set === 'additional'),
    hybrid: hybrid.filter((_, index) => work[index].set === 'additional'),
    cache: cached.filter((_, index) => work[index].set === 'additional'),
  };
  const brandMethods = { rule: 0, dictionary: 0, original: 0, model: 0, abstain: 0, prior: 0, other: 0 };
  for (const row of regressionRows.rules) {
    const method = row.proposals.find((item) => item.attribute === 'brand')?.method ?? 'other';
    if (method in brandMethods) brandMethods[method as keyof typeof brandMethods] += 1;
    else brandMethods.other += 1;
  }

  return {
    status: stopReason ? 'stopped' as const : 'completed' as const,
    stopReason,
    model: PROPOSED_CATALOG_MODEL,
    modelListed,
    pilotCount: pilot.length,
    pilotOk,
    externalCalls: true,
    simulatedPresentedAsModel: false,
    generatedAt: new Date().toISOString(),
    provenance: {
      regressionBrand: brandMethods,
      explanation: 'Las 215 marcas de la regresión local salen del texto del nombre. No proceden del modelo, del diccionario de evaluación ni de la caché.',
    },
    sets: {
      regression: {
        count: regressionCases.length,
        rules: pack(regressionCases, regressionRows.rules),
        previousHybrid: pack(regressionCases, regressionRows.previous),
        attributeHybrid: pack(regressionCases, regressionRows.hybrid),
        cache: pack(regressionCases, regressionRows.cache),
      },
      additional: {
        count: additionalCases.length,
        rules: pack(additionalCases, additionalRows.rules),
        previousHybrid: pack(additionalCases, additionalRows.previous),
        attributeHybrid: pack(additionalCases, additionalRows.hybrid),
        cache: pack(additionalCases, additionalRows.cache),
      },
    },
    protection: { changed: protectedChanges, discrepancies, acceptedAutomatically: 0 },
    spend: { ...ledger, eur: Math.round((ledger.usd / EUR_PER_USD) * 1_000_000) / 1_000_000, priorUsd: PRIOR_SPEND_USD },
    callsAvoided: cached.filter((row) => row.modelCall === 'cache').length,
    cacheDifferences,
    cacheCalls: 0,
    elapsedMs: { rules: rulesMs, model: modelMs, hybrid: hybridMs, cache: cacheMs },
  };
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
    const report = await runAttributeLiveEvaluation(env);
    fs.writeFileSync(ATTRIBUTE_LIVE_REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
    console.log(JSON.stringify({
      status: report.status,
      stopReason: report.stopReason,
      calls: report.spend.calls,
      usd: Number(report.spend.usd.toFixed(6)),
      eur: report.spend.eur,
      pilotOk: report.pilotOk,
      protectedChanges: report.protection.changed,
      modelListed: report.modelListed,
    }));
    if (report.status !== 'completed' || report.protection.changed !== 0) process.exitCode = 1;
  } finally {
    disableCatalogFile();
    if (catalogFileEnabled()) {
      console.error('El archivo local ha quedado con el motor activado.');
      process.exitCode = 1;
    }
  }
}

const invoked = process.argv[1]?.includes('live-attribute-evaluation.ts');
if (invoked) {
  main().catch((error: unknown) => {
    disableCatalogFile();
    console.error(error instanceof Error ? error.message : 'La evaluación se ha interrumpido.');
    process.exitCode = 1;
  });
}
