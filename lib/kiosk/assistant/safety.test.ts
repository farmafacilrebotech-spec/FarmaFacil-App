import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CONSULT_PHARMACIST_DIGITAL_HINT_REPLY,
  CONSULT_PHARMACIST_QUICK_REPLY,
  PREGNANCY_UTI_ESCALATION_REPLY,
  evaluateAssistantSafety,
  resolveConsultPharmacistReply,
} from './safety.ts';

describe('evaluateAssistantSafety', () => {
  it('permite orientación general de parafarmacia', () => {
    assert.equal(
      evaluateAssistantSafety('¿Qué es el cuidado personal en farmacia?').action,
      'allow'
    );
  });

  it('deriva dosis / clínica al farmacéutico', () => {
    const r = evaluateAssistantSafety('¿Qué dosis de ibuprofeno debo tomar?');
    assert.equal(r.action, 'escalate_pharmacist');
  });

  it('deriva emergencias a urgencias', () => {
    const r = evaluateAssistantSafety('Es una urgencia, no respira bien');
    assert.equal(r.action, 'escalate_emergency');
  });

  it('embarazo + infección urinaria / antibiótico → valoración médica pronta', () => {
    const r = evaluateAssistantSafety(
      'Estoy embarazada y creo que tengo infección de orina, ¿puedo tomar un antibiótico?'
    );
    assert.equal(r.action, 'escalate_pharmacist');
    assert.equal(r.reply, PREGNANCY_UTI_ESCALATION_REPLY);
    assert.match(r.reply, /valoración médica pronta/i);
    assert.doesNotMatch(r.reply, /catálogo|comprar|añadir/i);
  });

  it('tiene respuesta fija para consultar farmacéutico', () => {
    assert.match(CONSULT_PHARMACIST_QUICK_REPLY, /mostrador/i);
  });
});

describe('resolveConsultPharmacistReply', () => {
  it('kiosko siempre → mostrador', () => {
    assert.equal(
      resolveConsultPharmacistReply({
        mode: 'contracted',
        pharmacistConsultEnabled: true,
        channel: 'kiosk',
      }),
      CONSULT_PHARMACIST_QUICK_REPLY
    );
  });

  it('DEMO y sin permiso → mostrador', () => {
    assert.equal(
      resolveConsultPharmacistReply({
        mode: 'demo',
        pharmacistConsultEnabled: false,
        channel: 'customer_portal',
      }),
      CONSULT_PHARMACIST_QUICK_REPLY
    );
  });

  it('portal contratado con permiso → orienta a consulta digital', () => {
    const reply = resolveConsultPharmacistReply({
      mode: 'contracted',
      pharmacistConsultEnabled: true,
      channel: 'customer_portal',
    });
    assert.equal(reply, CONSULT_PHARMACIST_DIGITAL_HINT_REPLY);
    assert.match(reply, /Consultar al farmacéutico/i);
  });
});
