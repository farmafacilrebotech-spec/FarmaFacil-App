import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { mapConfirmKioskLinePricesPayload } from './confirm-kiosk-line-prices-map.ts';

describe('mapConfirmKioskLinePricesPayload', () => {
  const okBody = {
    status: 'ok',
    unchanged: false,
    order_id: 'bda60631-2df5-4c46-acc0-a500ff1cb888',
    order_status: 'pending_payment',
    payment_status: 'unpaid',
    total_amount: 4.5,
    changed_lines: 2,
    amount_confirmed: true,
    pending_product_names: [],
    updated_at: '2026-11-27T10:00:00+00',
  };

  it('ok desde objeto y desde string JSON', () => {
    for (const input of [okBody, JSON.stringify(okBody)]) {
      const r = mapConfirmKioskLinePricesPayload(input);
      assert.equal(r.ok, true);
      if (!r.ok) return;
      assert.equal(r.totalAmount, 4.5);
      assert.equal(r.changedLines, 2);
      assert.equal(r.amountConfirmed, true);
      assert.deepEqual(r.pendingProductNames, []);
      assert.equal(r.updatedAt, '2026-11-27T10:00:00+00');
    }
  });

  it('unchanged idempotente', () => {
    const r = mapConfirmKioskLinePricesPayload({ ...okBody, unchanged: true });
    assert.equal(r.ok && r.unchanged, true);
  });

  it('errores conocidos', () => {
    const conc = mapConfirmKioskLinePricesPayload({
      status: 'concurrent_modification',
      updated_at: '2026-11-27T11:00:00+00',
    });
    assert.equal(conc.ok, false);
    if (conc.ok) return;
    assert.equal(conc.code, 'concurrent_modification');
    assert.equal(conc.updatedAt, '2026-11-27T11:00:00+00');

    const nk = mapConfirmKioskLinePricesPayload({ status: 'not_kiosk_order' });
    assert.equal(nk.ok === false && nk.code, 'not_kiosk_order');

    const amount = mapConfirmKioskLinePricesPayload({ status: 'invalid_amount' });
    assert.equal(amount.ok === false && amount.code, 'invalid_amount');
  });

  it('payload ilegible → unknown', () => {
    const r = mapConfirmKioskLinePricesPayload('<<<');
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.equal(r.code, 'unknown');
  });
});
