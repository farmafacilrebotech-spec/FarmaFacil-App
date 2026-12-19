import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  classifyPilotSubscription,
  kioskServiceEnabled,
  pilotFinishedResult,
  pilotPhase,
  pilotServiceLines,
  pilotSubscriptionLabel,
} from './pilot-phase.ts';

describe('fase del piloto', () => {
  it('separa preparado, activo, ampliado y finalizado', () => {
    assert.equal(pilotPhase('ready'), 'prepared');
    assert.equal(pilotPhase('draft'), 'prepared');
    assert.equal(pilotPhase('active'), 'active');
    assert.equal(pilotPhase('extended'), 'active');
    assert.equal(pilotPhase('ended'), 'finished');
    assert.equal(pilotPhase('converted'), 'finished');
    assert.equal(pilotPhase(null), 'unprepared');
  });

  it('no confunde la suscripción de prueba con una de pago', () => {
    assert.equal(classifyPilotSubscription('trialing'), 'trial');
    assert.equal(pilotSubscriptionLabel('trial'), 'Suscripción de prueba');
    assert.equal(classifyPilotSubscription('active'), 'paid');
    assert.equal(
      pilotSubscriptionLabel('paid'),
      'Suscripción comercial de pago'
    );
  });

  it('resume servicios sin tratar la prueba como contratación', () => {
    const lines = pilotServiceLines({
      subscriptionKind: 'trial',
      scope: 'app_kiosk',
      entitlements: [
        { key: 'orders', status: 'active' },
        { key: 'assistant_ai', status: 'trial' },
        { key: 'kiosk', status: 'trial' },
      ],
    });
    assert.equal(
      lines.find((line) => line.key === 'subscription')?.statusLabel,
      'Suscripción de prueba'
    );
    assert.equal(
      lines.find((line) => line.key === 'kiosk')?.statusLabel,
      'En prueba'
    );
    assert.equal(kioskServiceEnabled('trial_active'), true);
    assert.equal(kioskServiceEnabled('not_contracted'), false);
  });

  it('describe el resultado histórico', () => {
    assert.match(pilotFinishedResult('ended'), /sin contratación/);
    assert.match(pilotFinishedResult('converted'), /contratación/);
  });
});
