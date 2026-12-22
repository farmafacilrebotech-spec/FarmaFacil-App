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
    assert.equal(isProductSeekingMessage('¿Tenéis agua micelar?'), true);
    assert.equal(isProductSeekingMessage('¿Tienes agua micelar?'), true);
    assert.equal(isProductSeekingMessage('Busco Vichy'), true);
    assert.equal(isProductSeekingMessage('preservativos'), true);
    assert.equal(isProductSeekingMessage('Busco Vichy'), true);
    assert.equal(isProductSeekingMessage('¿Tenéis promociones activas?'), false);
    assert.equal(isProductSeekingMessage('Quiero consultar al farmacéutico'), false);
    assert.equal(isProductSeekingMessage('¿Puedo hacer un pedido desde casa?'), false);
    assert.equal(isProductSeekingMessage('¿Cuál es vuestro horario?'), false);
  });

  it('extrae agua micelar como consulta de catálogo', () => {
    const qs = extractCatalogSearchQueries('¿Tenéis agua micelar?');
    assert.ok(qs.some((q) => /agua\s+micelar/i.test(q)));
    assert.equal(
      qs.some((q) => q.toLowerCase() === 'agua'),
      false
    );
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
