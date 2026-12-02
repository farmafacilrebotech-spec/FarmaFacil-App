import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  formatOrderOriginLabel,
  resolveOrderClientKind,
} from './origin-labels.ts';

describe('order origin labels', () => {
  it('kiosko sin inventar tipo de cliente', () => {
    assert.equal(
      formatOrderOriginLabel({ source: 'kiosk' }),
      'Kiosko'
    );
  });

  it('QR invitado con móvil', () => {
    assert.equal(
      formatOrderOriginLabel({
        source: 'public_qr',
        originSurface: 'qr_catalog',
        originDeviceClass: 'mobile',
        customerProfileId: null,
      }),
      'Móvil · Acceso QR · Invitado'
    );
  });

  it('aplicación cliente registrada', () => {
    assert.equal(
      formatOrderOriginLabel({
        source: 'public_qr',
        originSurface: 'customer_app',
        originDeviceClass: 'mobile',
        customerProfileId: '11111111-1111-1111-1111-111111111111',
      }),
      'Móvil · Aplicación cliente · Registrado'
    );
  });

  it('histórico sin metadato de dispositivo', () => {
    assert.equal(
      formatOrderOriginLabel({
        source: 'public_qr',
        customerProfileId: null,
      }),
      'Acceso QR · Invitado'
    );
  });

  it('resolveOrderClientKind', () => {
    assert.equal(
      resolveOrderClientKind({ source: 'public_qr', customerProfileId: null }),
      'guest'
    );
    assert.equal(
      resolveOrderClientKind({
        source: 'public_qr',
        customerProfileId: 'x',
      }),
      'registered'
    );
    assert.equal(resolveOrderClientKind({ source: 'kiosk' }), 'unknown');
  });
});
