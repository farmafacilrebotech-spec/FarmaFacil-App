import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  buildModifyOpsFromDraft,
  previewModifyDraftAmount,
} from './modify-order-lines-draft.ts';
import {
  mapModifyOrderLinesPayload,
  toRpcOps,
  validateModifyOrderOps,
  type ModifyOrderOp,
} from './modify-order-lines-map.ts';

const I1 = '11111111-1111-4111-8111-111111111111';
const I2 = '22222222-2222-4222-8222-222222222222';
const P1 = '33333333-3333-4333-8333-333333333333';
const P2 = '44444444-4444-4444-8444-444444444444';

const existing = [
  { id: I1, productId: P1, quantity: 2, returnedQuantity: 0 },
  { id: I2, productId: null, quantity: 1, returnedQuantity: 1 },
];

function check(ops: ModifyOrderOp[], lines = existing) {
  return validateModifyOrderOps({ ops, existing: lines });
}

describe('validateModifyOrderOps', () => {
  it('set_qty / set_price / add válidos', () => {
    assert.equal(check([{ op: 'set_qty', itemId: I1, quantity: 3 }]).ok, true);
    assert.equal(check([{ op: 'set_price', itemId: I1, unitPrice: 0 }]).ok, true);
    assert.equal(check([{ op: 'add', productId: P2, quantity: 1 }]).ok, true);
  });

  it('vacío o demasiadas ops', () => {
    assert.equal(check([]).ok, false);
    const many = Array.from({ length: 101 }, (_, i) => ({
      op: 'set_qty' as const,
      itemId: I1,
      quantity: (i % 90) + 1,
    }));
    assert.equal(check(many).ok, false);
  });

  it('cantidad fuera de 1..99 o no entera', () => {
    for (const q of [0, 100, 1.5, -1]) {
      const r = check([{ op: 'set_qty', itemId: I1, quantity: q }]);
      assert.equal(r.ok, false, String(q));
    }
  });

  it('set_qty no baja de lo devuelto; remove/set_price bloqueados con devoluciones', () => {
    const lower = check(
      [{ op: 'set_qty', itemId: I2, quantity: 1 }],
      [{ id: I2, productId: null, quantity: 3, returnedQuantity: 2 }, ...existing.slice(0, 1)]
    );
    assert.equal(lower.ok, false);

    const rm = check([{ op: 'remove', itemId: I2 }]);
    assert.equal(rm.ok === false && rm.code, 'item_has_returns');

    const price = check([{ op: 'set_price', itemId: I2, unitPrice: 1 }]);
    assert.equal(price.ok === false && price.code, 'item_has_returns');
  });

  it('precio: 0 permitido; negativo / >2 decimales no', () => {
    assert.equal(check([{ op: 'set_price', itemId: I1, unitPrice: 0 }]).ok, true);
    assert.equal(check([{ op: 'set_price', itemId: I1, unitPrice: -1 }]).ok, false);
    assert.equal(check([{ op: 'set_price', itemId: I1, unitPrice: 1.234 }]).ok, false);
    assert.equal(check([{ op: 'set_price', itemId: I1, unitPrice: Number.NaN }]).ok, false);
  });

  it('add: UUID válido, producto no duplicado en pedido ni en ops', () => {
    assert.equal(check([{ op: 'add', productId: 'nope', quantity: 1 }]).ok, false);
    const dupOrder = check([{ op: 'add', productId: P1, quantity: 1 }]);
    assert.equal(dupOrder.ok === false && dupOrder.code, 'duplicate_product_in_order');
    const dupOps = check([
      { op: 'add', productId: P2, quantity: 1 },
      { op: 'add', productId: P2, quantity: 2 },
    ]);
    assert.equal(dupOps.ok, false);
  });

  it('línea inexistente, repetida o tras remove', () => {
    assert.equal(check([{ op: 'set_qty', itemId: P2, quantity: 1 }]).ok, false);
    assert.equal(
      check([
        { op: 'set_qty', itemId: I1, quantity: 2 },
        { op: 'set_qty', itemId: I1, quantity: 3 },
      ]).ok,
      false
    );
    assert.equal(
      check([
        { op: 'remove', itemId: I1 },
        { op: 'set_qty', itemId: I1, quantity: 3 },
      ]).ok,
      false
    );
  });

  it('no puede quedar sin líneas', () => {
    const r = check(
      [{ op: 'remove', itemId: I1 }],
      [{ id: I1, productId: P1, quantity: 1 }]
    );
    assert.equal(r.ok === false && r.code, 'empty_order');
    // quitar + añadir sí es válido
    assert.equal(
      check(
        [
          { op: 'remove', itemId: I1 },
          { op: 'add', productId: P2, quantity: 1 },
        ],
        [{ id: I1, productId: P1, quantity: 1 }]
      ).ok,
      true
    );
  });
});

