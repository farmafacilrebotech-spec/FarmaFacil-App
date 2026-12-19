import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  diffCustomerOrderAlerts,
  reconcileCustomerOrderAlerts,
} from './orders-live.ts';

describe('diffCustomerOrderAlerts', () => {
  it('no emite en priming (previous null)', () => {
    const alerts = diffCustomerOrderAlerts({
      previous: null,
      next: [
        {
          id: '1',
          displayNumber: '0214',
          pharmacyName: 'Test',
          status: 'ready',
          expressQuotePending: true,
        },
      ],
    });
    assert.equal(alerts.length, 0);
  });

  it('detecta listo para recoger', () => {
    const alerts = diffCustomerOrderAlerts({
      previous: [
        {
          id: '1',
          displayNumber: '0214',
          pharmacyName: 'Test',
          status: 'preparing',
        },
      ],
      next: [
        {
          id: '1',
          displayNumber: '0214',
          pharmacyName: 'Test',
          status: 'ready',
        },
      ],
    });
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].kind, 'ready');
    assert.match(alerts[0].message, /#0214/);
  });

  it('detecta presupuesto expreso pendiente', () => {
    const alerts = diffCustomerOrderAlerts({
      previous: [
        {
          id: '2',
          displayNumber: '0215',
          pharmacyName: 'Test',
          status: 'request_pending',
          expressQuotePending: false,
        },
      ],
      next: [
        {
          id: '2',
          displayNumber: '0215',
          pharmacyName: 'Test',
          status: 'request_pending',
          expressQuotePending: true,
        },
      ],
    });
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].kind, 'express_quote');
  });

  it('no duplica si ya estaba ready', () => {
    const alerts = diffCustomerOrderAlerts({
      previous: [
        {
          id: '1',
          displayNumber: '0214',
          pharmacyName: 'Test',
          status: 'ready',
        },
      ],
      next: [
        {
          id: '1',
          displayNumber: '0214',
          pharmacyName: 'Test',
          status: 'ready',
        },
      ],
    });
    assert.equal(alerts.length, 0);
  });
});

describe('reconcileCustomerOrderAlerts', () => {
  it('retira listo para recoger si el pedido ya no está ready', () => {
    const kept = reconcileCustomerOrderAlerts({
      alerts: [
        {
          orderId: '1',
          displayNumber: '0003',
          pharmacyName: 'Aurelia',
          kind: 'ready',
          message: 'Pedido #0003 listo para recoger',
        },
        {
          orderId: '2',
          displayNumber: '0004',
          pharmacyName: 'Aurelia',
          kind: 'ready',
          message: 'Pedido #0004 listo para recoger',
        },
      ],
      orders: [
        {
          id: '1',
          displayNumber: '0003',
          pharmacyName: 'Aurelia',
          status: 'preparing',
        },
        {
          id: '2',
          displayNumber: '0004',
          pharmacyName: 'Aurelia',
          status: 'ready',
        },
      ],
    });
    assert.equal(kept.length, 1);
    assert.equal(kept[0]!.orderId, '2');
  });

  it('retira aviso de recogida al entregar y evita duplicados', () => {
    const kept = reconcileCustomerOrderAlerts({
      alerts: [
        {
          orderId: '1',
          displayNumber: '0003',
          pharmacyName: 'Aurelia',
          kind: 'ready',
          message: 'Pedido #0003 listo para recoger',
        },
        {
          orderId: '1',
          displayNumber: '0003',
          pharmacyName: 'Aurelia',
          kind: 'ready',
          message: 'Pedido #0003 listo para recoger',
        },
      ],
      orders: [
        {
          id: '1',
          displayNumber: '0003',
          pharmacyName: 'Aurelia',
          status: 'delivered',
        },
      ],
    });
    assert.equal(kept.length, 0);
  });

  it('retira presupuesto expreso si ya no está pendiente', () => {
    const kept = reconcileCustomerOrderAlerts({
      alerts: [
        {
          orderId: '2',
          displayNumber: '0005',
          pharmacyName: 'Aurelia',
          kind: 'express_quote',
          message: 'Presupuesto pendiente',
        },
      ],
      orders: [
        {
          id: '2',
          displayNumber: '0005',
          pharmacyName: 'Aurelia',
          status: 'preparing',
          expressQuotePending: false,
        },
      ],
    });
    assert.equal(kept.length, 0);
  });
});
