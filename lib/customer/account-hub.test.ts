import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  collectHubOrderNotices,
  countActiveCustomerOrders,
  customerDisplayFirstName,
  customerGreetingLabel,
  customerGreetingName,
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
      customerGreetingName({ firstName: 'María José' }),
      'María José'
    );
    assert.equal(
      customerGreetingName({ fullName: 'María José García Pérez' }),
      'María José García'
    );
    assert.equal(customerGreetingLabel({ firstName: 'Pilar' }), 'Hola, Pilar');
    assert.equal(customerGreetingLabel({}), '¡Hola!');
    assert.equal(
      customerInitials({ firstName: 'Pilar', lastName: 'García' }),
      'PG'
    );
    assert.equal(
      customerInitials({ firstName: 'María José', lastName: 'García' }),
      'MG'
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

    const stale = collectHubOrderNotices([
      {
        id: '3',
        displayNumber: '0003',
        pharmacyName: 'Aurelia',
        status: 'preparing',
      },
      {
        id: '4',
        displayNumber: '0004',
        pharmacyName: 'Aurelia',
        status: 'delivered',
        expressQuotePending: true,
      },
    ]);
    assert.equal(stale.ready.length, 0);
    assert.equal(stale.expressPending.length, 0);
  });
});
