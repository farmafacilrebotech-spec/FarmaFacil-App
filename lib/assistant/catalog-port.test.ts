import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { formatAssistantCatalogPortForPrompt } from './catalog-port.ts';

describe('catalog port prompt', () => {
  it('no inventa productos si la lista está vacía', () => {
    const text = formatAssistantCatalogPortForPrompt([]);
    assert.match(text, /sin coincidencias/i);
    assert.match(text, /No inventes/i);
  });

  it('indica coincidencias sin enumerar productos ni precios', () => {
    const text = formatAssistantCatalogPortForPrompt([
      {
        id: '1',
        name: 'Crema hidratante',
        brand: 'Demo',
        price: null,
        stock: null,
        available: true,
        canAddToCart: false,
      },
    ]);
    assert.match(text, /1 coincidencia/);
    assert.match(text, /tarjetas/i);
    assert.equal(text.includes('Crema hidratante'), false);
    assert.equal(text.includes('*'), false);
  });
});
