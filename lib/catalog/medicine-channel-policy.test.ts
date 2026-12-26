import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  aiMustNotAssignRegulatoryClass,
  currentPublicRestrictionsRemain,
  futureChannelMatrix,
  keepMedicineReferences,
  natureFromOfficialSource,
} from './medicine-channel-policy.ts';
import { progressiveClassificationPlan } from './master-classification-plan.ts';

describe('medicine architecture', () => {
  it('reads regulatory nature only from official sources', () => {
    assert.equal(natureFromOfficialSource({ source: 'AEMPS_CIMA', receta: false, prescriptionConditions: 'Sin Receta' }), 'OTC');
    assert.equal(natureFromOfficialSource({ source: 'AEMPS_CIMA', receta: true, prescriptionConditions: 'Medicamento Sujeto A Prescripción Médica' }), 'PRESCRIPTION');
    assert.equal(natureFromOfficialSource({ source: 'AEMPS_CIMA', receta: true, prescriptionConditions: 'Uso Hospitalario' }), 'SPECIAL_DISPENSING');
    assert.equal(natureFromOfficialSource({ source: 'NONE', regulatoryClass: 'PRESCRIPTION' }), 'UNKNOWN');
    assert.equal(aiMustNotAssignRegulatoryClass(), true);
  });

  it('keeps public circuits closed and all references', () => {
    assert.deepEqual(currentPublicRestrictionsRemain(), {
      catalog: false, cart: false, assistant: false, orders: false, payments: false,
    });
    assert.equal(futureChannelMatrix().pharmacy_qr.visibility, 'closed_until_legal_review');
    assert.equal(keepMedicineReferences(), true);
    assert.equal(progressiveClassificationPlan().executed, false);
    assert.equal(progressiveClassificationPlan().conservation.massClassificationExecuted, false);
  });
});
