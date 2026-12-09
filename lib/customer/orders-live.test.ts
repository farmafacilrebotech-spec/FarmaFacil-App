import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { diffCustomerOrderAlerts } from './orders-live.ts';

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
