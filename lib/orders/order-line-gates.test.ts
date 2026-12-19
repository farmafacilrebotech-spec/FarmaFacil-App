import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  canModifyOrderLines,
  canRegisterOrderReturn,
  canValuateKioskLines,
} from './order-line-gates.ts';

const o = (source: string, status: string, paymentStatus: string) => ({
  source,
  status,
  paymentStatus,
});

describe('gates de acciones del panel', () => {
  it('valoración kiosko: solo kiosko sin cobrar y vivo', () => {
    assert.equal(canValuateKioskLines(o('kiosk', 'pending_payment', 'unpaid')), true);
    assert.equal(canValuateKioskLines(o('kiosk', 'preparing', 'pending_confirmation')), true);
    assert.equal(canValuateKioskLines(o('kiosk', 'ready', 'paid')), false);
    assert.equal(canValuateKioskLines(o('kiosk', 'delivered', 'unpaid')), false);
    assert.equal(canValuateKioskLines(o('public_qr', 'request_pending', 'pending_confirmation')), false);
  });

  it('modificar: no public_qr, sin cobrar, vivo', () => {
    assert.equal(canModifyOrderLines(o('kiosk', 'pending_payment', 'unpaid')), true);
    assert.equal(canModifyOrderLines(o('counter', 'preparing', 'unpaid')), true);
    assert.equal(canModifyOrderLines(o('public_qr', 'request_pending', 'unpaid')), false);
    assert.equal(canModifyOrderLines(o('kiosk', 'preparing', 'paid')), false);
    assert.equal(canModifyOrderLines(o('kiosk', 'cancelled', 'unpaid')), false);
  });

  it('devolución: cobrado/exento/entregado, no cancelado ni reembolsado', () => {
    assert.equal(canRegisterOrderReturn(o('kiosk', 'preparing', 'paid')), true);
    assert.equal(canRegisterOrderReturn(o('kiosk', 'ready', 'waived')), true);
    assert.equal(canRegisterOrderReturn(o('kiosk', 'delivered', 'unpaid')), true);
    assert.equal(canRegisterOrderReturn(o('kiosk', 'preparing', 'unpaid')), false);
    assert.equal(canRegisterOrderReturn(o('kiosk', 'delivered', 'refunded')), false);
    assert.equal(canRegisterOrderReturn(o('kiosk', 'cancelled', 'paid')), false);
  });
});
