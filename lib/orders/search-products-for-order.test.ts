import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  escapeIlikeFragment,
  normalizeProductSearchQuery,
} from './search-products-for-order-query.ts';

describe('normalizeProductSearchQuery', () => {
  it('recorta y colapsa espacios', () => {
    assert.equal(normalizeProductSearchQuery('  ibup  400  '), 'ibup 400');
  });

  it('limita longitud', () => {
    assert.equal(normalizeProductSearchQuery('x'.repeat(100)).length, 80);
  });
});

describe('escapeIlikeFragment', () => {
  it('elimina comodines peligrosos', () => {
    assert.equal(escapeIlikeFragment('a%b_c,d'), 'abcd');
  });
});
