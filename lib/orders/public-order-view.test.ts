import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CUSTOMER_REQUEST_PENDING_LABEL } from '../customer/order-display.ts';
import {
  computePublicOrderMoneySummary,
  computePublicOrderTotals,
  createOrderRefresher,
  getOrderProgressSteps,
  isOrderPaid,
  isOrderRefunded,
  orderStatusLabel,
  shouldPollOrder,
  type PublicOrderSnapshot,
} from './public-order-view.ts';

const order = (over: Partial<PublicOrderSnapshot> = {}): PublicOrderSnapshot => ({
  displayNumber: 'A-1',
  orderStatus: 'preparing',
  paymentStatus: 'unpaid',
  totalAmount: 10,
  currency: 'EUR',
  pharmacyName: 'Farmacia',
  createdAt: '',
  items: [],
  ...over,
});

describe('shouldPollOrder', () => {
  it('sigue sondeando con pestaña visible también tras entregado', () => {
    assert.equal(
      shouldPollOrder({ visibilityState: 'visible', orderStatus: 'preparing' }),
      true
    );
    assert.equal(
      shouldPollOrder({ visibilityState: 'hidden', orderStatus: 'preparing' }),
      false
    );
    assert.equal(
      shouldPollOrder({ visibilityState: 'visible', orderStatus: 'delivered' }),
      true
    );
    assert.equal(
      shouldPollOrder({ visibilityState: 'visible', orderStatus: 'cancelled' }),
      true
    );
  });
});

describe('createOrderRefresher', () => {
  it('evita solicitudes solapadas', async () => {
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const refresher = createOrderRefresher({
      fetcher: async () => {
        calls += 1;
        await gate;
        return { ok: true, order: order({ orderStatus: 'ready' }) };
      },
      onSuccess: () => {},
    });
    const first = refresher.refresh();
    const second = refresher.refresh();
    assert.equal(refresher.isInFlight(), true);
    release();
    await Promise.all([first, second]);
    assert.equal(calls, 1);
    assert.equal(refresher.isInFlight(), false);
  });

  it('mantiene el último estado ante error de red o respuesta no ok', async () => {
    const seen: string[] = [];
    const failures: string[] = [];
    let mode: 'ok' | 'throw' | 'bad' = 'ok';
    const refresher = createOrderRefresher({
      fetcher: async () => {
        if (mode === 'throw') throw new Error('network');
        if (mode === 'bad') return { ok: false, error: 'caducado' };
        return { ok: true, order: order({ orderStatus: 'ready' }) };
      },
      onSuccess: (o) => seen.push(o.orderStatus),
      onFailure: (m) => failures.push(m),
    });
    await refresher.refresh();
    mode = 'throw';
    await refresher.refresh();
    mode = 'bad';
    await refresher.refresh();
    assert.deepEqual(seen, ['ready']);
    assert.equal(failures.length, 2);
    assert.equal(refresher.isInFlight(), false);
  });
});

