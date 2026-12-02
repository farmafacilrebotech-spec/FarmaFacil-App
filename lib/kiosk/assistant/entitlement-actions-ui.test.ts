import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  assistantCommercialActionsForUi,
  isRedundantAssistantCommercialAction,
} from './entitlement-actions-ui.ts';

describe('assistantCommercialActionsForUi', () => {
  it('en contratado activo no ofrece Activar contratado ni vencimiento demo', () => {
    const a = assistantCommercialActionsForUi('contracted_active');
    assert.equal(a.showActivateContracted, false);
    assert.equal(a.showActivateDemo, false);
    assert.equal(a.showUpdateLimits, true);
    assert.equal(a.showDemoEndsAtField, false);
  });

  it('en suspendido ofrece reactivación', () => {
    const a = assistantCommercialActionsForUi('suspended');
    assert.equal(a.showReactivate, true);
    assert.equal(a.showSuspend, false);
  });

  it('marca activación contratada como redundante si ya está activa', () => {
    assert.equal(
      isRedundantAssistantCommercialAction(
        'contracted_active',
        'activate_contracted'
      ),
      true
    );
  });
});
