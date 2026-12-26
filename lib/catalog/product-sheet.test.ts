import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildProductSheet } from './product-sheet.ts';

describe('intelligent product sheet', () => {
  it('normalizes presentation and does not invent missing purpose', () => {
    const sheet = buildProductSheet({
      name: 'FF-TEST Agua micelar 500ML',
      format: '500ML',
      synonyms: ['solución micelar', 'Solución micelar'],
      searchTerms: ['solución micelar', 'limpiar la cara'],
    });
    assert.equal(sheet.identification.presentation, '500 ml');
    assert.equal(sheet.purpose, null);
    assert.deepEqual(sheet.synonyms, ['solución micelar']);
    assert.deepEqual(sheet.searchTerms, ['limpiar la cara']);
    assert.ok(sheet.warnings.some((item) => item.includes('Finalidad no documentada')));
    assert.ok(sheet.warnings.some((item) => item.includes('presentación ya figura')));
  });
});