describe('helpers de presentación', () => {
  it('totales mixtos: subtotal valorado excluye líneas pendientes', () => {
    const t = computePublicOrderTotals([
      { productName: 'A', quantity: 2, unitPrice: 3, lineTotal: 6 },
      { productName: 'B', quantity: 1, unitPrice: 0, lineTotal: 0 },
    ]);
    assert.equal(t.hasPending, true);
    assert.equal(t.valuedSubtotal, 6);
    assert.equal(t.estimatedSubtotal, 0);
  });

  it('price_pending=false: 0 € es «Gratis», no pendiente (mig. 106)', () => {
    const t = computePublicOrderTotals([
      { productName: 'A', quantity: 1, unitPrice: 3, lineTotal: 3 },
      { productName: 'Gratis', quantity: 1, unitPrice: 0, lineTotal: 0, pricePending: false },
    ]);
    assert.equal(t.hasPending, false);
    assert.equal(t.valuedSubtotal, 3);
    assert.equal(t.estimatedSubtotal, 0);
  });

  it('price_pending=true sin PVP marca pendiente desconocido', () => {
    const t = computePublicOrderTotals([
      { productName: 'B', quantity: 1, unitPrice: 0, lineTotal: 0, pricePending: true },
    ]);
    assert.equal(t.hasPending, true);
    assert.equal(t.estimatedSubtotal, 0);
  });

  it('price_pending=true con PVP suma estimado', () => {
    const t = computePublicOrderTotals([
      {
        productName: 'Sesderma',
        quantity: 1,
        unitPrice: 21.38,
        lineTotal: 21.38,
        pricePending: true,
      },
      {
        productName: 'Confirmado',
        quantity: 1,
        unitPrice: 10,
        lineTotal: 10,
        pricePending: false,
      },
    ]);
    assert.equal(t.hasPending, true);
    assert.equal(t.valuedSubtotal, 10);
    assert.equal(t.estimatedSubtotal, 21.38);
  });

  it('pasos de progreso', () => {
    assert.deepEqual(
      getOrderProgressSteps('ready')?.map((s) => s.state),
      ['done', 'current', 'upcoming']
    );
    assert.deepEqual(
      getOrderProgressSteps('delivered')?.map((s) => s.state),
      ['done', 'done', 'done']
    );
    assert.equal(getOrderProgressSteps('cancelled'), null);
  });

  it('request_pending: ningún paso «Preparando» actual (todos upcoming)', () => {
    const steps = getOrderProgressSteps('request_pending');
    assert.deepEqual(
      steps?.map((s) => s.state),
      ['upcoming', 'upcoming', 'upcoming']
    );
  });

  it('pending_payment / preparing: Preparando es el paso actual', () => {
    for (const status of ['pending_payment', 'preparing']) {
      assert.deepEqual(
        getOrderProgressSteps(status)?.map((s) => s.state),
        ['current', 'upcoming', 'upcoming']
      );
    }
  });

  it('pagado / reembolsado', () => {
    assert.equal(isOrderPaid('paid'), true);
    assert.equal(isOrderPaid('unpaid'), false);
    assert.equal(isOrderRefunded('refunded'), true);
    assert.equal(isOrderRefunded('paid'), false);
  });

  it('orderStatusLabel: request_pending y desconocido sin snake_case', () => {
    assert.equal(orderStatusLabel('request_pending'), CUSTOMER_REQUEST_PENDING_LABEL);
    assert.equal(orderStatusLabel('request_pending'), 'Pendiente de confirmar');
    assert.equal(orderStatusLabel('not_a_real_status'), 'Estado desconocido');
    assert.equal(orderStatusLabel('preparing'), 'En preparación');
  });
});

describe('computePublicOrderMoneySummary', () => {
  it('sin devoluciones conserva el total histórico', () => {
    const s = computePublicOrderMoneySummary(
      order({ totalAmount: 55.33, paymentStatus: 'paid' })
    );
    assert.equal(s.hasReturns, false);
    assert.equal(s.originalAmount, 55.33);
    assert.equal(s.returnedAmount, 0);
    assert.equal(s.netAmount, 55.33);
    assert.equal(s.returnRegistered, false);
    assert.equal(s.monetaryRefundDone, false);
  });

  it('devolución parcial: distingue registro vs reembolso monetario', () => {
    const s = computePublicOrderMoneySummary(
      order({
        totalAmount: 55.33,
        paymentStatus: 'paid',
        returns: { hasReturns: true, returnedAmount: 15.86, kind: 'partial' },
      })
    );
    assert.equal(s.hasReturns, true);
    assert.equal(s.originalAmount, 55.33);
    assert.equal(s.returnedAmount, 15.86);
    assert.equal(s.netAmount, 39.47);
    assert.equal(s.returnKind, 'partial');
    assert.equal(s.returnRegistered, true);
    assert.equal(s.monetaryRefundDone, false);
  });

  it('devolución total con refunded: reembolso monetario', () => {
    const s = computePublicOrderMoneySummary(
      order({
        totalAmount: 32.07,
        paymentStatus: 'refunded',
        returns: { hasReturns: true, returnedAmount: 32.07, kind: 'total' },
      })
    );
    assert.equal(s.netAmount, 0);
    assert.equal(s.returnKind, 'total');
    assert.equal(s.monetaryRefundDone, true);
  });

  it('devoluciones acumuladas suman el importe registrado', () => {
    const s = computePublicOrderMoneySummary(
      order({
        totalAmount: 55.33,
        paymentStatus: 'paid',
        returns: { hasReturns: true, returnedAmount: 23.79, kind: 'partial' },
      })
    );
    assert.equal(s.returnedAmount, 23.79);
    assert.equal(s.netAmount, 31.54);
  });
});
