import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  mapPublicQuoteDecidePayload,
  mapPublicQuoteGetPayload,
} from './public-quote-map.ts';

describe('mapPublicQuoteGetPayload', () => {
  it('mapea presupuesto pendiente', () => {
    const r = mapPublicQuoteGetPayload({
      status: 'ok',
      quote_state: 'awaiting_decision',
      pharmacy_name: 'Farmacia Test',
      display_number: '0010',
      quote_version: 1,
      currency: 'EUR',
      total_amount: 12.5,
      expires_at: '2099-01-01T00:00:00+00',
      decided_at: null,
      decision: null,
      can_decide: true,
      order_status: 'request_pending',
      payment_status: 'unpaid',
      lines: [
        {
          product_name: 'Champú',
          quantity: 1,
          availability: 'available',
          unit_price: 5.5,
          line_total: 5.5,
        },
        {
          product_name: 'Solar',
          quantity: 1,
          availability: 'unavailable',
          unit_price: 0,
          line_total: 0,
        },
      ],
    });
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.canDecide, true);
    assert.equal(r.requiresDecision, false);
    assert.equal(r.totalAmount, 12.5);
    assert.equal(r.lines.length, 2);
    assert.equal(r.orderStatus, 'request_pending');
  });

  it('mapea requires_decision del RPC 129', () => {
    const r = mapPublicQuoteGetPayload({
      status: 'ok',
      quote_state: 'awaiting_decision',
      pharmacy_name: 'Farmacia Test',
      display_number: '0212',
      quote_version: 1,
      currency: 'EUR',
      total_amount: 10,
      expires_at: '2099-01-01T00:00:00+00',
      decided_at: null,
      decision: null,
      can_decide: true,
      requires_decision: true,
      order_status: 'request_pending',
      payment_status: 'unpaid',
      lines: [],
    });
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.requiresDecision, true);
    assert.equal(r.displayNumber, '0212');
  });

  it('mapea pedido cerrado sin can_decide', () => {
    const r = mapPublicQuoteGetPayload({
      status: 'ok',
      quote_state: 'order_closed',
      pharmacy_name: 'Farmacia Test',
      display_number: '0208',
      quote_version: 3,
      currency: 'EUR',
      total_amount: 9,
      expires_at: '2099-01-01T00:00:00+00',
      decided_at: null,
      decision: null,
      can_decide: false,
      order_status: 'delivered',
      payment_status: 'paid',
      lines: [],
    });
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.canDecide, false);
    assert.equal(r.quoteState, 'order_closed');
    assert.equal(r.orderStatus, 'delivered');
  });

  it('token inválido genérico', () => {
    const r = mapPublicQuoteGetPayload({ status: 'invalid_token' });
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.equal(r.code, 'invalid_token');
  });
});

describe('mapPublicQuoteDecidePayload', () => {
  it('aceptación ok', () => {
    const r = mapPublicQuoteDecidePayload({
      status: 'ok',
      unchanged: false,
      decision: 'accepted',
      decided_at: '2026-10-26T16:00:00+00',
      display_number: '0010',
      total_amount: 12.5,
      quote_version: 1,
    });
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.decision, 'accepted');
  });

  it('already_decided', () => {
    const r = mapPublicQuoteDecidePayload({
      status: 'already_decided',
      decision: 'rejected',
    });
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.equal(r.code, 'already_decided');
  });

  it('order_closed', () => {
    const r = mapPublicQuoteDecidePayload({
      status: 'order_closed',
      order_status: 'delivered',
    });
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.equal(r.code, 'order_closed');
  });
});
