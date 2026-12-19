import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  orderLineAmountParts,
  orderLineUnitHint,
} from './order-line-amount-display.ts';

describe('orderLineAmountParts', () => {
  it('caso 0192: 2× 7,93 € → importe de línea 15,86 €', () => {
    const p = orderLineAmountParts({
      quantity: 2,
      unitPrice: 7.93,
      lineTotal: 15.86,
    });
    assert.equal(p.showUnitBreakdown, true);
    assert.equal(p.unitPrice, 7.93);
    assert.equal(p.lineTotal, 15.86);
  });

  it('qty 1 no pide desglose unitario', () => {
    assert.equal(
      orderLineAmountParts({ quantity: 1, unitPrice: 7.93, lineTotal: 7.93 })
        .showUnitBreakdown,
      false
    );
  });
});

describe('orderLineUnitHint', () => {
  it('formatea / ud. solo con qty > 1', () => {
    assert.equal(
      orderLineUnitHint({ quantity: 2, unitPrice: 7.93 }, (n) => `${n.toFixed(2)} €`),
      '7.93 € / ud.'
    );
    assert.equal(
      orderLineUnitHint({ quantity: 1, unitPrice: 7.93 }, (n) => `${n} €`),
      null
    );
  });
});
