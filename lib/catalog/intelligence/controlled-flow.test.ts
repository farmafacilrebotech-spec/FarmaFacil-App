import assert from 'node:assert/strict';
import test from 'node:test';

import { FLOW_STEPS, storedStatus } from './automation-policy.ts';
import {
  assertRightsStayClosed,
  cancelRunner,
  createRunner,
  loadControlledFixture,
  parseControlledCsv,
  pauseRunner,
  previewControlledFile,
  resumeRunner,
  stepRunner,
} from './controlled-flow.ts';
import { automaticEnrichmentEnabled } from './engine.ts';
import { keepProtected, isProtectedProposal } from './protection.ts';
import { proposal } from './schema.ts';
import { syntheticContext } from './synthetic-set.ts';

const csv = loadControlledFixture(new URL('../../../docs/catalog/b144/catalogo-sintetico-b144.csv', import.meta.url));

test('la política no acredita una marca textual ni aprueba por confianza', () => {
  const textual = storedStatus(proposal({
    attribute: 'brand',
    value: 'NUBEL',
    evidence: 'La marca NUBEL aparece escrita en el nombre.',
    method: 'rule',
    source: 'nombre del producto',
    observedAt: '2026-12-02T00:00:00.000Z',
  }));
  assert.equal(textual.status, 'pending');
  const confident = storedStatus({
    ...proposal({
      attribute: 'family',
      value: 'Propuesta simulada',
      evidence: 'Simulación identificada.',
      method: 'model',
      source: 'simulacion',
      observedAt: '2026-12-02T00:00:00.000Z',
    }),
    confidence: 0.99,
  });
  assert.equal(confident.status, 'pending');
  assert.equal(confident.lane, 'ai');
  const format = storedStatus(proposal({
    attribute: 'format',
    value: '250 ML',
    evidence: '250 ML',
    method: 'rule',
    source: 'texto',
    observedAt: '2026-12-02T00:00:00.000Z',
  }));
  assert.equal(format.status, 'automatic');
  assert.equal(automaticEnrichmentEnabled(), false);
  assert.equal(assertRightsStayClosed(), true);
  assert.equal(FLOW_STEPS.length, 13);
});

test('un valor histórico sin marca persistida sigue protegido', () => {
  const historical = proposal({
    attribute: 'brand',
    value: 'NUBEL',
    evidence: 'Resuelto antes de guardar la marca.',
    method: 'rule',
    source: 'nombre del producto',
    observedAt: '2026-11-27T00:00:00.000Z',
  });
  historical.protected = false;
  assert.equal(isProtectedProposal(historical), true);
  const kept = keepProtected(historical, 'OTRA');
  assert.equal(kept.value, 'NUBEL');
  assert.equal(kept.protected, true);
  assert.equal(historical.protected, false);
});

test('el archivo sintético reduce las tareas y aísla las dos farmacias', () => {
  const context = syntheticContext();
  const first = previewControlledFile(csv, context);
  const second = previewControlledFile(csv, context, new Set(first.items.map((item) => `${item.pharmacyId}|${item.fingerprint}`)));
  assert.equal(parseControlledCsv(csv).length, 20);
  assert.equal(first.rows, 20);
  assert.equal(first.duplicates, 2);
  assert.equal(first.products, 18);
  assert.equal(first.externalCalls, 0);
  assert.equal(first.measuredCents, 0);
  assert.equal(first.incorporation, 'bloqueada');
  assert.ok(first.reviewAttributes < first.attributes);
  assert.equal(first.blockedProducts, 2);
  assert.equal(first.aiProducts, 2);
  assert.equal(second.products, 0);
  assert.equal(second.reviewAttributes, 0);
  const norte = first.pharmacies.find((item) => item.id === 'Farmacia sintética Norte');
  const sur = first.pharmacies.find((item) => item.id === 'Farmacia sintética Sur');
  assert.ok(norte && sur);
  assert.notDeepEqual(norte.prices, sur.prices);
  const known = first.items.find((item) => item.name === 'DUSOL FPS 50 50 ML' && item.pharmacyId === norte.id);
  assert.equal(known?.recognized, true);
  assert.equal(known?.priceCents, 1099);
  const medicine = first.items.find((item) => item.name === 'IBUPROFENO 400 MG');
  assert.equal(medicine?.blocked, true);
  assert.equal(medicine?.decisions.every((item) => item.status !== 'automatic'), true);
});

test('el lote se pausa, se reanuda, se cancela y no duplica tareas', () => {
  const keys = ['a', 'b', 'c', 'd', 'e'];
  let state = createRunner(keys.length);
  state = stepRunner({ state, keys, batchSize: 2, budgetCents: 100, otherRunning: false, failAt: null });
  assert.equal(state.partial, 2);
  assert.equal(state.status, 'queued');
  state = pauseRunner(state);
  const paused = stepRunner({ state, keys, batchSize: 2, budgetCents: 100, otherRunning: false, failAt: null });
  assert.equal(paused.checkpoint, 2);
  state = stepRunner({ state: resumeRunner(paused), keys, batchSize: 2, budgetCents: 100, otherRunning: true, failAt: null });
  assert.equal(state.error, 'intelligence_concurrency_limit');
  state = stepRunner({ state: resumeRunner(state), keys, batchSize: 2, budgetCents: 100, otherRunning: false, failAt: 2 });
  assert.equal(state.partial, 2);
  state = stepRunner({ state: resumeRunner(state), keys, batchSize: 2, budgetCents: 100, otherRunning: false, failAt: null });
  state = stepRunner({ state, keys, batchSize: 2, budgetCents: 100, otherRunning: false, failAt: null });
  assert.equal(state.status, 'completed');
  assert.deepEqual(state.tasks, keys);
  const again = stepRunner({ state, keys, batchSize: 2, budgetCents: 100, otherRunning: false, failAt: null });
  assert.equal(again.tasks.length, keys.length);
  const cancelled = cancelRunner(createRunner(keys.length));
  assert.equal(stepRunner({ state: cancelled, keys, batchSize: 2, budgetCents: 100, otherRunning: false, failAt: null }).status, 'cancelled');
  const poor = stepRunner({ state: createRunner(1), keys: ['a'], batchSize: 1, budgetCents: 0, otherRunning: false, failAt: null });
  assert.equal(poor.error, 'intelligence_budget_required');
});
