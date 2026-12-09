import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  computePurchaseLineNet,
  isEffectiveCustomerPurchase,
  purchaseReturnLabel,
} from './purchases.ts';

describe('isEffectiveCustomerPurchase', () => {
  it('solo delivered + paid/waived/refunded', () => {
    assert.equal(
      isEffectiveCustomerPurchase({
        orderStatus: 'delivered',
        paymentStatus: 'paid',
      }),
      true
    );
    assert.equal(
      isEffectiveCustomerPurchase({
        orderStatus: 'delivered',
        paymentStatus: 'waived',
      }),
      true
    );
    assert.equal(
      isEffectiveCustomerPurchase({
        orderStatus: 'delivered',
        paymentStatus: 'refunded',
      }),
      true
    );
    assert.equal(
      isEffectiveCustomerPurchase({
        orderStatus: 'ready',
        paymentStatus: 'paid',
      }),
      false
    );
    assert.equal(
      isEffectiveCustomerPurchase({
        orderStatus: 'cancelled',
        paymentStatus: 'paid',
      }),
      false
    );
    assert.equal(
      isEffectiveCustomerPurchase({
        orderStatus: 'delivered',
        paymentStatus: 'unpaid',
      }),
      false
    );
  });
});

describe('computePurchaseLineNet', () => {
  it('calcula neto y estado de devolución', () => {
    assert.deepEqual(
      computePurchaseLineNet({
        quantity: 3,
        returnedQuantity: 1,
        unitPrice: 10,
      }),
      { netQuantity: 2, netAmount: 20, returnState: 'partial' }
    );
    assert.deepEqual(
      computePurchaseLineNet({
        quantity: 2,
        returnedQuantity: 2,
        unitPrice: 5.5,
      }),
      { netQuantity: 0, netAmount: 0, returnState: 'total' }
    );
    assert.deepEqual(
      computePurchaseLineNet({
        quantity: 1,
        returnedQuantity: 0,
        unitPrice: 4.2,
      }),
      { netQuantity: 1, netAmount: 4.2, returnState: 'none' }
    );
  });

  it('purchaseReturnLabel', () => {
    assert.equal(purchaseReturnLabel('partial'), 'Devolución parcial');
    assert.equal(purchaseReturnLabel('total'), 'Devuelto');
    assert.equal(purchaseReturnLabel('none'), null);
  });
});
