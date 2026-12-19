import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  ORDINARY_VALUATION_BRAND,
  EXPRESS_QUOTE_BRAND,
  isExpressQuoteAwaitingDecision,
  publicQuoteBrandLabel,
  publicQuoteDecisionLabel,
  publicQuoteStateLabel,
  shouldShowQuoteExpiry,
} from './public-quote-display.ts';

describe('public-quote-display', () => {
  it('presupuesto expreso vivo: aceptación + caducidad + pendiente de respuesta', () => {
    assert.equal(
      isExpressQuoteAwaitingDecision('awaiting_decision', true),
      true
    );
    assert.equal(
      publicQuoteBrandLabel('awaiting_decision', true),
      EXPRESS_QUOTE_BRAND
    );
    assert.equal(
      publicQuoteStateLabel('awaiting_decision'),
      'Pendiente de respuesta'
    );
    assert.equal(
      publicQuoteDecisionLabel('awaiting_decision', true, null),
      'Pendiente de respuesta'
    );
    assert.equal(shouldShowQuoteExpiry('awaiting_decision', true), true);
  });

  it('histórico entregado/en curso: valoración sin decisión ni caducidad', () => {
    assert.equal(isExpressQuoteAwaitingDecision('order_closed', false), false);
    assert.equal(
      publicQuoteBrandLabel('order_closed', false),
      ORDINARY_VALUATION_BRAND
    );
    assert.equal(publicQuoteStateLabel('order_closed'), 'Pedido cerrado');
    assert.equal(
      publicQuoteDecisionLabel('order_closed', false, null),
      null
    );
    assert.equal(shouldShowQuoteExpiry('order_closed', false), false);
    assert.equal(shouldShowQuoteExpiry('order_in_progress', false), false);
  });

  it('aceptado/rechazado: estados comprensibles', () => {
    assert.equal(publicQuoteStateLabel('accepted'), 'Aceptado');
    assert.equal(publicQuoteStateLabel('rejected'), 'Rechazado');
    assert.equal(
      publicQuoteDecisionLabel('accepted', false, '2026-12-07'),
      'Aceptado'
    );
  });
});
