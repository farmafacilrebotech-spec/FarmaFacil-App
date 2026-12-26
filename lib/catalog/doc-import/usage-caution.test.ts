import assert from 'node:assert/strict';
import { test } from 'node:test';

import { extractPurpose, extractUsage } from './enrich-fields.ts';

test('a precaution is never cut into an instruction', () => {
  assert.equal(extractUsage('Complemento ficticio. Consulte a un profesional antes de usarlo durante el embarazo o la lactancia.'), null);
  assert.equal(extractUsage('No utilizar en menores de 3 años. Aplicar por la noche sobre la piel limpia.'), 'Aplicar por la noche sobre la piel limpia.');
  assert.equal(extractPurpose('No apto para menores de 12 años sin supervisión.'), null);
});

test('usage is kept whole', () => {
  const sun = 'Extender sobre rostro y cuello secos antes de la exposición y renovar según la etiqueta.';
  assert.equal(extractUsage(sun), sun);
  const long = `Aplicar sobre la piel limpia ${'con un masaje suave '.repeat(12)}y dejar actuar.`;
  assert.equal(extractUsage(long), long);
});
