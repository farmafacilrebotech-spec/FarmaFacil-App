import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  mapRegisterOrderReturnPayload,
  returnableQuantity,
  validateReturnRequest,
} from './register-order-return-map.ts';

const I1 = '11111111-1111-4111-8111-111111111111';
const I2 = '22222222-2222-4222-8222-222222222222';
const lines = [
  { id: I1, quantity: 3, returnedQuantity: 1 },
  { id: I2, quantity: 2 },
];

describe('validateReturnRequest', () => {
  it('devolvibles = cantidad − devuelto', () => {
    assert.equal(returnableQuantity(lines[0]), 2);
    assert.equal(returnableQuantity(lines[1]), 2);
  });

  it('ok: ignora filas con 0 y recorta el motivo', () => {
    const r = validateReturnRequest({
      items: [
        { itemId: I1, quantity: 2 },
        { itemId: I2, quantity: 0 },
      ],
      reason: '  producto equivocado ',
      lines,
    });
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.deepEqual(r.items, [{ itemId: I1, quantity: 2 }]);
    assert.equal(r.reason, 'producto equivocado');
  });

  it('motivo obligatorio y máx. 500', () => {
    const items = [{ itemId: I1, quantity: 1 }];
    for (const reason of ['', '   ', null, 'x'.repeat(501)]) {
      const r = validateReturnRequest({ items, reason, lines });
      assert.equal(r.ok === false && r.code, 'invalid_reason');
    }
  });

  it('sin unidades seleccionadas', () => {
    const r = validateReturnRequest({
      items: [{ itemId: I1, quantity: 0 }],
      reason: 'x',
      lines,
    });
    assert.equal(r.ok === false && r.code, 'invalid_items');
  });

  it('no supera lo devolvible (anti doble devolución)', () => {
    const r = validateReturnRequest({
      items: [{ itemId: I1, quantity: 3 }],
      reason: 'x',
      lines,
    });
    assert.equal(r.ok === false && r.code, 'return_quantity_exceeded');
  });

  it('parcial: deja unidades restantes devolvibles', () => {
    const r = validateReturnRequest({
      items: [{ itemId: I1, quantity: 1 }],
      reason: 'parcial',
      lines,
    });
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.deepEqual(r.items, [{ itemId: I1, quantity: 1 }]);
    // Tras devolver 1 de las 2 restantes (ya había 1 devuelta), quedan 1.
    const after = [{ id: I1, quantity: 3, returnedQuantity: 2 }, lines[1]];
    assert.equal(returnableQuantity(after[0]), 1);
  });

  it('total acumulada: agota lo devolvible de todas las líneas', () => {
    const r = validateReturnRequest({
      items: [
        { itemId: I1, quantity: 2 },
        { itemId: I2, quantity: 2 },
      ],
      reason: 'total',
      lines,
    });
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.items.length, 2);
  });

  it('prevención de devolución duplicada tras agotar línea', () => {
    const exhausted = [{ id: I1, quantity: 3, returnedQuantity: 3 }, lines[1]];
    const r = validateReturnRequest({
      items: [{ itemId: I1, quantity: 1 }],
      reason: 'otra vez',
      lines: exhausted,
    });
    assert.equal(r.ok === false && r.code, 'return_quantity_exceeded');
  });

  it('línea ajena, duplicada, negativa o NaN', () => {
    const base = { reason: 'x', lines };
    assert.equal(
      validateReturnRequest({ ...base, items: [{ itemId: '99999999-9999-4999-8999-999999999999', quantity: 1 }] }).ok,
      false
    );
    assert.equal(
      validateReturnRequest({
        ...base,
        items: [
          { itemId: I1, quantity: 1 },
          { itemId: I1, quantity: 1 },
        ],
      }).ok,
      false
    );
    assert.equal(validateReturnRequest({ ...base, items: [{ itemId: I1, quantity: -1 }] }).ok, false);
    assert.equal(validateReturnRequest({ ...base, items: [{ itemId: I1, quantity: Number.NaN }] }).ok, false);
  });
});

describe('mapRegisterOrderReturnPayload', () => {
  it('ok parcial / total', () => {
    const body = {
      status: 'ok',
      return_id: 'r1',
      order_id: I1,
      kind: 'total',
      total_amount: 9.9,
      order_status: 'delivered',
      payment_status: 'refunded',
      remaining_units: 0,
      bank_transfer: false,
      updated_at: '2026-11-27T10:00:00+00',
    };
    const r = mapRegisterOrderReturnPayload(body);
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.kind, 'total');
    assert.equal(r.paymentStatus, 'refunded');
    assert.equal(r.bankTransfer, false);
    const p = mapRegisterOrderReturnPayload({ ...body, kind: 'partial' });
    assert.equal(p.ok && p.kind, 'partial');
  });

  it('valuation_required conserva mensaje y productos', () => {
    const r = mapRegisterOrderReturnPayload({
      status: 'valuation_required',
      message: 'Faltan precios por valorar en: A.',
      pending_product_names: ['A'],
    });
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.equal(r.code, 'valuation_required');
    assert.deepEqual(r.pendingProductNames, ['A']);
    assert.match(r.error, /Faltan precios/);
  });

  it('errores conocidos / desconocidos', () => {
    const e = mapRegisterOrderReturnPayload({ status: 'return_quantity_exceeded' });
    assert.equal(e.ok === false && e.code, 'return_quantity_exceeded');
    const n = mapRegisterOrderReturnPayload({ status: 'return_not_allowed' });
    assert.equal(n.ok === false && n.code, 'return_not_allowed');
    const u = mapRegisterOrderReturnPayload(undefined);
    assert.equal(u.ok === false && u.code, 'unknown');
  });
});
