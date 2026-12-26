import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildProductSheet, describeHistory, sheetFromReviewRow } from './product-sheet.ts';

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

  it('shows recorded events and never a decimal split in two terms', () => {
    const event = { at: '2026-12-26T09:00:00.000Z', kind: 'change' as const, field: 'usageHint', before: 'texto erróneo', after: null, source: 'Documento original', reason: null, author: 'Pilar' };
    assert.deepEqual(describeHistory([event]), [
      { at: event.at, action: 'Modo de empleo: «texto erróneo» → vacío. Fuente: Documento original', author: 'Pilar' },
    ]);
    const sheet = sheetFromReviewRow(
      { name: 'FF-TEST gel 11,6 mg/g', format: '60 g', keywords: 'gel 11,6 mg/g, antiinflamatorio' },
      { images: [], locator: null, textRights: null, imageRights: null, history: [event] }
    );
    assert.deepEqual(sheet.searchTerms, ['gel 11,6 mg/g', 'antiinflamatorio']);
    assert.equal(sheet.identification.parts.concentration, '11,6 mg/g');
    assert.equal(sheet.identification.parts.content, '60 g');
    assert.equal(sheet.history.length, 1);
  });
});
