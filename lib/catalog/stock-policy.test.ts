import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CLIENT_AVAILABILITY_COPY,
  formatClientAvailabilityMessage,
  isRequestableAvailabilityStatus,
  isStockBlockingAvailability,
  requestMaxQuantity,
  resolveAvailabilityFromStock,
} from './stock-policy.ts';
import { isPendingClassificationCategory } from './taxonomy.ts';

describe('stock policy (no bloqueante)', () => {
  it('stock nunca bloquea disponibilidad', () => {
    assert.equal(isStockBlockingAvailability(0), false);
    assert.equal(isStockBlockingAvailability(null), false);
    assert.equal(isStockBlockingAvailability(undefined), false);
    assert.equal(isStockBlockingAvailability(5), false);
  });

  it('tope de solicitud es fijo, no inventario', () => {
    assert.equal(requestMaxQuantity(0), 99);
    assert.equal(requestMaxQuantity(null), 99);
    assert.equal(requestMaxQuantity(2), 99);
  });

  it('resuelve etiquetas desde stock informado', () => {
    assert.equal(
      resolveAvailabilityFromStock({ stockProvided: true, stock: 3 }),
      'available'
    );
    assert.equal(
      resolveAvailabilityFromStock({ stockProvided: true, stock: 0 }),
      'on_request'
    );
    assert.equal(
      resolveAvailabilityFromStock({ stockProvided: false, stock: null }),
      'confirm_with_pharmacy'
    );
    assert.equal(
      resolveAvailabilityFromStock({
        stockProvided: true,
        stock: 0,
        keepUnavailable: true,
      }),
      'unavailable'
    );
  });

  it('copy cliente: En stock / bajo pedido / consultar', () => {
    assert.equal(
      formatClientAvailabilityMessage({ availabilityStatus: 'available' }),
      CLIENT_AVAILABILITY_COPY.inStock
    );
    assert.equal(
      formatClientAvailabilityMessage({ availabilityStatus: 'on_request' }),
      CLIENT_AVAILABILITY_COPY.onRequest
    );
    assert.equal(
      formatClientAvailabilityMessage({
        availabilityStatus: 'confirm_with_pharmacy',
      }),
      CLIENT_AVAILABILITY_COPY.askAvailability
    );
    assert.match(
      CLIENT_AVAILABILITY_COPY.pharmacyWillConfirm,
      /no implica disponibilidad inmediata/i
    );
  });

  it('unavailable no es solicitabile; el resto sí', () => {
    assert.equal(isRequestableAvailabilityStatus('unavailable'), false);
    assert.equal(isRequestableAvailabilityStatus('available'), true);
    assert.equal(isRequestableAvailabilityStatus('on_request'), true);
    assert.equal(isRequestableAvailabilityStatus('confirm_with_pharmacy'), true);
  });

  it('archivados / pendientes siguen siendo no comerciales por categoría', () => {
    assert.equal(isPendingClassificationCategory('Pendiente de clasificar'), true);
    assert.equal(isPendingClassificationCategory('Dermocosmética'), false);
  });
});
