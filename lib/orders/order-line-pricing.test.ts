import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  formatValuationRequiredMessage,
  isLineAwaitingValuation,
  kioskValuationDraftsFromItems,
  listLinesAwaitingValuation,
  originalEstimatedTotal,
  originalIndicativeUnitPrice,
  parseUnitPriceInput,
  previewKioskTotal,
  previewValuedSubtotal,
  validateKioskLinePrices,
} from './order-line-pricing.ts';

describe('isLineAwaitingValuation', () => {
  const base = { id: 'a', productName: 'A', unitPrice: 0 };

  it('price_pending explícito manda', () => {
    assert.equal(isLineAwaitingValuation({ ...base, pricePending: true }), true);
    assert.equal(isLineAwaitingValuation({ ...base, pricePending: false }), false);
  });

  it('legacy: 0 sin pricedAt → pendiente; con pricedAt → valorada', () => {
    assert.equal(isLineAwaitingValuation(base), true);
    assert.equal(
      isLineAwaitingValuation({ ...base, pricedAt: '2026-01-01T00:00:00Z' }),
      false
    );
    assert.equal(isLineAwaitingValuation({ ...base, unitPrice: 3 }), false);
  });

  it('líneas no disponibles no cuentan', () => {
    assert.equal(
      isLineAwaitingValuation({
        ...base,
        pricePending: true,
        availabilityStatus: 'unavailable',
      }),
      false
    );
  });

  it('listLinesAwaitingValuation filtra', () => {
    const list = listLinesAwaitingValuation([
      { ...base, id: '1', pricePending: true },
      { ...base, id: '2', pricePending: false },
      { ...base, id: '3', unitPrice: 4 },
    ]);
    assert.deepEqual(list.map((l) => l.id), ['1']);
  });
});

describe('parseUnitPriceInput', () => {
  it('acepta coma, punto y 0 (gratis)', () => {
    assert.equal(parseUnitPriceInput('1,5'), 1.5);
    assert.equal(parseUnitPriceInput('2.25'), 2.25);
    assert.equal(parseUnitPriceInput('0'), 0);
    assert.equal(parseUnitPriceInput(' 0,00 '), 0);
  });

  it('rechaza vacío, negativos, texto y más de 2 decimales', () => {
    for (const bad of ['', '  ', '-1', 'abc', '1,234', '1e3', '1,2,3', null, undefined]) {
      assert.equal(parseUnitPriceInput(bad as string), null, String(bad));
    }
  });

  it('rechaza fuera de rango', () => {
    assert.equal(parseUnitPriceInput('10000000'), null);
    assert.equal(parseUnitPriceInput('9999999.99'), 9999999.99);
  });
});

