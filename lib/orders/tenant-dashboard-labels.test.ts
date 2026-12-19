import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  dashboardOrderSourceLabel,
  dashboardOrderStatusLabel,
} from './tenant-dashboard-labels.ts';

describe('dashboard labels FAR-07', () => {
  it('sustituye códigos técnicos de estado', () => {
    assert.equal(
      dashboardOrderStatusLabel('request_pending'),
      'Pendientes de confirmar'
    );
    assert.equal(
      dashboardOrderStatusLabel('ready'),
      'Listo para recoger'
    );
  });

  it('sustituye códigos técnicos de origen', () => {
    assert.equal(
      dashboardOrderSourceLabel('public_qr'),
      'Área cliente / QR'
    );
    assert.equal(dashboardOrderSourceLabel('kiosk'), 'Kiosko');
    assert.equal(dashboardOrderSourceLabel(null), null);
  });
});
