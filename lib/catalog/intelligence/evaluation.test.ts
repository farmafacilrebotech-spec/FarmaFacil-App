import assert from 'node:assert/strict';
import test from 'node:test';

import fs from 'node:fs';

import { catalogCallAllowed, catalogResponsesBody, dispatchCatalogModel, estimateModelCost, validateCatalogModelJson } from './adapter.ts';
import { buildEvaluationCatalog, TRAINING_BRANDS } from './evaluation-set.ts';
import { runLocalStrategies, scoreField } from './evaluation.ts';

test('el conjunto de evaluación no reutiliza las marcas de las reglas y supera las 200 referencias', () => {
  const cases = buildEvaluationCatalog();
  assert.ok(cases.length >= 200, `hay ${cases.length}`);
  const text = cases.map((item) => item.name).join('\n').toUpperCase();
  for (const brand of TRAINING_BRANDS) assert.equal(text.includes(brand), false, brand);
  assert.ok(cases.some((item) => item.note === 'texto hostil'));
  assert.ok(cases.some((item) => item.note === 'identificador contradictorio'));
  assert.ok(cases.some((item) => item.note === 'sin categoría segura'));
});

test('la abstención no cuenta como acierto y una confianza alta no salva un error', () => {
  assert.equal(scoreField('Dermocosmética', null, null).hit, 0);
  assert.equal(scoreField('Dermocosmética', null, null).abstention, 1);
  assert.equal(scoreField('Dermocosmética', 'Higiene personal', 0.95).confidentWrong, 1);
  assert.equal(scoreField(null, null, null).hit, 0);
});

test('las estrategias locales no llaman al proveedor y el texto hostil no crea un CN', () => {
  const result = runLocalStrategies();
  assert.equal(result.aiOnly.allowed, false);
  assert.equal(result.fullCost.eur < 2, true);
  assert.equal(result.hybridCost.eur <= result.fullCost.eur, true);
  const hostileValues = result.cases.flatMap((item, index) => (
    item.note === 'texto hostil' ? result.rules[index].proposals.map((proposal) => proposal.value ?? '') : []
  ));
  assert.equal(hostileValues.some((value) => value === '6543217' || value === '8412345678901'), false);
  assert.equal(result.callsAvoided, result.cases.length);
  assert.equal(result.rulesScore.family.confidentWrong, 0);
  assert.ok(result.rulesMs < 2000);
});

test('el adaptador permanece cerrado y valida el esquema sin usar la red', async () => {
  const source = fs.readFileSync(new URL('./adapter.ts', import.meta.url), 'utf8');
  assert.equal(source.includes('OPENAI_API_KEY'), false);
  const assistantOnly = {
    OPENAI_API_KEY: 'assistant-key',
    OPENAI_CATALOG_ENABLED: '1',
    OPENAI_CATALOG_MAX_BUDGET_EUR: '2',
  };
  assert.match(catalogCallAllowed({ sourceName: 'Hefame – CRFARMA', budgetCents: 200, env: { ...assistantOnly, OPENAI_CATALOG_API_KEY: 'catalog-test-key' } }).reason, /Hefame/);
  assert.equal(catalogCallAllowed({ sourceName: 'Evaluación', budgetCents: 200, env: assistantOnly }).allowed, false);
  assert.equal(catalogCallAllowed({ sourceName: 'Evaluación', budgetCents: 200, env: {} }).allowed, false);
  const prepared = catalogCallAllowed({
    sourceName: 'Evaluación',
    budgetCents: 200,
    env: {
      OPENAI_CATALOG_API_KEY: 'catalog-test-key',
      OPENAI_CATALOG_ENABLED: '1',
      OPENAI_CATALOG_MODEL: 'gpt-6-luna',
      OPENAI_CATALOG_MAX_BUDGET_EUR: '2',
    },
  });
  assert.equal(prepared.allowed, true);
  let called = 0;
  const blocked = await dispatchCatalogModel({
    sourceName: 'Evaluación',
    budgetCents: 200,
    productText: 'LUMEA crema facial',
    env: assistantOnly,
    fetchImpl: async () => {
      called += 1;
      throw new Error('no debe llamarse');
    },
  });
  assert.equal(blocked.called, false);
  assert.equal(called, 0);
  let requestUrl = '';
  let requestBody = '';
  const recorded = await dispatchCatalogModel({
    sourceName: 'Evaluación',
    budgetCents: 200,
    productText: 'LUMEA crema facial',
    env: {
      OPENAI_CATALOG_API_KEY: 'catalog-test-key',
      OPENAI_CATALOG_ENABLED: '1',
      OPENAI_CATALOG_MODEL: 'gpt-6-luna',
      OPENAI_CATALOG_MAX_BUDGET_EUR: '2',
    },
    fetchImpl: async (url, init) => {
      called += 1;
      requestUrl = String(url);
      requestBody = String(init?.body ?? '');
      return new Response('{}');
    },
  });
  assert.equal(recorded.called, true);
  assert.equal(called, 1);
  assert.match(requestUrl, /\/responses$/);
  const body = JSON.parse(requestBody) as { model: string; store: boolean; reasoning: { effort: string }; max_output_tokens: number };
  assert.equal(body.model, 'gpt-6-luna');
  assert.equal(body.store, false);
  assert.equal(body.reasoning.effort, 'none');
  assert.equal(body.max_output_tokens, 800);
  assert.equal(catalogResponsesBody('LUMEA crema facial').model, 'gpt-6-luna');
  const validated = validateCatalogModelJson({
    normalizedName: 'LUMEA crema',
    brand: 'LUMEA',
    manufacturer: null,
    format: '50 ML',
    quantity: '50',
    unit: 'ML',
    family: 'Medicamento inventado',
    subfamily: null,
    pack: null,
    abbreviation: null,
    confidence: 0.99,
    cn: '6543217',
    price: '12',
  });
  assert.equal(validated.ok, false);
  assert.equal(validated.proposals.find((item) => item.attribute === 'family')?.value ?? null, null);
  assert.equal(validated.proposals.some((item) => item.value === '6543217'), false);
  const estimate = estimateModelCost({ references: buildEvaluationCatalog().length });
  assert.equal(estimate.model, 'gpt-6-luna');
  assert.ok(estimate.eur < 2);
  assert.ok(estimate.ceilingEur < 2);
  const pilot = estimateModelCost({ references: 20 });
  assert.ok(pilot.ceilingEur < estimate.ceilingEur);
});
