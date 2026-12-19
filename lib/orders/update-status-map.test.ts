import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { mapUpdatePayload } from './update-status-map.ts';

describe('mapUpdatePayload', () => {
  it('ok', () => {
    const r = mapUpdatePayload({
      status: 'ok',
      unchanged: false,
      order_id: 'o1',
      order_status: 'ready',
      payment_status: 'unpaid',
    });
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.status, 'ready');
  });

  it('valuation_required (106) expone mensaje del servidor y productos', () => {
    const r = mapUpdatePayload({
      status: 'valuation_required',
      message: 'Faltan precios por valorar en: Ibuprofeno, Tiritas. Valora las líneas antes de continuar.',
      pending_product_names: ['Ibuprofeno', 'Tiritas'],
    });
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.equal(r.code, 'valuation_required');
    assert.match(r.error, /Ibuprofeno, Tiritas/);
    assert.deepEqual(r.pendingProductNames, ['Ibuprofeno', 'Tiritas']);
  });

  it('valuation_required sin mensaje → lo construye con los nombres', () => {
    const r = mapUpdatePayload({
      status: 'valuation_required',
      pending_product_names: ['A'],
    });
    assert.equal(r.ok === false && /A/.test(r.error), true);
  });

  it('valuation_required public_qr (062): solo mensaje, sin productos', () => {
    const r = mapUpdatePayload({
      status: 'valuation_required',
      message: 'Confirma disponibilidad y precios por producto antes de continuar.',
    });
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.equal(r.code, 'valuation_required');
    assert.equal(r.pendingProductNames, undefined);
    assert.match(r.error, /Confirma disponibilidad/);
  });

  it('valuation_required sin nada → mensaje por defecto', () => {
    const r = mapUpdatePayload({ status: 'valuation_required' });
    assert.equal(r.ok === false && r.code, 'valuation_required');
    assert.equal(r.ok === false && r.error.length > 0, true);
  });

  it('otros estados mantienen su mapeo', () => {
    assert.equal(mapUpdatePayload({ status: 'forbidden' }).ok, false);
    const q = mapUpdatePayload({ status: 'quote_rejected' });
    assert.equal(q.ok === false && q.code, 'quote_rejected');
    const x = mapUpdatePayload('<<<');
    assert.equal(x.ok, false);
  });
});
