import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  buildProductDrafts,
  suggestProductColumnMapping,
} from './product-import.ts';

describe('importación reconoce la taxonomía oficial', () => {
  it('Categoría FarmaFácil no se confunde con la familia de origen', () => {
    const headers = [
      'Producto',
      'Código interno / SKU',
      'PVP',
      'Stock (opcional)',
      'Categoría FarmaFácil',
      'Familia / grupo de origen',
    ];
    const mapping = suggestProductColumnMapping(headers);
    assert.equal(mapping.category, 4);
    assert.equal(mapping.sourceFamily, 5);

    const [draft] = buildProductDrafts(
      {
        headers,
        rows: [
          [
            'Limpiador facial suave',
            'FF-PF-001',
            '4,50',
            '3',
            'Dermocosmetica',
            'Limpieza facial',
          ],
        ],
      },
      mapping
    );
    assert.equal(draft?.category, 'Dermocosmética');
    assert.equal(draft?.sourceFamily, 'Limpieza facial');
  });

  it('el nombre antiguo del maestro pasa a la categoría oficial', () => {
    const headers = ['Producto', 'SKU', 'Familia / grupo de origen'];
    const mapping = suggestProductColumnMapping(headers);
    const [draft] = buildProductDrafts(
      {
        headers,
        rows: [['Crema de manos', 'FF-PF-002', 'Cuidado facial']],
      },
      mapping
    );
    assert.equal(draft?.category, 'Dermocosmética');
  });
});
