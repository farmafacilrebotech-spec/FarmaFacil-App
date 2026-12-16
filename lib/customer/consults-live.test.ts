import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { diffCustomerConsultSoundAlerts } from './consults-live.ts';

describe('diffCustomerConsultSoundAlerts', () => {
  it('no emite en priming', () => {
    const alerts = diffCustomerConsultSoundAlerts({
      previous: null,
      next: [{ id: 'a', unreadCount: 2 }],
    });
    assert.equal(alerts.length, 0);
  });

  it('detecta incremento de unread (respuesta farmacéutico)', () => {
    const alerts = diffCustomerConsultSoundAlerts({
      previous: [{ id: 'a', unreadCount: 0 }],
      next: [{ id: 'a', unreadCount: 1 }],
    });
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0]!.consultId, 'a');
    assert.equal(alerts[0]!.unreadDelta, 1);
  });

  it('detecta consulta nueva con unread', () => {
    const alerts = diffCustomerConsultSoundAlerts({
      previous: [],
      next: [{ id: 'b', unreadCount: 1 }],
    });
    assert.equal(alerts.length, 1);
  });

  it('no emite si unread no crece', () => {
    const alerts = diffCustomerConsultSoundAlerts({
      previous: [{ id: 'a', unreadCount: 2 }],
      next: [{ id: 'a', unreadCount: 2 }],
    });
    assert.equal(alerts.length, 0);
  });
});
