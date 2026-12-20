import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  extractCatalogSearchQueries,
  isProductSeekingMessage,
  sanitizeSearchLiteral,
} from './product-intent.ts';

describe('product intent', () => {
  it('detecta consultas de producto típicas', () => {
    assert.equal(
      isProductSeekingMessage('Busco una crema hidratante para piel seca'),
      true
    );
    assert.equal(
      isProductSeekingMessage('¿Tenéis protector solar infantil?'),
      true
    );
    assert.equal(
      isProductSeekingMessage('¿Qué horario tenéis los domingos?'),
      false
    );
    assert.equal(isProductSeekingMessage('Vichy'), true);
    assert.equal(
      isProductSeekingMessage('Muéstrame todos los productos de Vichy'),
      true
    );
    assert.equal(isProductSeekingMessage('crema de Avène'), true);
    assert.equal(isProductSeekingMessage('ISDIN'), true);
    assert.equal(isProductSeekingMessage('La Roche-Posay'), true);
    assert.equal(isProductSeekingMessage('agua micelar'), true);
  });

  it('prioriza la marca en la consulta de catálogo', () => {
    const qs = extractCatalogSearchQueries(
      'Muéstrame todos los productos de Vichy'
    );
    assert.equal(qs[0]?.toLowerCase().includes('vichy'), true);
  });

  it('extrae consultas literales sin comodines SQL', () => {
    const qs = extractCatalogSearchQueries(
      'Busco una crema hidratante para piel seca'
    );
    assert.ok(qs.length >= 1);
    assert.ok(qs.some((q) => /hidrat/i.test(q)));
    for (const q of qs) {
      assert.equal(q.includes('%'), false);
      assert.equal(q.includes('_'), false);
    }
  });

  it('sanitiza literales peligrosos', () => {
    assert.equal(sanitizeSearchLiteral('a%b_c\\d').includes('%'), false);
    assert.equal(sanitizeSearchLiteral('x').length, 0);
  });
});
