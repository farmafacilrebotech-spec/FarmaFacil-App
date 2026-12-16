/**
 * npm run test:consult-thread
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  consultStatusLabel,
  deriveConsultStatus,
  mapConsultMessageRow,
  mapConsultSummaryRow,
} from './types.ts';

describe('consult thread labels', () => {
  it('etiqueta estados de conversación', () => {
    assert.equal(consultStatusLabel('pending'), 'Pendiente de respuesta');
    assert.equal(consultStatusLabel('answered'), 'Respondida');
    assert.equal(consultStatusLabel('resolved'), 'Finalizada');
    assert.equal(consultStatusLabel('expired'), 'Caducada');
  });

  it('deriva estado por último autor (C-0008)', () => {
    assert.equal(
      deriveConsultStatus({
        status: 'pending',
        lastAuthorRole: 'pharmacist',
      }),
      'answered'
    );
    assert.equal(
      deriveConsultStatus({
        status: 'answered',
        lastAuthorRole: 'customer',
      }),
      'pending'
    );
    assert.equal(
      deriveConsultStatus({
        status: 'resolved',
        lastAuthorRole: 'pharmacist',
      }),
      'resolved'
    );
  });

  it('mapea summary con unread y preview', () => {
    const s = mapConsultSummaryRow({
      id: '11111111-1111-1111-1111-111111111111',
      pharmacy_id: '22222222-2222-2222-2222-222222222222',
      channel: 'customer_portal',
      display_code: 'C-0009',
      client_message: 'Primera',
      status: 'answered',
      pharmacist_reply: 'Respuesta',
      answered_at: '2026-12-12T10:00:00Z',
      resolved_at: null,
      expires_at: '2026-12-19T10:00:00Z',
      created_at: '2026-12-12T09:00:00Z',
      updated_at: '2026-12-12T10:00:00Z',
      last_message_at: '2026-12-12T10:00:00Z',
      last_message_preview: 'Respuesta',
      last_author_role: 'pharmacist',
      unread_count: 2,
    });
    assert.equal(s.unreadCount, 2);
    assert.equal(s.lastAuthorRole, 'pharmacist');
    assert.equal(s.lastMessagePreview, 'Respuesta');
  });

  it('mapea mensaje de hilo', () => {
    const m = mapConsultMessageRow({
      id: '33333333-3333-3333-3333-333333333333',
      author_role: 'pharmacist',
      author_name: 'Ana',
      body: 'Hola',
      created_at: '2026-12-12T10:00:00Z',
    });
    assert.equal(m.authorRole, 'pharmacist');
    assert.equal(m.authorName, 'Ana');
    assert.equal(m.body, 'Hola');
  });
});
