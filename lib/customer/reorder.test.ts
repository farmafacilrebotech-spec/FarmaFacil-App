import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  detectForeignCartConflict,
  reorderBlockedMessage,
} from './reorder.ts';

describe('reorder rules', () => {
  it('detecta carrito de otra farmacia', () => {
    assert.equal(
      detectForeignCartConflict({
        targetPublicId: 'abc',
        otherCartsWithLines: ['xyz'],
      }),
      true
    );
    assert.equal(
      detectForeignCartConflict({
        targetPublicId: 'abc',
        otherCartsWithLines: ['ABC'],
      }),
      false
    );
    assert.equal(
      detectForeignCartConflict({
        targetPublicId: 'abc',
        otherCartsWithLines: [],
      }),
      false
    );
  });

  it('mensajes comprensibles por estado', () => {
    assert.match(reorderBlockedMessage('missing_product'), /referencia/i);
    assert.match(reorderBlockedMessage('unavailable'), /disponible/i);
    assert.match(
      reorderBlockedMessage('not_eligible', 'excluded_or_medicine'),
      /online/i
    );
    assert.match(reorderBlockedMessage('cart_conflict'), /otra farmacia/i);
  });
});