describe('formatValuationRequiredMessage', () => {
  it('lista hasta 5 y resume el resto', () => {
    const msg = formatValuationRequiredMessage(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
    assert.match(msg, /A, B, C, D, E/);
    assert.match(msg, /y 2 más/);
    assert.doesNotMatch(msg, /F,/);
  });

  it('sin nombres → mensaje genérico', () => {
    assert.match(formatValuationRequiredMessage([]), /Faltan precios/);
  });
});

describe('validateKioskLinePrices', () => {
  const items = [
    { id: 'i1', productName: 'Ibuprofeno' },
    { id: 'i2', productName: 'Tiritas' },
  ];

  it('todas con precio (0 = gratis) → ok', () => {
    const r = validateKioskLinePrices({ items, drafts: { i1: '3,50', i2: '0' } });
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.deepEqual(r.lines, [
      { itemId: 'i1', unitPrice: 3.5 },
      { itemId: 'i2', unitPrice: 0 },
    ]);
  });

  it('vacío no es gratis: falta precio', () => {
    const r = validateKioskLinePrices({ items, drafts: { i1: '3', i2: '' } });
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.equal(r.code, 'missing_price');
    assert.equal(r.itemId, 'i2');
    assert.match(r.message, /Tiritas/);
  });

  it('precio inválido', () => {
    const r = validateKioskLinePrices({ items, drafts: { i1: '-2', i2: '1' } });
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.equal(r.code, 'invalid_price');
  });

  it('sin líneas', () => {
    const r = validateKioskLinePrices({ items: [], drafts: {} });
    assert.equal(r.ok, false);
  });

  it('previewKioskTotal evita deriva de coma flotante', () => {
    const total = previewKioskTotal(
      [
        { id: 'i1', quantity: 3 },
        { id: 'i2', quantity: 1 },
      ],
      [
        { itemId: 'i1', unitPrice: 0.1 },
        { itemId: 'i2', unitPrice: 0.2 },
      ]
    );
    assert.equal(total, 0.5);
  });
});

describe('previewValuedSubtotal', () => {
  it('suma líneas conocidas aunque otras sigan pendientes', () => {
    const r = previewValuedSubtotal({
      items: [
        {
          id: 'a',
          quantity: 2,
          unitPrice: 5,
          productName: 'Agua',
          pricePending: false,
        },
        {
          id: 'b',
          quantity: 1,
          unitPrice: 0,
          productName: 'Receta',
          pricePending: true,
        },
      ],
      drafts: { a: '5,00', b: '' },
    });
    assert.equal(r.valuedSubtotal, 10);
    assert.equal(r.hasPending, true);
    assert.deepEqual(r.pendingNames, ['Receta']);
  });

  it('precarga el orientativo guardado y permite confirmar sin reescribirlo', () => {
    const items = [
      {
        id: 'aceite',
        productName: 'Aceite o bálsamo limpiador facial',
        quantity: 1,
        unitPrice: 7.25,
        pricePending: true,
        indicativeUnitPrice: 7.25,
      },
      {
        id: 'apositos',
        productName: 'Apósitos resistentes al agua',
        quantity: 1,
        unitPrice: 5.3,
        pricePending: true,
        indicativeUnitPrice: 5.3,
      },
    ];
    const drafts = kioskValuationDraftsFromItems(items);
    assert.equal(drafts.aceite, '7,25');
    assert.equal(drafts.apositos, '5,30');
    const validated = validateKioskLinePrices({ items, drafts });
    assert.equal(validated.ok, true);
    const live = previewValuedSubtotal({ items, drafts });
    assert.equal(live.valuedSubtotal, 12.55);
    assert.equal(live.hasPending, false);
    assert.equal(originalEstimatedTotal(items).total, 12.55);
  });

  it('si el farmacéutico cambia un precio, el total propuesto se recalcula y el original se conserva', () => {
    const items = [
      {
        id: 'aceite',
        productName: 'Aceite',
        quantity: 1,
        unitPrice: 7.25,
        pricePending: true,
        indicativeUnitPrice: 7.25,
      },
      {
        id: 'apositos',
        productName: 'Apósitos',
        quantity: 1,
        unitPrice: 5.3,
        pricePending: true,
        indicativeUnitPrice: 5.3,
      },
    ];
    const drafts = { ...kioskValuationDraftsFromItems(items), aceite: '8,00' };
    const live = previewValuedSubtotal({ items, drafts });
    assert.equal(live.valuedSubtotal, 13.3);
    assert.equal(originalEstimatedTotal(items).total, 12.55);
    assert.equal(originalIndicativeUnitPrice(items[0]), 7.25);
  });

  it('sin precio orientativo deja la línea pendiente y no la trata como gratis', () => {
    const items = [
      {
        id: 'sin',
        productName: 'Sin precio',
        quantity: 1,
        unitPrice: 0,
        pricePending: true,
        indicativeUnitPrice: null,
      },
    ];
    const drafts = kioskValuationDraftsFromItems(items);
    assert.equal(drafts.sin, '');
    assert.equal(originalIndicativeUnitPrice(items[0]), null);
    const validated = validateKioskLinePrices({ items, drafts });
    assert.equal(validated.ok, false);
    assert.equal(originalEstimatedTotal(items).unpricedLines, 1);
    assert.equal(originalEstimatedTotal(items).total, 0);
  });

  it('tras confirmar, el orientativo original no se sustituye por el precio definitivo', () => {
    const item = {
      id: 'aceite',
      productName: 'Aceite',
      unitPrice: 8,
      pricePending: false,
      indicativeUnitPrice: 7.25,
    };
    assert.equal(originalIndicativeUnitPrice(item), 7.25);
    assert.equal(kioskValuationDraftsFromItems([item]).aceite, '8,00');
  });

  it('0 en borrador es gratis expreso, no pendiente', () => {
    const r = previewValuedSubtotal({
      items: [
        {
          id: 'a',
          quantity: 1,
          unitPrice: 0,
          productName: 'Muestra',
          pricePending: true,
        },
      ],
      drafts: { a: '0' },
    });
    assert.equal(r.valuedSubtotal, 0);
    assert.equal(r.hasPending, false);
  });
});
