import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  futureChannelMatrix,
  natureFromOfficialSource,
} from './medicine-channel-policy.ts';

describe('medicine architecture', () => {
  it('reads regulatory nature only from official sources', () => {
    assert.equal(natureFromOfficialSource({ source: 'AEMPS_CIMA', receta: false, prescriptionConditions: 'Sin Receta' }), 'OTC');
    assert.equal(natureFromOfficialSource({ source: 'AEMPS_CIMA', receta: true, prescriptionConditions: 'Medicamento Sujeto A Prescripción Médica' }), 'PRESCRIPTION');
    assert.equal(natureFromOfficialSource({ source: 'AEMPS_CIMA', receta: true, prescriptionConditions: 'Uso Hospitalario' }), 'SPECIAL_DISPENSING');
    assert.equal(natureFromOfficialSource({ source: 'NONE', regulatoryClass: 'PRESCRIPTION' }), 'UNKNOWN');
  });

  it('leaves every future channel and function closed', () => {
    for (const functions of Object.values(futureChannelMatrix())) {
      assert.equal(Object.keys(functions).length, 8);
      assert.ok(Object.values(functions).every((state) => state === 'closed_until_legal_review'));
    }
  });
});
