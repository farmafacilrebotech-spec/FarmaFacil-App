import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { customerAssistantAvailabilityMessage } from './customer-availability.ts';

describe('customerAssistantAvailabilityMessage', () => {
  it('distingue canal apagado, farmacia sin IA, piloto vencido, cupo y modelo ausente', () => {
    assert.match(
      customerAssistantAvailabilityMessage('feature_disabled'),
      /canal web del asistente no está activado/i
    );
    assert.match(
      customerAssistantAvailabilityMessage('module_disabled'),
      /no tiene el asistente/i
    );
    assert.match(
      customerAssistantAvailabilityMessage('trial_expired'),
      /prueba del asistente/i
    );
    assert.match(
      customerAssistantAvailabilityMessage('limit_exceeded'),
      /límite de uso/i
    );
    assert.match(
      customerAssistantAvailabilityMessage('config_missing'),
      /no puede consultar el modelo/i
    );
    assert.match(
      customerAssistantAvailabilityMessage('rpc_error'),
      /Inténtalo de nuevo/i
    );
  });

  it('no usa el aviso genérico de mostrador', () => {
    for (const code of [
      'feature_disabled',
      'module_disabled',
      'trial_expired',
      'limit_exceeded',
      'config_missing',
      'rpc_error',
    ]) {
      assert.equal(
        customerAssistantAvailabilityMessage(code).includes(
          'Acércate al mostrador'
        ),
        false
      );
    }
  });
});
