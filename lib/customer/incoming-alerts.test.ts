import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  consultReplyEventKey,
  orderReadyEventKey,
} from './incoming-alerts.ts';

describe('incoming-alerts keys', () => {
  it('consulta: sin texto clínico, estable por unread+timestamp', () => {
    const a = consultReplyEventKey({
      id: 'c1',
      unreadCount: 2,
      lastMessageAt: '2026-12-16T10:00:00Z',
    });
    const b = consultReplyEventKey({
      id: 'c1',
      unreadCount: 2,
      lastMessageAt: '2026-12-16T10:00:00Z',
    });
    const c = consultReplyEventKey({
      id: 'c1',
      unreadCount: 3,
      lastMessageAt: '2026-12-16T10:00:00Z',
    });
    assert.equal(a, b);
    assert.notEqual(a, c);
    assert.equal(a.includes('mensaje'), false);
  });

  it('pedido listo: clave por id+estado', () => {
    assert.equal(
      orderReadyEventKey('o1', 'ready'),
      'order:o1:ready'
    );
  });
});