describe('toRpcOps', () => {
  it('serializa en snake_case', () => {
    assert.deepEqual(
      toRpcOps([
        { op: 'set_qty', itemId: I1, quantity: 3 },
        { op: 'remove', itemId: I2 },
        { op: 'add', productId: P2, quantity: 1 },
        { op: 'set_price', itemId: I1, unitPrice: 0 },
      ]),
      [
        { op: 'set_qty', item_id: I1, quantity: 3 },
        { op: 'remove', item_id: I2 },
        { op: 'add', product_id: P2, quantity: 1 },
        { op: 'set_price', item_id: I1, unit_price: 0 },
      ]
    );
  });
});

describe('buildModifyOpsFromDraft', () => {
  const items = [
    { id: I1, productName: 'A', quantity: 2 },
    { id: I2, productName: 'B', quantity: 1 },
  ];

  it('sin cambios → ops vacías', () => {
    const r = buildModifyOpsFromDraft({
      items,
      qtyDraft: { [I1]: '2', [I2]: '1' },
      removed: {},
      adds: [],
    });
    assert.deepEqual(r, { ok: true, ops: [] });
  });

  it('cambios de cantidad, quitar y añadir', () => {
    const r = buildModifyOpsFromDraft({
      items,
      qtyDraft: { [I1]: '5', [I2]: '1' },
      removed: { [I2]: true },
      adds: [{ productId: ` ${P2} `, quantity: '2' }],
    });
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.deepEqual(r.ops, [
      { op: 'set_qty', itemId: I1, quantity: 5 },
      { op: 'remove', itemId: I2 },
      { op: 'add', productId: P2, quantity: 2 },
    ]);
  });

  it('entradas no válidas → mensaje', () => {
    assert.equal(
      buildModifyOpsFromDraft({ items, qtyDraft: { [I1]: '', [I2]: '1' }, removed: {}, adds: [] }).ok,
      false
    );
    assert.equal(
      buildModifyOpsFromDraft({ items, qtyDraft: { [I1]: '2', [I2]: '1' }, removed: {}, adds: [{ productId: '', quantity: '1' }] }).ok,
      false
    );
    assert.equal(
      buildModifyOpsFromDraft({ items, qtyDraft: { [I1]: '1.5', [I2]: '1' }, removed: {}, adds: [] }).ok,
      false
    );
  });
});

describe('previewModifyDraftAmount', () => {
  it('recalcula al cambiar cantidad y al añadir', () => {
    const r = previewModifyDraftAmount({
      items: [
        { id: I1, quantity: 1, unitPrice: 2, pricePending: false },
        { id: I2, quantity: 1, unitPrice: 0, pricePending: true },
      ],
      qtyDraft: { [I1]: '3', [I2]: '1' },
      removed: {},
      adds: [{ quantity: '2', unitPrice: 1.5, pricePending: false }],
    });
    assert.equal(r.newAmount, 9); // 3×2 + 2×1.5
    assert.equal(r.hasPending, true);
  });
});

describe('mapModifyOrderLinesPayload', () => {
  const body = {
    status: 'dry_run',
    dry_run: true,
    order_id: I1,
    order_status: 'pending_payment',
    payment_status: 'unpaid',
    old_total_amount: 5,
    total_amount: 7.5,
    lines: [
      {
        item_id: I1,
        product_id: P1,
        product_name: 'A',
        quantity: 3,
        unit_price: 2.5,
        line_total: 7.5,
        price_pending: false,
      },
      {
        item_id: I2,
        product_id: P2,
        product_name: 'Nuevo',
        quantity: 1,
        unit_price: 0,
        line_total: 0,
        price_pending: true,
      },
    ],
    pending_product_names: ['Nuevo'],
    amount_confirmed: false,
    updated_at: '2026-11-27T10:00:00+00',
  };

  it('dry_run → ok con dryRun=true y líneas mapeadas', () => {
    const r = mapModifyOrderLinesPayload(body);
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.dryRun, true);
    assert.equal(r.oldTotalAmount, 5);
    assert.equal(r.totalAmount, 7.5);
    assert.equal(r.lines.length, 2);
    assert.equal(r.lines[1].pricePending, true);
    assert.deepEqual(r.pendingProductNames, ['Nuevo']);
  });

  it('ok (guardado) → dryRun=false', () => {
    const r = mapModifyOrderLinesPayload(
      JSON.stringify({ ...body, status: 'ok', dry_run: false })
    );
    assert.equal(r.ok && r.dryRun, false);
  });

  it('errores conocidos y desconocidos', () => {
    const paid = mapModifyOrderLinesPayload({ status: 'payment_status_not_modifiable' });
    assert.equal(paid.ok === false && paid.code, 'payment_status_not_modifiable');
    const qr = mapModifyOrderLinesPayload({ status: 'not_supported_for_source' });
    assert.equal(qr.ok === false && qr.code, 'not_supported_for_source');
    const unk = mapModifyOrderLinesPayload({ status: 'zzz' });
    assert.equal(unk.ok === false && unk.code, 'zzz');
    assert.equal(mapModifyOrderLinesPayload(null).ok, false);
  });
});
