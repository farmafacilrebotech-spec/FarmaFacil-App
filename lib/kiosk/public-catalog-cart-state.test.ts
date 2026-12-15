import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  clearPublicQrCart,
  emptyPublicQrCart,
  filterPublicCatalogItems,
  filterPublicCatalogItemsByQuery,
  mergePublicCatalogItems,
  parsePublicQrCart,
  publicQrCartUnitCount,
  serializePublicQrCart,
  upsertPublicQrCartLine,
} from './public-catalog-cart-state.ts';

const PID = 'l595c6fdmhozxe2u';

describe('public QR cart persistence', () => {
  it('conserva líneas al filtrar (filtro no muta carrito)', () => {
    let cart = emptyPublicQrCart(PID);
    cart = upsertPublicQrCartLine(cart, {
      productId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      name: 'Producto A',
      delta: 1,
    });
    cart = upsertPublicQrCartLine(cart, {
      productId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      name: 'Producto B bebé',
      delta: 1,
    });
    assert.equal(cart.lines.length, 2);
    assert.equal(publicQrCartUnitCount(cart), 2);

    const visible = filterPublicCatalogItemsByQuery(
      [
        {
          name: 'Producto A',
          category: 'Higiene',
          subcategory: null,
          sku: null,
        },
        {
          name: 'Producto B bebé',
          category: 'Bebé',
          subcategory: null,
          sku: null,
        },
      ],
      'bebé'
    );
    assert.equal(visible.length, 1);
    assert.equal(cart.lines.length, 2);

    const byCat = filterPublicCatalogItems(
      [
        {
          name: 'Producto A',
          category: 'Higiene bucodental',
          subcategory: null,
          sku: null,
        },
        {
          name: 'Producto B',
          category: 'Cuidado facial',
          subcategory: null,
          sku: null,
        },
      ],
      { category: 'Cuidado facial' }
    );
    assert.equal(byCat.length, 1);
    assert.equal(byCat[0]?.name, 'Producto B');
    assert.equal(cart.lines.length, 2);

    const byOtros = filterPublicCatalogItems(
      [
        {
          name: 'Sin cat',
          category: null,
          subcategory: null,
          sku: null,
        },
        {
          name: 'Marca como cat',
          category: 'AVENE',
          subcategory: null,
          sku: null,
        },
        {
          name: 'Solar',
          category: 'Protección solar',
          subcategory: null,
          sku: null,
        },
      ],
      { category: 'Otros' }
    );
    assert.equal(byOtros.length, 2);
    assert.deepEqual(
      byOtros.map((i) => i.name).sort(),
      ['Marca como cat', 'Sin cat']
    );

    const todas = filterPublicCatalogItems(
      [
        { name: 'A', category: null, subcategory: null, sku: null },
        {
          name: 'B',
          category: 'Protección solar',
          subcategory: null,
          sku: null,
        },
      ],
      { category: 'Todas' }
    );
    assert.equal(todas.length, 2);
  });

  it('no restaura carrito de otro publicId', () => {
    const cart = upsertPublicQrCartLine(emptyPublicQrCart(PID), {
      productId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      name: 'X',
      delta: 2,
    });
    const raw = serializePublicQrCart(cart);
    assert.equal(parsePublicQrCart(raw, 'other-public-id'), null);
    assert.equal(parsePublicQrCart(raw, PID)?.lines.length, 1);
  });

  it('clear vacía líneas tras envío', () => {
    let cart = upsertPublicQrCartLine(emptyPublicQrCart(PID), {
      productId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      name: 'X',
      delta: 1,
    });
    cart = clearPublicQrCart(cart);
    assert.equal(cart.lines.length, 0);
    assert.equal(cart.publicId, PID);
  });
});

describe('búsqueda por marca / EAN (fallback)', () => {
  const items = [
    { id: '1', name: 'Hidraderm crema facial', category: 'Dermo', subcategory: null, sku: 'A1', brand: 'Sesderma', ean: '8429979000011' },
    { id: '2', name: 'Sesderma Salises gel', category: 'Dermo', subcategory: null, sku: 'A2', brand: 'Sesderma', ean: null },
    { id: '3', name: 'Fusion Water', category: 'Solar', subcategory: null, sku: 'B1', brand: 'ISDIN', ean: null },
  ];

  it('encuentra por marca aunque el nombre no la incluya', () => {
    const r = filterPublicCatalogItems(items, { query: 'sesderma' });
    assert.deepEqual(r.map((i) => i.id), ['2', '1']);
  });

  it('coincidencia por nombre va antes que solo-marca', () => {
    const r = filterPublicCatalogItems(items, { query: 'sesderma' });
    assert.equal(r[0].id, '2');
  });

  it('encuentra por EAN y respeta categoría', () => {
    assert.deepEqual(
      filterPublicCatalogItems(items, { query: '8429979' }).map((i) => i.id),
      ['1']
    );
    assert.deepEqual(
      filterPublicCatalogItems(items, { query: 'sesderma', category: 'Solar' }),
      []
    );
  });

  it('items sin brand/ean (RPC antiguo) siguen funcionando', () => {
    const legacy = [{ name: 'Crema', category: null, subcategory: null, sku: null }];
    assert.equal(filterPublicCatalogItems(legacy, { query: 'crema' }).length, 1);
    assert.equal(filterPublicCatalogItems(legacy, { query: 'sesderma' }).length, 0);
  });
});

describe('mergePublicCatalogItems', () => {
  it('añade sin duplicar y conserva orden', () => {
    const merged = mergePublicCatalogItems(
      [{ id: 'a' }, { id: 'b' }],
      [{ id: 'b' }, { id: 'c' }]
    );
    assert.deepEqual(merged.map((i) => i.id), ['a', 'b', 'c']);
  });
});
