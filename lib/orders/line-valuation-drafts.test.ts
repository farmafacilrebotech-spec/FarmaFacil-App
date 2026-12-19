import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { draftsFromOrderItems } from './line-valuation-drafts.ts';

describe('draftsFromOrderItems', () => {
  it('precarga PVP conocido aunque availability sea pending', () => {
    const drafts = draftsFromOrderItems([
      {
        id: 'a',
        unitPrice: 21.38,
        availabilityStatus: 'pending',
        pricePending: true,
      },
      {
        id: 'b',
        unitPrice: 11.54,
        availabilityStatus: 'pending',
        pricePending: true,
      },
    ]);
    assert.equal(drafts.a.availability, 'available');
    assert.equal(drafts.a.unitPrice, '21.38');
    assert.equal(drafts.b.availability, 'available');
    assert.equal(drafts.b.unitPrice, '11.54');
  });

  it('sin precio deja pendiente e importe vacío', () => {
    const drafts = draftsFromOrderItems([
      {
        id: 'z',
        unitPrice: 0,
        availabilityStatus: 'pending',
        pricePending: true,
      },
    ]);
    assert.equal(drafts.z.availability, 'pending');
    assert.equal(drafts.z.unitPrice, '');
  });

  it('mixto: solo precarga los conocidos', () => {
    const drafts = draftsFromOrderItems([
      {
        id: 'known',
        unitPrice: 9.5,
        availabilityStatus: 'pending',
        pricePending: true,
      },
      {
        id: 'unknown',
        unitPrice: 0,
        availabilityStatus: 'pending',
        pricePending: true,
      },
    ]);
    assert.equal(drafts.known.unitPrice, '9.50');
    assert.equal(drafts.known.availability, 'available');
    assert.equal(drafts.unknown.unitPrice, '');
    assert.equal(drafts.unknown.availability, 'pending');
  });

  it('gratis confirmado precarga 0', () => {
    const drafts = draftsFromOrderItems([
      {
        id: 'free',
        unitPrice: 0,
        availabilityStatus: 'available',
        pricePending: false,
      },
    ]);
    assert.equal(drafts.free.availability, 'available');
    assert.equal(drafts.free.unitPrice, '0');
  });

  it('unavailable no precarga precio', () => {
    const drafts = draftsFromOrderItems([
      {
        id: 'u',
        unitPrice: 5,
        availabilityStatus: 'unavailable',
        pricePending: false,
      },
    ]);
    assert.equal(drafts.u.availability, 'unavailable');
    assert.equal(drafts.u.unitPrice, '');
  });
});
