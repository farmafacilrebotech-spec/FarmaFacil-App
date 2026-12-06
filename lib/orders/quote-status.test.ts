import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  QUOTE_BUDGET_STATUS_LABELS,
  canIssueQuoteLink,
  deriveQuoteBudgetStatus,
  valuationLockedByStatus,
  valuationNeedsExplicitRevision,
} from './quote-status.ts';

describe('deriveQuoteBudgetStatus', () => {
  const base = {
    source: 'public_qr',
    linesValuedAt: null as string | null,
    customerAcceptedAt: null as string | null,
    customerRejectedAt: null as string | null,
    quoteExpiresAt: null as string | null,
    quoteLegacyTotalOnly: false,
  };

  it('pending_valuation sin lines_valued', () => {
    assert.equal(deriveQuoteBudgetStatus(base), 'pending_valuation');
  });

  it('valued_ready tras valorar sin aceptación (no bloquea preparar)', () => {
    assert.equal(
      deriveQuoteBudgetStatus({
        ...base,
        linesValuedAt: '2026-10-26T12:00:00.000Z',
        quoteExpiresAt: '2099-01-01T00:00:00.000Z',
      }),
      'valued_ready'
    );
    assert.equal(
      deriveQuoteBudgetStatus({
        ...base,
        linesValuedAt: '2026-10-26T12:00:00.000Z',
      }),
      'valued_ready'
    );
  });

  it('valorado con enlace caducado sigue siendo valued_ready (no expired)', () => {
    assert.equal(
      deriveQuoteBudgetStatus({
        ...base,
        linesValuedAt: '2026-10-26T12:00:00.000Z',
        quoteExpiresAt: '2020-01-01T00:00:00.000Z',
        nowMs: Date.parse('2026-10-26T12:00:00.000Z'),
      }),
      'valued_ready'
    );
  });

  it('accepted / rejected prevalecen sobre caducidad', () => {
    assert.equal(
      deriveQuoteBudgetStatus({
        ...base,
        linesValuedAt: '2026-10-26T12:00:00.000Z',
        customerAcceptedAt: '2026-10-26T13:00:00.000Z',
        quoteExpiresAt: '2020-01-01T00:00:00.000Z',
      }),
      'accepted'
    );
    assert.equal(
      deriveQuoteBudgetStatus({
        ...base,
        linesValuedAt: '2026-10-26T12:00:00.000Z',
        customerRejectedAt: '2026-10-26T13:00:00.000Z',
      }),
      'rejected'
    );
  });

  it('legacy y no public_qr', () => {
    assert.equal(
      deriveQuoteBudgetStatus({ ...base, quoteLegacyTotalOnly: true }),
      'legacy'
    );
    assert.equal(
      deriveQuoteBudgetStatus({ ...base, source: 'kiosk' }),
      'not_applicable'
    );
  });
});

describe('canIssueQuoteLink', () => {
  it('enlace opcional: valorado sin aceptar/rechazar', () => {
    assert.equal(
      canIssueQuoteLink({
        source: 'public_qr',
        linesValuedAt: '2026-10-26T12:00:00.000Z',
        customerAcceptedAt: null,
        quoteExpiresAt: '2099-01-01T00:00:00.000Z',
        status: 'request_pending',
      }),
      true
    );
    assert.equal(
      canIssueQuoteLink({
        source: 'public_qr',
        linesValuedAt: '2026-10-26T12:00:00.000Z',
        customerAcceptedAt: '2026-10-26T13:00:00.000Z',
        quoteExpiresAt: '2099-01-01T00:00:00.000Z',
        status: 'request_pending',
      }),
      false
    );
  });
});

describe('canIssueQuoteLink (cierre)', () => {
  const valued = {
    source: 'public_qr',
    linesValuedAt: '2026-10-26T12:00:00.000Z',
    customerAcceptedAt: null,
    status: 'request_pending',
  };
  it('no si sin valorar, rechazado, cancelado o entregado', () => {
    assert.equal(canIssueQuoteLink({ ...valued, linesValuedAt: null }), false);
    assert.equal(
      canIssueQuoteLink({
        ...valued,
        customerRejectedAt: '2026-10-26T13:00:00.000Z',
      }),
      false
    );
    assert.equal(canIssueQuoteLink({ ...valued, status: 'cancelled' }), false);
    assert.equal(canIssueQuoteLink({ ...valued, status: 'delivered' }), false);
  });
  it('sí con enlace caducado (reemisión opcional)', () => {
    assert.equal(
      canIssueQuoteLink({ ...valued, quoteExpiresAt: '2020-01-01T00:00:00.000Z' }),
      true
    );
  });
});

describe('revision / lock helpers', () => {
  it('needs revision tras accept en request_pending', () => {
    assert.equal(
      valuationNeedsExplicitRevision({
        source: 'public_qr',
        customerAcceptedAt: 'x',
        status: 'request_pending',
      }),
      true
    );
  });
  it('locked en preparing/ready', () => {
    assert.equal(valuationLockedByStatus('preparing'), true);
    assert.equal(valuationLockedByStatus('request_pending'), false);
  });
});

describe('etiquetas', () => {
  it('valued_ready no es «pendiente de aceptación»', () => {
    assert.equal(
      QUOTE_BUDGET_STATUS_LABELS.valued_ready,
      'Valorado — listo para preparar'
    );
  });
});
