/**
 * node --experimental-strip-types --test lib/customer/incoming-alerts-gate.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

import { shouldMountCustomerIncomingAlerts } from './incoming-alerts-gate.ts';

const root = path.resolve(import.meta.dirname, '../..');

describe('avisos de cliente en el catálogo público', () => {
  it('no monta avisos sin perfil, aunque haya farmacia', () => {
    assert.equal(
      shouldMountCustomerIncomingAlerts({
        publicId: 'huwxgb761bzu9w20',
        hasCustomerProfile: false,
      }),
      false
    );
  });

  it('monta avisos con perfil aunque no haya farmacia seleccionada', () => {
    assert.equal(
      shouldMountCustomerIncomingAlerts({
        publicId: 'huwxgb761bzu9w20',
        hasCustomerProfile: true,
      }),
      true
    );
    assert.equal(
      shouldMountCustomerIncomingAlerts({
        publicId: '  ',
        hasCustomerProfile: true,
      }),
      true
    );
    assert.equal(
      shouldMountCustomerIncomingAlerts({
        hasCustomerProfile: true,
      }),
      true
    );
  });

  it('el shell del catálogo pasa por el gate', () => {
    const src = readFileSync(
      path.join(root, 'components/customer/customer-app-shell.tsx'),
      'utf8'
    );
    assert.match(src, /shouldMountCustomerIncomingAlerts/);
    assert.doesNotMatch(src, /publicId \? <CustomerIncomingAlertsHost/);
  });
});
