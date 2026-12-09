import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  collectHubOrderNotices,
  countActiveCustomerOrders,
  customerDisplayFirstName,
  customerInitials,
  isActiveCustomerOrder,
} from './account-hub.ts';

describe('account-hub presentation', () => {
  it('saludo e iniciales', () => {
    assert.equal(
      customerDisplayFirstName({ firstName: 'Pilar', email: 'x@y.com' }),
      'Pilar'
    );
    assert.equal(
      customerInitials({ firstName: 'Pilar', lastName: 'García' }),
      'PG'
    );
    assert.equal(customerInitials({ fullName: 'Ana López' }), 'AL');
    assert.equal(customerInitials({ email: 'cliente@farmafacil.com' }), 'CL');
  });

  it('pedidos activos y avisos', () => {
    assert.equal(isActiveCustomerOrder('ready'), true);
    assert.equal(isActiveCustomerOrder('delivered'), false);
    assert.equal(
      countActiveCustomerOrders([
        { status: 'ready' },
        { status: 'delivered' },
        { status: 'preparing' },
      ]),
      2
    );
    const notices = collectHubOrderNotices([
      {
        id: '1',
        displayNumber: '0214',
        pharmacyName: 'Demo',
        status: 'ready',
      },
      {
        id: '2',
        displayNumber: '0215',
        pharmacyName: 'Demo',
        status: 'request_pending',
        expressQuotePending: true,
      },
    ]);
    assert.equal(notices.ready.length, 1);
    assert.equal(notices.expressPending.length, 1);
    assert.equal(notices.activeCount, 2);
  });
});
