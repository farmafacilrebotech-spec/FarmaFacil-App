import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  isPersonalizedAssistantMode,
  parseAssistantRuntimeMode,
} from './personalized-mode.ts';

describe('personalized assistant mode', () => {
  it('solo contracted y trial_personalized usan funciones reales', () => {
    assert.equal(isPersonalizedAssistantMode('demo'), false);
    assert.equal(isPersonalizedAssistantMode('trial_personalized'), true);
    assert.equal(isPersonalizedAssistantMode('contracted'), true);
    assert.equal(parseAssistantRuntimeMode('ai_personalized'), 'demo');
    assert.equal(parseAssistantRuntimeMode('trial_personalized'), 'trial_personalized');
  });
});
