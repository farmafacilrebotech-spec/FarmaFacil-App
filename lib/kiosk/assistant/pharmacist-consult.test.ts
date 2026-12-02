import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { resolvePharmacistConsultEnabled } from './pharmacist-consult.ts';

describe('resolvePharmacistConsultEnabled', () => {
  it('solo contracted + flag entitlement', () => {
    assert.equal(
      resolvePharmacistConsultEnabled({
        mode: 'contracted',
        entitlementFlag: true,
      }),
      true
    );
    assert.equal(
      resolvePharmacistConsultEnabled({
        mode: 'contracted',
        entitlementFlag: false,
      }),
      false
    );
    assert.equal(
      resolvePharmacistConsultEnabled({
        mode: 'demo',
        entitlementFlag: true,
      }),
      false
    );
  });
});
