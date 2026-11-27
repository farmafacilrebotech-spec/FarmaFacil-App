import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  computePublicOrderTotals,
  createOrderRefresher,
  getOrderProgressSteps,
  isOrderPaid,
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
  it('solo con pestaña visible y pedido no terminal', () => {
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
      false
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
  });

  it('price_pending=false: 0 € es «Gratis», no pendiente (mig. 106)', () => {
    const t = computePublicOrderTotals([
      { productName: 'A', quantity: 1, unitPrice: 3, lineTotal: 3 },
      { productName: 'Gratis', quantity: 1, unitPrice: 0, lineTotal: 0, pricePending: false },
    ]);
    assert.equal(t.hasPending, false);
    assert.equal(t.valuedSubtotal, 3);
  });

  it('price_pending=true marca pendiente', () => {
    const t = computePublicOrderTotals([
      { productName: 'B', quantity: 1, unitPrice: 0, lineTotal: 0, pricePending: true },
    ]);
    assert.equal(t.hasPending, true);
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

  it('pagado', () => {
    assert.equal(isOrderPaid('paid'), true);
    assert.equal(isOrderPaid('unpaid'), false);
  });
});
