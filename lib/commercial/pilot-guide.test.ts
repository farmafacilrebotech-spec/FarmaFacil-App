import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildPilotGuide } from './pilot-guide.ts';

const base = {
  trialStatus: 'active',
  planSku: 'ai_personalized' as const,
  scope: 'app_kiosk' as const,
  payments: [
    {
      concept: 'app_setup' as const,
      amountPaidCents: 22990,
      paymentStatus: 'recorded',
      isSimulation: true,
    },
    {
      concept: 'kiosk_deposit' as const,
      amountPaidCents: 68000,
      paymentStatus: 'recorded',
      isSimulation: true,
    },
  ],
  includeSimulation: true,
  ownerActive: true,
  catalogReady: true,
  assistantReady: true,
  requirementsReady: false,
  kioskServiceEnabled: true,
  kioskDeviceLinked: true,
  kioskAssetLinked: false,
};

describe('paso kiosko', () => {
  it('no marca el paso hecho si falta el equipo físico', () => {
    const guide = buildPilotGuide(base);
    const kiosk = guide.steps.find((step) => step.id === 'kiosk');
    assert.equal(kiosk?.state, 'pending');
    assert.match(kiosk?.detail ?? '', /equipo físico KSK/);
  });

  it('marca el paso hecho solo con servicio, dispositivo y KSK', () => {
    const guide = buildPilotGuide({ ...base, kioskAssetLinked: true });
    const kiosk = guide.steps.find((step) => step.id === 'kiosk');
    assert.equal(kiosk?.state, 'done');
  });

  it('con el piloto activo, la activación queda hecha aunque falten requisitos previos', () => {
    const guide = buildPilotGuide(base);
    const activation = guide.steps.find((step) => step.id === 'activation');
    assert.equal(activation?.state, 'done');
  });
});
