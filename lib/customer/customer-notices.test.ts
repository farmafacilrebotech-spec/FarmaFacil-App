/**
 * node --experimental-strip-types --test lib/customer/customer-notices.test.ts
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildCustomerNotices } from './incoming-alerts.ts';
import { sanitizePublicCatalogNote } from '../kiosk/public-catalog-note.ts';

describe('avisos de cliente', () => {
  it('cuenta mensajes sin leer y no repite el mismo pedido', () => {
    const notices = buildCustomerNotices({
      consults: [
        {
          id: 'c1',
          publicId: 'farm-a',
          pharmacyName: 'Farmacia A',
          unreadCount: 2,
          lastMessageAt: '2026-12-18T10:00:00Z',
          displayCode: 'C-1',
        },
        {
          id: 'c1',
          publicId: 'farm-a',
          pharmacyName: 'Farmacia A',
          unreadCount: 2,
          lastMessageAt: '2026-12-18T10:00:00Z',
          displayCode: 'C-1',
        },
        {
          id: 'c2',
          publicId: 'farm-b',
          pharmacyName: 'Farmacia B',
          unreadCount: 0,
          displayCode: 'C-2',
        },
      ],
      orders: [
        {
          id: 'o1',
          publicId: 'farm-a',
          pharmacyName: 'Farmacia A',
          status: 'ready',
          displayNumber: '12',
          expressQuotePending: true,
        },
        {
          id: 'o1',
          publicId: 'farm-a',
          pharmacyName: 'Farmacia A',
          status: 'ready',
          displayNumber: '12',
          expressQuotePending: true,
        },
        {
          id: 'o2',
          publicId: 'farm-b',
          pharmacyName: 'Farmacia B',
          status: 'preparing',
          displayNumber: '4',
          expressQuotePending: true,
        },
      ],
    });

    assert.deepEqual(
      notices.map((notice) => notice.kind),
      ['consult_reply', 'order_ready', 'express_quote']
    );
    assert.equal(notices[0]?.pharmacyName, 'Farmacia A');
    assert.equal(notices.filter((notice) => notice.eventKey.includes('o1')).length, 1);
  });
});

describe('aviso superior del catálogo', () => {
  it('quita el texto técnico de precios y stock', () => {
    assert.equal(
      sanitizePublicCatalogNote(
        'Tipos genéricos: disponibilidad pendiente de confirmación por la farmacia. Sin precios ni stock.'
      ),
      'Tipos genéricos: disponibilidad pendiente de confirmación por la farmacia.'
    );
    assert.equal(sanitizePublicCatalogNote('Sin precios ni stock.'), null);
  });
});
