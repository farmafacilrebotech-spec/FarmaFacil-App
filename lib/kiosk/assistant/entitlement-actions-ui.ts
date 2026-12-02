/**
 * Visibilidad de acciones comerciales del asistente en SuperAdmin (testeable).
 */

import type { AssistantCommercialUiState } from './entitlement-status.ts';
import type { AssistantSuperAdminAction } from './entitlement-actions-policy.ts';

export function assistantCommercialActionsForUi(
  uiState: AssistantCommercialUiState
): {
  showActivateDemo: boolean;
  showActivateContracted: boolean;
  showUpdateLimits: boolean;
  showSuspend: boolean;
  showReactivate: boolean;
  showCancel: boolean;
  showDemoEndsAtField: boolean;
} {
  const active = uiState === 'demo_active' || uiState === 'contracted_active';
  return {
    showActivateDemo:
      uiState !== 'demo_active' && uiState !== 'contracted_active',
    showActivateContracted: uiState !== 'contracted_active',
    showUpdateLimits: active,
    showSuspend: active,
    showReactivate: uiState === 'suspended',
    showCancel:
      active || uiState === 'suspended' || uiState === 'demo_expired',
    // Solo relevante al activar/renovar demo; no en contratado.
    showDemoEndsAtField: uiState !== 'contracted_active',
  };
}

export function isRedundantAssistantCommercialAction(
  uiState: AssistantCommercialUiState,
  action: AssistantSuperAdminAction
): boolean {
  if (action === 'activate_contracted' && uiState === 'contracted_active') {
    return true;
  }
  if (action === 'activate_demo' && uiState === 'demo_active') {
    return true;
  }
  return false;
}
