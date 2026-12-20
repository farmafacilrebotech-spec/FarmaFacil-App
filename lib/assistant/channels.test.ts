import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  isAssistantChannel,
  isAssistantVoiceDictationEnabled,
  isCustomerAssistantWebEnabled,
  isKioskAssistantVoiceDictationEnabled,
} from './channels.ts';

describe('assistant channels', () => {
  it('acepta kiosk y customer_portal', () => {
    assert.equal(isAssistantChannel('kiosk'), true);
    assert.equal(isAssistantChannel('customer_portal'), true);
    assert.equal(isAssistantChannel('web'), false);
  });

  it('customer web off en prod salvo staging flag', () => {
    assert.equal(
      isCustomerAssistantWebEnabled({
        VERCEL_ENV: 'production',
        NEXT_PUBLIC_APP_ENV: 'production',
      }),
      false
    );
    assert.equal(
      isCustomerAssistantWebEnabled({
        NEXT_PUBLIC_APP_ENV: 'staging',
      }),
      true
    );
    assert.equal(
      isCustomerAssistantWebEnabled({
        VERCEL_ENV: 'production',
        ASSISTANT_CUSTOMER_WEB: '1',
      }),
      true
    );
  });

  it('dictado requiere flag explícito', () => {
    assert.equal(isAssistantVoiceDictationEnabled({}), false);
    assert.equal(
      isAssistantVoiceDictationEnabled({ ASSISTANT_VOICE_DICTATION: 'on' }),
      true
    );
  });

  it('el dictado del kiosko permanece apagado aunque el área cliente lo tenga activo', () => {
    assert.equal(
      isKioskAssistantVoiceDictationEnabled({
        ASSISTANT_VOICE_DICTATION: 'on',
      }),
      false
    );
    assert.equal(
      isAssistantVoiceDictationEnabled({ ASSISTANT_VOICE_DICTATION: 'on' }),
      true
    );
    assert.equal(
      isKioskAssistantVoiceDictationEnabled({
        ASSISTANT_VOICE_DICTATION: 'on',
        ASSISTANT_KIOSK_VOICE_DICTATION: 'on',
      }),
      true
    );
    assert.equal(
      isKioskAssistantVoiceDictationEnabled({
        ASSISTANT_KIOSK_VOICE_DICTATION: 'on',
      }),
      false
    );
  });
});
