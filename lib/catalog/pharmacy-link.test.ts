import assert from 'node:assert/strict';
import test from 'node:test';

import { PHARMACY_AVAILABILITY } from './pharmacy-link.ts';

test('pharmacy availability states match the commercial catalog', () => {
  assert.deepEqual(
    PHARMACY_AVAILABILITY.map((item) => item.value),
    ['available', 'on_request', 'confirm_with_pharmacy', 'unavailable']
  );
  assert.equal(PHARMACY_AVAILABILITY[0]?.label, 'Disponible físicamente');
  assert.equal(PHARMACY_AVAILABILITY[3]?.label, 'No comercializado');
});
