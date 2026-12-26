import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  applyValidatedRules,
  correctionDoesNotTrainExternalModels,
  decideRule,
  emptyCorrectionStore,
  matchApprovedRule,
  proposeRuleFromExample,
  recordManualCorrection,
} from './correction-rules.ts';

describe('manual correction reuse', () => {
  it('records a correction as an example and does not create a universal rule', () => {
    const recorded = recordManualCorrection(emptyCorrectionStore(), {
      productId: 'p1',
      productName: 'FF-TEST Crema',
      brand: 'Marca Ficticia',
      laboratory: 'Lab Ficticio',
      range: 'Gama Ficticia',
      field: 'subcategory',
      previousValue: 'Hidratación facial',
      newValue: 'Cuidado antiedad',
      evidence: 'Descripción ficticia de signos de la edad',
      author: 'SuperAdmin',
      at: '2026-12-24T08:00:00Z',
      reason: 'Prueba local',
    });
    assert.equal(recorded.store.corrections.length, 1);
    assert.equal(recorded.store.examples.length, 1);
    assert.equal(recorded.store.rules.length, 0);
    assert.equal(correctionDoesNotTrainExternalModels(), true);
  });

  it('requires approval and explicit scope before reuse', () => {
    let store = recordManualCorrection(emptyCorrectionStore(), {
      productId: 'p1',
      productName: 'FF-TEST Crema',
      brand: 'Marca Ficticia',
      laboratory: 'Lab Ficticio',
      range: null,
      field: 'subcategory',
      previousValue: 'Hidratación facial',
      newValue: 'Piel grasa y tendencia acneica',
      evidence: 'Seborregulador ficticio',
      author: 'SuperAdmin',
      at: '2026-12-24T08:00:00Z',
      reason: null,
    }).store;
    const proposed = proposeRuleFromExample(store, {
      exampleId: store.examples[0].id,
      scope: 'brand',
      author: 'SuperAdmin',
      at: '2026-12-24T08:01:00Z',
    });
    store = proposed.store;
    assert.equal(matchApprovedRule(store, { brand: 'Marca Ficticia', field: 'subcategory' }), null);
    store = decideRule(store, proposed.rule.id, 'approved');
    const applied = applyValidatedRules(store, {
      productId: 'p2',
      brand: 'Marca Ficticia',
      laboratory: 'Lab Ficticio',
      subcategory: 'Hidratación facial',
    });
    assert.equal(applied.subcategory, 'Piel grasa y tendencia acneica');
    store = decideRule(store, proposed.rule.id, 'reverted');
    assert.equal(matchApprovedRule(store, { brand: 'Marca Ficticia', field: 'subcategory' }), null);
  });

  it('does not allow a general rule without a reason', () => {
    const store = recordManualCorrection(emptyCorrectionStore(), {
      productId: 'p1',
      productName: 'FF-TEST',
      brand: null,
      laboratory: null,
      range: null,
      field: 'category',
      previousValue: null,
      newValue: 'Dermocosmética',
      evidence: null,
      author: 'SuperAdmin',
      at: '2026-12-24T08:00:00Z',
      reason: null,
    }).store;
    assert.throws(() => proposeRuleFromExample(store, {
      exampleId: store.examples[0].id,
      scope: 'general',
      author: 'SuperAdmin',
      at: '2026-12-24T08:01:00Z',
    }), /general_rule_requires_reason/);
  });
});
