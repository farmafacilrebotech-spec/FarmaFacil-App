import assert from 'node:assert/strict';
import test from 'node:test';

import {
  attributeApplicability,
  autoSelectable,
  eurosToBudgetCents,
  formatEuroAmount,
  provenanceOf,
  reviewAllowed,
  reviewCells,
  samePendingProposal,
} from './presentation.ts';

test('un coste real inferior al céntimo no se muestra como cero', () => {
  assert.equal(formatEuroAmount(0.001827), '0,001827 €');
  assert.equal(formatEuroAmount(0.0176), '0,0176 €');
  assert.equal(formatEuroAmount(0), '0,00 €');
  assert.equal(formatEuroAmount(1.5), '1,50 €');
});

test('no se acepta un atributo vacío, desconocido, no aplicable o incompatible', () => {
  assert.equal(reviewAllowed({ value: null, applicability: 'desconocido', method: 'rule', protected: true, discrepancy: null }), false);
  assert.equal(reviewAllowed({ value: null, applicability: 'no_aplicable', method: 'abstain', protected: false, discrepancy: null }), false);
  assert.equal(reviewAllowed({
    value: 'Inventada',
    applicability: 'propuesto',
    method: 'model',
    protected: true,
    discrepancy: 'Inventada',
  }), false);
  assert.equal(reviewAllowed({
    value: 'NUBEL',
    applicability: 'propuesto',
    method: 'rule',
    protected: true,
    discrepancy: null,
  }), true);
});

test('la caché no sustituye al método original y un euro son cien céntimos', () => {
  assert.deepEqual(provenanceOf('prior', 'Recuperado de la caché. La marca NUBEL aparece escrita en el nombre.'), {
    obtainedBy: 'Reglas',
    fromCache: true,
  });
  assert.deepEqual(provenanceOf('prior', 'Recuperado de la caché.'), {
    obtainedBy: 'Origen histórico no registrado',
    fromCache: true,
  });
  assert.equal(provenanceOf('prior', 'Recuperado de la caché. Marca presente en el texto: DUSOL.').obtainedBy, 'Reglas');
  assert.equal(provenanceOf('prior', 'Recuperado de la caché. 50 ML').obtainedBy, 'Origen histórico no registrado');
  assert.equal(attributeApplicability({
    attribute: 'genericType',
    value: null,
    family: null,
    evidence: 'Ningún tipo FF-GEN coincide con el texto.',
  }), 'desconocido');
  assert.equal(autoSelectable({
    value: 'NUBEL',
    applicability: 'propuesto',
    method: 'rule',
    protected: true,
    discrepancy: null,
    status: 'pending',
  }), false);
  assert.deepEqual(reviewCells({ method: 'rule', value: 'NUBEL', discrepancy: null }).kind, 'reglas');
  assert.deepEqual(reviewCells({ method: 'model', value: null, discrepancy: null }).kind, 'ninguna');
  assert.equal(eurosToBudgetCents(1), 100);
  assert.equal(eurosToBudgetCents(0), null);
});

test('la repetición idéntica no abre otra tarea y el nombre no fusiona productos', () => {
  const pending = {
    fingerprint: 'abc',
    attribute: 'family',
    scope: 'global',
    sourceName: 'Conjunto sintético B.1.4.1',
    value: 'Dermocosmética',
    status: 'pending',
  };
  assert.equal(samePendingProposal(pending, pending), true);
  assert.equal(samePendingProposal(pending, { ...pending, fingerprint: 'otro' }), false);
  assert.equal(attributeApplicability({ attribute: 'subfamily', value: null, family: 'Nutrición' }), 'no_aplicable');
  assert.equal(attributeApplicability({ attribute: 'subfamily', value: null, family: 'Dermocosmética' }), 'desconocido');
});
