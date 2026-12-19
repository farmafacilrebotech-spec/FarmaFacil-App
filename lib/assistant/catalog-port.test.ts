import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { formatAssistantCatalogPortForPrompt } from './catalog-port.ts';

describe('catalog port prompt', () => {
  it('no inventa productos si la lista está vacía', () => {
    const text = formatAssistantCatalogPortForPrompt([]);
    assert.match(text, /sin coincidencias/i);
    assert.match(text, /No inventes/i);
  });

  it('lista productos autorizados sin inventar stock nulo', () => {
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
    assert.match(text, /Crema hidratante/);
    assert.match(text, /precio=confirmar/);
    assert.match(text, /stock=no mostrar/);
  });
});
